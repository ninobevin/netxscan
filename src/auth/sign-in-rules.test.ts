import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppDatabase } from '../db/client';
import { openTestDatabase } from '../db/test-database';
import { DEFAULT_SECURITY_SETTINGS } from '../shared/security-types';
import { login } from './login';
import { savePassword } from './password';
import { saveSecuritySettings } from './security-settings';
import { clearSession, getActiveSession } from './session';
import { resetPasswordWithTotp } from './totp';

const ADMIN_ID = 1;
const PASSWORD = 'Password-2468';
const LOCKED = 'Too many failed attempts. Try again in 15 minutes.';
const MINUTE = 60_000;

// The code at 59 seconds, from the TOTP standard (RFC 6238, appendix B).
const SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
const CODE = '287082';
const NOW = 59_000;

let db: AppDatabase;
let cleanUp: () => void;

function signIn(password = PASSWORD, code?: string) {
  return login({ username: 'admin', password, code });
}

async function failSignIn(times: number): Promise<void> {
  for (let i = 0; i < times; i += 1) {
    await signIn('wrong');
  }
}

beforeEach(async () => {
  vi.setSystemTime(NOW);
  ({ db, cleanUp } = await openTestDatabase());
  savePassword(ADMIN_ID, PASSWORD);
  db.prepare('UPDATE users SET totp_secret = ?, totp_enabled = 1 WHERE id = ?').run(
    SECRET,
    ADMIN_ID,
  );
});

afterEach(() => {
  vi.useRealTimers();
  clearSession();
  cleanUp();
});

describe('locking an account', () => {
  it('happens after 5 wrong passwords, and ends after 15 minutes', async () => {
    await failSignIn(4);
    expect(await signIn('wrong')).toEqual({ ok: false, error: LOCKED });
    expect(await signIn()).toEqual({ ok: false, error: LOCKED });

    vi.setSystemTime(NOW + 15 * MINUTE);
    expect((await signIn()).ok).toBe(true);
  });

  it('starts counting again after a successful sign-in', async () => {
    await failSignIn(4);
    await signIn();
    await failSignIn(4);
    expect((await signIn()).ok).toBe(true);
  });

  it('also stops guessing the code to reset a password', async () => {
    for (let i = 0; i < 5; i += 1) {
      await resetPasswordWithTotp('admin', '000000', 'Password-1357');
    }
    expect(await resetPasswordWithTotp('admin', CODE, 'Password-1357')).toEqual({ error: LOCKED });
  });

  it('ends when an administrator sets a new password', async () => {
    await failSignIn(5);
    savePassword(ADMIN_ID, 'Password-1357', true);
    expect((await signIn('Password-1357')).ok).toBe(true);
  });
});

describe('the authenticator code at sign-in', () => {
  it('is not asked for unless it is turned on', async () => {
    expect((await signIn()).ok).toBe(true);
  });

  describe('when turned on', () => {
    beforeEach(() => saveSecuritySettings({ ...DEFAULT_SECURITY_SETTINGS, codeAtSignIn: true }));

    it('is asked for after the right password', async () => {
      expect(await signIn()).toMatchObject({ ok: false, codeRequired: true });
      expect(getActiveSession()).toBeNull();
      expect((await signIn(PASSWORD, CODE)).ok).toBe(true);
    });

    it('does not tell whether the code is right when the password is wrong', async () => {
      expect(await signIn('wrong', CODE)).toEqual({
        ok: false,
        error: 'Invalid username or password.',
      });
    });

    it('locks the account after 5 wrong codes', async () => {
      for (let i = 0; i < 4; i += 1) {
        // The step without a code must not start the count again.
        await signIn();
        expect(await signIn(PASSWORD, '000000')).toMatchObject({ codeRequired: true });
      }
      expect(await signIn(PASSWORD, '000000')).toEqual({ ok: false, error: LOCKED });
      expect(await signIn(PASSWORD, CODE)).toEqual({ ok: false, error: LOCKED });
    });

    it('is not asked for before an authenticator is set up', async () => {
      db.exec('UPDATE users SET totp_secret = NULL, totp_enabled = 0');
      expect(await signIn()).toMatchObject({ ok: true, session: { setupRequired: true } });
    });
  });
});

describe('a password must be changed', () => {
  it('after 90 days', async () => {
    vi.setSystemTime(NOW + 89 * 24 * 60 * MINUTE);
    expect(await signIn()).toMatchObject({ session: { mustChangePassword: false } });
    vi.setSystemTime(NOW + 90 * 24 * 60 * MINUTE);
    expect(await signIn()).toMatchObject({ session: { mustChangePassword: true } });
  });

  it('never because of its age when the setting is 0', async () => {
    saveSecuritySettings({ ...DEFAULT_SECURITY_SETTINGS, maxAgeDays: 0 });
    vi.setSystemTime(NOW + 1000 * 24 * 60 * MINUTE);
    expect(await signIn()).toMatchObject({ session: { mustChangePassword: false } });
  });

  it('when it does not meet the rules any more', async () => {
    saveSecuritySettings({ ...DEFAULT_SECURITY_SETTINGS, minLength: 20 });
    expect(await signIn()).toMatchObject({ session: { mustChangePassword: true } });
  });
});
