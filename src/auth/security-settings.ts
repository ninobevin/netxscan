import { getDb } from '../db/client';
import {
  DEFAULT_SECURITY_SETTINGS,
  SECURITY_LIMITS,
  type SecurityNumber,
  type SecuritySettings,
} from '../shared/security-types';

const KEY = 'security_settings';

export function getSecuritySettings(): SecuritySettings {
  const row = getDb().prepare('SELECT value FROM app_meta WHERE key = ?').get(KEY);
  const saved = row ? (JSON.parse(String(row.value)) as Partial<SecuritySettings>) : {};
  return { ...DEFAULT_SECURITY_SETTINGS, ...saved };
}

function readNumber(input: Record<string, unknown>, name: SecurityNumber): number {
  const { label, min, max } = SECURITY_LIMITS[name];
  const value = input[name];
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${label} must be ${min} to ${max}.`);
  }
  return value;
}

export function saveSecuritySettings(input: Record<string, unknown>): void {
  const settings: SecuritySettings = {
    minLength: readNumber(input, 'minLength'),
    requireComplexity: input.requireComplexity === true,
    blockedPrevious: readNumber(input, 'blockedPrevious'),
    maxAgeDays: readNumber(input, 'maxAgeDays'),
    codeAtSignIn: input.codeAtSignIn === true,
    maxFailedAttempts: readNumber(input, 'maxFailedAttempts'),
    lockMinutes: readNumber(input, 'lockMinutes'),
    idleMinutes: readNumber(input, 'idleMinutes'),
  };
  getDb()
    .prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)')
    .run(KEY, JSON.stringify(settings));
}
