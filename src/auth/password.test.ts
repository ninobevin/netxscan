import { expect, it } from 'vitest';
import { parsePassword } from './password';

it('accepts a password of 8 characters or more', () => {
  expect(parsePassword('12345678', true)).toBe('12345678');
});

it('refuses a password that is too short', () => {
  expect(parsePassword('1234567', true)).toEqual({
    error: 'Password must be at least 8 characters.',
  });
});

it.each([undefined, null, '', 12345678])('treats %s as no password', (value) => {
  expect(parsePassword(value, true)).toEqual({ error: 'Password is required.' });
  expect(parsePassword(value, false)).toBeNull();
});
