import { afterEach, beforeEach, expect, it } from 'vitest';
import type { AppDatabase } from '../db/client';
import { openTestDatabase } from '../db/test-database';
import { login } from './login';
import { savePassword } from './password';
import { clearSession, getActiveSession } from './session';

let db: AppDatabase;
let cleanUp: () => void;

function finishAdminSetup(): void {
  db.exec("UPDATE users SET must_change_password = 0, totp_enabled = 1 WHERE username = 'admin'");
}

beforeEach(async () => {
  ({ db, cleanUp } = await openTestDatabase());
});

afterEach(() => {
  clearSession();
  cleanUp();
});

it('signs in with the right password', async () => {
  finishAdminSetup();
  savePassword(1, 'Password-2468');
  const result = await login({ username: ' admin ', password: 'Password-2468' });

  expect(result).toMatchObject({
    ok: true,
    session: { username: 'admin', role: 'administrator', setupRequired: false },
  });
  expect(getActiveSession()?.username).toBe('admin');
});

it('never puts the password hash or authenticator secret in the session', async () => {
  db.exec("UPDATE users SET totp_secret = 'SECRET', totp_enabled = 1 WHERE username = 'admin'");
  await login({ username: 'admin', password: 'Admin123!' });

  const session = getActiveSession();
  expect(session).not.toBeNull();
  expect(session).not.toHaveProperty('password_hash');
  expect(session).not.toHaveProperty('totp_secret');
  expect(JSON.stringify(session)).not.toContain('SECRET');
});

it.each([
  ['a wrong password', { username: 'admin', password: 'admin123!' }],
  ['an unknown username', { username: 'nobody', password: 'Admin123!' }],
  ['SQL in the username', { username: "admin' OR '1'='1", password: 'Admin123!' }],
])('gives the same error for %s', async (_case, payload) => {
  expect(await login(payload)).toEqual({ ok: false, error: 'Invalid username or password.' });
  expect(getActiveSession()).toBeNull();
});

it.each([undefined, 'admin', {}, { username: 'admin' }, { username: ' ', password: 'Admin123!' }])(
  'asks for both fields when sent %j',
  async (payload) => {
    expect(await login(payload)).toEqual({
      ok: false,
      error: 'Username and password are required.',
    });
  },
);

it('makes the default administrator finish setup on first sign-in', async () => {
  expect(await login({ username: 'admin', password: 'Admin123!' })).toMatchObject({
    ok: true,
    session: { mustChangePassword: true, totpEnabled: false, setupRequired: true },
  });
});

it('lets other users in only after an authenticator is set up', async () => {
  const support = { username: 'support', password: 'Support123!' };
  expect(await login(support)).toEqual({
    ok: false,
    error: 'Sign in with the default administrator account to finish first-time setup.',
  });
  expect(getActiveSession()).toBeNull();

  finishAdminSetup();
  expect(await login(support)).toMatchObject({
    ok: true,
    session: { role: 'user', setupRequired: true },
  });
});
