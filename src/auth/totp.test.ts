import * as OTPAuth from 'otpauth';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppDatabase } from '../db/client';
import { openTestDatabase } from '../db/test-database';
import { login } from './login';
import { clearSession, getActiveSession } from './session';
import {
  beginTotpSetup,
  changeOwnPassword,
  clearPendingTotp,
  confirmTotpSetup,
  resetPasswordWithTotp,
  verifyTotp,
} from './totp';

// Return the QR code's text instead of an image, so tests can read the secret in it.
vi.mock('qrcode', () => ({ default: { toDataURL: async (text: string) => text } }));

// Test values from the TOTP standard (RFC 6238, appendix B): the code at 59 seconds.
const SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
const CODE = '287082';
const CODE_TIME = 59_000;

const NEW_PASSWORD = 'NewPassword1!';
const RULES =
  'Password must be at least 12 characters, with an uppercase letter, a lowercase letter, a number and a special character.';

let db: AppDatabase;
let cleanUp: () => void;

/** Starts authenticator setup and returns the code the phone app would show. */
async function scanQrCode(): Promise<string> {
  const result = await beginTotpSetup();
  if ('error' in result) {
    throw new Error(result.error);
  }
  return OTPAuth.URI.parse(result.qrDataUrl).generate();
}

beforeEach(async () => {
  ({ db, cleanUp } = await openTestDatabase());
  vi.setSystemTime(CODE_TIME);
});

afterEach(() => {
  vi.useRealTimers();
  clearPendingTotp();
  clearSession();
  cleanUp();
});

describe('checking a code', () => {
  it('accepts the right code, with or without spaces', () => {
    expect(verifyTotp(SECRET, 'admin', CODE)).toBe(true);
    expect(verifyTotp(SECRET, 'admin', '287 082')).toBe(true);
  });

  it.each(['287083', '', '28708', '2870820', 'abcdef'])('refuses "%s"', (code) => {
    expect(verifyTotp(SECRET, 'admin', code)).toBe(false);
  });

  it('allows one 30-second step of clock difference, but no more', () => {
    vi.setSystemTime(CODE_TIME + 30_000);
    expect(verifyTotp(SECRET, 'admin', CODE)).toBe(true);
    vi.setSystemTime(CODE_TIME + 60_000);
    expect(verifyTotp(SECRET, 'admin', CODE)).toBe(false);
  });
});

describe('changing your own password', () => {
  it('needs a signed-in user', async () => {
    expect(await changeOwnPassword('Admin123!', NEW_PASSWORD)).toEqual({ error: 'Not signed in.' });
  });

  it('replaces the old password', async () => {
    await login({ username: 'admin', password: 'Admin123!' });
    expect(await changeOwnPassword('Admin123!', NEW_PASSWORD)).toMatchObject({
      mustChangePassword: false,
    });

    expect((await login({ username: 'admin', password: 'Admin123!' })).ok).toBe(false);
    expect((await login({ username: 'admin', password: NEW_PASSWORD })).ok).toBe(true);
  });

  it.each([
    ['the wrong current password', 'wrong', NEW_PASSWORD, 'Current password is incorrect.'],
    ['a short password', 'Admin123!', 'short', RULES],
  ])('refuses %s', async (_case, current, next, error) => {
    await login({ username: 'admin', password: 'Admin123!' });
    expect(await changeOwnPassword(current, next)).toEqual({ error });
    expect((await login({ username: 'admin', password: 'Admin123!' })).ok).toBe(true);
  });
});

it('refuses a password used recently, when changing or resetting it', async () => {
  const error = 'Choose a password you have not used recently.';
  db.prepare("UPDATE users SET totp_secret = ?, totp_enabled = 1 WHERE username = 'admin'").run(
    SECRET,
  );
  await login({ username: 'admin', password: 'Admin123!' });
  await changeOwnPassword('Admin123!', NEW_PASSWORD);
  expect(await changeOwnPassword(NEW_PASSWORD, NEW_PASSWORD)).toEqual({ error });
  expect(await resetPasswordWithTotp('admin', CODE, NEW_PASSWORD)).toEqual({ error });
});

describe('setting up the authenticator', () => {
  it('comes after the password change', async () => {
    await login({ username: 'admin', password: 'Admin123!' });
    expect(await beginTotpSetup()).toEqual({ error: 'Change your password first.' });
    expect(confirmTotpSetup(CODE)).toEqual({ error: 'Change your password first.' });
  });

  it('finishes when the code from the QR code is confirmed', async () => {
    await login({ username: 'admin', password: 'Admin123!' });
    await changeOwnPassword('Admin123!', NEW_PASSWORD);
    const code = await scanQrCode();

    expect(confirmTotpSetup(code)).toMatchObject({ totpEnabled: true, setupRequired: false });
    expect(getActiveSession()?.setupRequired).toBe(false);
  });

  it('is not saved when the code is wrong or no QR code was made', async () => {
    await login({ username: 'admin', password: 'Admin123!' });
    await changeOwnPassword('Admin123!', NEW_PASSWORD);
    expect(confirmTotpSetup(CODE)).toEqual({
      error: 'Generate a new authenticator QR code first.',
    });

    await scanQrCode();
    expect(confirmTotpSetup('not a code')).toEqual({ error: 'Invalid authenticator code.' });
    expect(getActiveSession()?.totpEnabled).toBe(false);
  });
});

describe('resetting a forgotten password', () => {
  beforeEach(() => {
    db.prepare("UPDATE users SET totp_secret = ?, totp_enabled = 1 WHERE username = 'admin'").run(
      SECRET,
    );
  });

  it('sets the new password without signing in', async () => {
    expect(await resetPasswordWithTotp('admin', CODE, NEW_PASSWORD)).toEqual({ ok: true });
    expect(getActiveSession()).toBeNull();

    expect((await login({ username: 'admin', password: 'Admin123!' })).ok).toBe(false);
    expect((await login({ username: 'admin', password: NEW_PASSWORD })).ok).toBe(true);
  });

  it.each([
    ['a wrong code', 'admin', '000000', NEW_PASSWORD, 'Invalid authenticator code.'],
    ['a missing code', 'admin', '', NEW_PASSWORD, 'Username and authenticator code are required.'],
    ['an unknown user', 'nobody', CODE, NEW_PASSWORD, 'Could not reset the password.'],
    [
      'a user with no authenticator',
      'support',
      CODE,
      NEW_PASSWORD,
      'Could not reset the password.',
    ],
    ['a short password', 'admin', CODE, 'short', RULES],
  ])('refuses %s', async (_case, username, code, password, error) => {
    expect(await resetPasswordWithTotp(username, code, password)).toEqual({ error });
    expect((await login({ username: 'admin', password: 'Admin123!' })).ok).toBe(true);
  });
});
