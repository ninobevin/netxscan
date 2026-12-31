import { getDb } from '../db/client';
import { getSecuritySettings } from './security-settings';

/** What to tell a user whose account is locked, or null when it is not. */
export function lockedMessage(userId: number): string | null {
  const row = getDb().prepare('SELECT locked_until FROM users WHERE id = ?').get(userId);
  const msLeft = row?.locked_until ? Date.parse(String(row.locked_until)) - Date.now() : 0;
  if (msLeft <= 0) {
    return null;
  }
  const minutes = Math.ceil(msLeft / 60_000);
  return `Too many failed attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`;
}

/** Counts a wrong password or code, and locks the account when there were too many. */
export function recordFailedAttempt(userId: number): void {
  const { maxFailedAttempts, lockMinutes } = getSecuritySettings();
  getDb()
    .prepare('UPDATE users SET failed_attempts = failed_attempts + 1 WHERE id = ?')
    .run(userId);
  getDb()
    .prepare(
      'UPDATE users SET failed_attempts = 0, locked_until = ? WHERE id = ? AND failed_attempts >= ?',
    )
    .run(new Date(Date.now() + lockMinutes * 60_000).toISOString(), userId, maxFailedAttempts);
}

export function clearFailedAttempts(userId: number): void {
  getDb()
    .prepare('UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = ?')
    .run(userId);
}
