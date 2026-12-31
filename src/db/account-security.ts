import bcrypt from 'bcryptjs';
import { addMissingColumns } from './add-missing-columns';
import type { AppDatabase } from './client';

export const SUPPORT_DEFAULT_PASSWORD = 'Support123!';

/** Adds what the password and lockout rules need to know about each account. */
export function migrateAccountSecurity(db: AppDatabase): void {
  addMissingColumns(db, 'users', {
    password_changed_at: 'TEXT',
    failed_attempts: 'INTEGER NOT NULL DEFAULT 0',
    locked_until: 'TEXT',
  });
  db.exec(`
    CREATE TABLE IF NOT EXISTS password_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      password_hash TEXT NOT NULL
    );
  `);
  // The age of a password from an earlier version is not known, so it counts from now.
  db.prepare('UPDATE users SET password_changed_at = ? WHERE password_changed_at IS NULL').run(
    new Date().toISOString(),
  );
  requireNewSupportPassword(db);
}

/** Earlier versions let the support account keep its default password, which is in the README. */
function requireNewSupportPassword(db: AppDatabase): void {
  const support = db
    .prepare(
      "SELECT id, password_hash FROM users WHERE username = 'support' AND must_change_password = 0",
    )
    .get();
  if (support && bcrypt.compareSync(SUPPORT_DEFAULT_PASSWORD, String(support.password_hash))) {
    db.prepare('UPDATE users SET must_change_password = 1 WHERE id = ?').run(support.id);
  }
}
