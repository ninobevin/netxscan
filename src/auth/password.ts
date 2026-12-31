import bcrypt from 'bcryptjs';
import { getDb } from '../db/client';
import { passwordRulesText } from '../shared/security-types';
import { getSecuritySettings } from './security-settings';

const COMPLEXITY = [/[A-Z]/, /[a-z]/, /[0-9]/, /[^A-Za-z0-9\s]/];

export function meetsPasswordRules(password: string): boolean {
  const { minLength, requireComplexity } = getSecuritySettings();
  return (
    password.length >= minLength &&
    (!requireComplexity || COMPLEXITY.every((pattern) => pattern.test(password)))
  );
}

export function parsePassword(value: unknown, required: boolean): string | null | { error: string } {
  const password = typeof value === 'string' ? value : '';
  if (!password) {
    return required ? { error: 'Password is required.' } : null;
  }
  return meetsPasswordRules(password)
    ? password
    : { error: passwordRulesText(getSecuritySettings()) };
}

/** Whether this is the user's current password, or an earlier one the rules still block. */
export function isRecentPassword(userId: number, password: string): boolean {
  const current = getDb().prepare('SELECT password_hash FROM users WHERE id = ?').all(userId);
  const earlier = getDb()
    .prepare('SELECT password_hash FROM password_history WHERE user_id = ? ORDER BY id DESC LIMIT ?')
    .all(userId, getSecuritySettings().blockedPrevious);
  return [...current, ...earlier].some((row) =>
    bcrypt.compareSync(password, String(row.password_hash)),
  );
}

/** Saves a new password and unlocks the account. A temporary one must be changed at sign-in. */
export function savePassword(userId: number, password: string, temporary = false): void {
  const hash = bcrypt.hashSync(password, 10);
  const save = getDb().transaction(() => {
    getDb()
      .prepare(
        `INSERT INTO password_history (user_id, password_hash)
         SELECT id, password_hash FROM users WHERE id = ?`,
      )
      .run(userId);
    getDb()
      .prepare(
        `UPDATE users
            SET password_hash = ?, password_changed_at = ?, must_change_password = ?,
                failed_attempts = 0, locked_until = NULL
          WHERE id = ?`,
      )
      .run(hash, new Date().toISOString(), temporary ? 1 : 0, userId);
  });
  save(undefined);
}
