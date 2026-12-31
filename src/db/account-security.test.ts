import bcrypt from 'bcryptjs';
import { afterEach, beforeEach, expect, it } from 'vitest';
import type { AppDatabase } from './client';
import { runMigrations } from './migrate';
import { openTestDatabase } from './test-database';

let db: AppDatabase;
let cleanUp: () => void;

/** Puts the accounts back as they were before the security settings. */
const EARLIER_VERSION = `
  DROP TABLE password_history;
  ALTER TABLE users DROP COLUMN password_changed_at;
  ALTER TABLE users DROP COLUMN failed_attempts;
  ALTER TABLE users DROP COLUMN locked_until;
  UPDATE users SET must_change_password = 0;
`;

function mustChange(username: string): unknown {
  return db.prepare('SELECT must_change_password FROM users WHERE username = ?').get(username)
    ?.must_change_password;
}

beforeEach(async () => {
  ({ db, cleanUp } = await openTestDatabase());
});

afterEach(() => cleanUp());

it('makes both default accounts change their password', () => {
  expect(mustChange('admin')).toBe(1);
  expect(mustChange('support')).toBe(1);
});

it('upgrades earlier accounts, and counts the age of their passwords from now', () => {
  db.exec(EARLIER_VERSION);
  runMigrations(db);
  const support = db.prepare("SELECT * FROM users WHERE username = 'support'").get();
  expect(support?.must_change_password).toBe(1);
  expect(support?.failed_attempts).toBe(0);
  expect(Date.now() - Date.parse(String(support?.password_changed_at))).toBeLessThan(60_000);
});

it('leaves a support account that already has its own password', () => {
  db.exec(EARLIER_VERSION);
  db.prepare("UPDATE users SET password_hash = ? WHERE username = 'support'").run(
    bcrypt.hashSync('Password-2468', 4),
  );
  runMigrations(db);
  expect(mustChange('support')).toBe(0);
});
