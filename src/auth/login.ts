import bcrypt from 'bcryptjs';
import type { LoginResult } from '../shared/auth-types';
import { getDb } from '../db/client';
import { clearFailedAttempts, lockedMessage, recordFailedAttempt } from './lockout';
import { meetsPasswordRules } from './password';
import { getSecuritySettings } from './security-settings';
import { setSession } from './session';
import { anyAuthenticatorEnrolled, loadAuthRow, publicSessionFromRow, verifyTotp } from './totp';

export async function login(payload: unknown): Promise<LoginResult> {
  if (!payload || typeof payload !== 'object') {
    return { ok: false, error: 'Username and password are required.' };
  }

  const username = String((payload as { username?: unknown }).username ?? '').trim();
  const password = String((payload as { password?: unknown }).password ?? '');
  const code = String((payload as { code?: unknown }).code ?? '').trim();

  if (!username || !password) {
    return { ok: false, error: 'Username and password are required.' };
  }

  const row = loadAuthRow(username);
  if (!row) {
    return { ok: false, error: 'Invalid username or password.' };
  }

  const locked = lockedMessage(row.id);
  if (locked) {
    return { ok: false, error: locked };
  }

  const matches = await bcrypt.compare(password, row.password_hash);
  if (!matches) {
    recordFailedAttempt(row.id);
    return { ok: false, error: lockedMessage(row.id) ?? 'Invalid username or password.' };
  }

  if (!anyAuthenticatorEnrolled() && publicSessionFromRow(row).role !== 'administrator') {
    return {
      ok: false,
      error: 'Sign in with the default administrator account to finish first-time setup.',
    };
  }

  // A user without an authenticator sets one up right after this, so there is no code to ask for.
  if (getSecuritySettings().codeAtSignIn && row.totp_enabled && row.totp_secret) {
    if (!code) {
      return { ok: false, error: 'Enter your authenticator code.', codeRequired: true };
    }
    if (!verifyTotp(row.totp_secret, row.username, code)) {
      recordFailedAttempt(row.id);
      const nowLocked = lockedMessage(row.id);
      return nowLocked
        ? { ok: false, error: nowLocked }
        : { ok: false, error: 'Invalid authenticator code.', codeRequired: true };
    }
  }

  clearFailedAttempts(row.id);
  // Only sign-in sees the password itself, so this is where one that breaks newer rules is found.
  if (!meetsPasswordRules(password)) {
    getDb().prepare('UPDATE users SET must_change_password = 1 WHERE id = ?').run(row.id);
    row.must_change_password = 1;
  }

  const session = publicSessionFromRow(row);
  setSession(session);
  return { ok: true, session };
}
