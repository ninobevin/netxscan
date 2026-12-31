import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openTestDatabase } from '../db/test-database';
import { DEFAULT_SECURITY_SETTINGS } from '../shared/security-types';
import { isRecentPassword, parsePassword, savePassword } from './password';
import { saveSecuritySettings } from './security-settings';

const ADMIN_ID = 1;

let cleanUp: () => void;

beforeEach(async () => {
  ({ cleanUp } = await openTestDatabase());
});

afterEach(() => cleanUp());

describe('password rules', () => {
  it('accepts 12 characters with all four kinds', () => {
    expect(parsePassword('Abcdefghij1!', true)).toBe('Abcdefghij1!');
  });

  it.each([
    ['too short', 'Abcdefghi1!'],
    ['no uppercase letter', 'abcdefghij1!'],
    ['no lowercase letter', 'ABCDEFGHIJ1!'],
    ['no number', 'Abcdefghijk!'],
    ['no special character', 'Abcdefghij12'],
  ])('refuses a password with %s', (_case, password) => {
    expect(parsePassword(password, true)).toEqual({
      error:
        'Password must be at least 12 characters, with an uppercase letter, a lowercase letter, a number and a special character.',
    });
  });

  it('follows the settings', () => {
    saveSecuritySettings({ ...DEFAULT_SECURITY_SETTINGS, minLength: 8, requireComplexity: false });
    expect(parsePassword('abcdefgh', true)).toBe('abcdefgh');
    expect(parsePassword('abcdefg', true)).toEqual({
      error: 'Password must be at least 8 characters.',
    });
  });

  it.each([undefined, null, '', 123456789012])('treats %s as no password', (value) => {
    expect(parsePassword(value, true)).toEqual({ error: 'Password is required.' });
    expect(parsePassword(value, false)).toBeNull();
  });
});

describe('reusing passwords', () => {
  beforeEach(() => {
    ['first', 'second', 'third', 'fourth', 'fifth'].forEach((password) =>
      savePassword(ADMIN_ID, password),
    );
  });

  it('blocks the current password and the 3 before it', () => {
    expect(isRecentPassword(ADMIN_ID, 'fifth')).toBe(true);
    expect(isRecentPassword(ADMIN_ID, 'second')).toBe(true);
    expect(isRecentPassword(ADMIN_ID, 'first')).toBe(false);
  });

  it('blocks only the current one when the setting is 0', () => {
    saveSecuritySettings({ ...DEFAULT_SECURITY_SETTINGS, blockedPrevious: 0 });
    expect(isRecentPassword(ADMIN_ID, 'fifth')).toBe(true);
    expect(isRecentPassword(ADMIN_ID, 'fourth')).toBe(false);
  });
});
