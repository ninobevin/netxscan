import { afterEach, beforeEach, expect, it } from 'vitest';
import { openTestDatabase } from '../db/test-database';
import { DEFAULT_SECURITY_SETTINGS } from '../shared/security-types';
import { getSecuritySettings, saveSecuritySettings } from './security-settings';

let cleanUp: () => void;

beforeEach(async () => {
  ({ cleanUp } = await openTestDatabase());
});

afterEach(() => cleanUp());

it('starts with what ADHICS asks for', () => {
  expect(getSecuritySettings()).toEqual(DEFAULT_SECURITY_SETTINGS);
});

it('saves changes', () => {
  const settings = { ...DEFAULT_SECURITY_SETTINGS, minLength: 16, codeAtSignIn: true };
  saveSecuritySettings(settings);
  expect(getSecuritySettings()).toEqual(settings);
});

it.each([
  [{ minLength: 7 }, 'Minimum password length must be 8 to 64.'],
  [{ maxFailedAttempts: 0 }, 'Failed attempts before an account is locked must be 3 to 10.'],
  [{ maxAgeDays: 1.5 }, 'Days until a password must be changed must be 0 to 365.'],
  [{ idleMinutes: NaN }, 'Minutes without activity until sign-out must be 0 to 240.'],
])('refuses %j', (change, error) => {
  expect(() => saveSecuritySettings({ ...DEFAULT_SECURITY_SETTINGS, ...change })).toThrow(error);
  expect(getSecuritySettings()).toEqual(DEFAULT_SECURITY_SETTINGS);
});
