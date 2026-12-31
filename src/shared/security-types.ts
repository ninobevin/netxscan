/** The sign-in rules an administrator sets under Settings, Security. */
export type SecuritySettings = {
  minLength: number;
  requireComplexity: boolean;
  /** How many earlier passwords can't be used again. The current one never can. */
  blockedPrevious: number;
  /** Days until a password must be changed. 0 means never. */
  maxAgeDays: number;
  /** Asks for the authenticator code at every sign-in. */
  codeAtSignIn: boolean;
  maxFailedAttempts: number;
  lockMinutes: number;
  /** Minutes without activity until sign-out. 0 means never. */
  idleMinutes: number;
};

/** ADHICS AC 2.3 sets the password and lockout values, and AC 6.1 asks for the idle sign-out. */
export const DEFAULT_SECURITY_SETTINGS: SecuritySettings = {
  minLength: 12,
  requireComplexity: true,
  blockedPrevious: 3,
  maxAgeDays: 90,
  codeAtSignIn: false,
  maxFailedAttempts: 5,
  lockMinutes: 15,
  idleMinutes: 15,
};

export type SecurityNumber = Exclude<keyof SecuritySettings, 'requireComplexity' | 'codeAtSignIn'>;

export const SECURITY_LIMITS: Record<SecurityNumber, { label: string; min: number; max: number }> = {
  minLength: { label: 'Minimum password length', min: 8, max: 64 },
  blockedPrevious: { label: 'Previous passwords that can’t be reused', min: 0, max: 10 },
  maxAgeDays: { label: 'Days until a password must be changed', min: 0, max: 365 },
  maxFailedAttempts: { label: 'Failed attempts before an account is locked', min: 3, max: 10 },
  lockMinutes: { label: 'Minutes an account stays locked', min: 5, max: 1440 },
  idleMinutes: { label: 'Minutes without activity until sign-out', min: 0, max: 240 },
};

export function passwordRulesText({ minLength, requireComplexity }: SecuritySettings): string {
  const complexity = requireComplexity
    ? ', with an uppercase letter, a lowercase letter, a number and a special character'
    : '';
  return `Password must be at least ${minLength} characters${complexity}.`;
}

export type SecuritySettingsResult =
  { ok: true; settings: SecuritySettings } | { ok: false; error: string };
