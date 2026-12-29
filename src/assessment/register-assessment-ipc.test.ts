import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerAdhicsIpc } from '../adhics/register-adhics-ipc';
import { clearSession, setSession } from '../auth/session';
import { openTestDatabase } from '../db/test-database';
import type { UserRole } from '../shared/auth-types';
import { ipcChannels } from '../shared/ipc-channels';
import { registerAssessmentIpc } from './register-assessment-ipc';

type Handler = (event: unknown, payload?: unknown) => { ok: boolean; error?: string };

const handlers = vi.hoisted(() => new Map<string, unknown>());
vi.mock('electron', () => ({
  ipcMain: { handle: (channel: string, handler: unknown) => handlers.set(channel, handler) },
}));

let cleanUp: () => void;

function call(channel: string, payload?: unknown) {
  return (handlers.get(channel) as Handler)(null, payload);
}

function signIn(role: UserRole): void {
  setSession({
    username: role,
    role,
    setupRequired: false,
    mustChangePassword: false,
    totpEnabled: true,
    fullName: '',
    address: '',
    contact: '',
    email: '',
    position: '',
  });
}

beforeEach(async () => {
  ({ cleanUp } = await openTestDatabase());
  registerAssessmentIpc();
  registerAdhicsIpc();
});

afterEach(() => {
  clearSession();
  cleanUp();
});

const CHANGES = [
  ipcChannels.assessmentStart,
  ipcChannels.assessmentRecordResult,
  ipcChannels.assessmentSetNotCheckedReason,
  ipcChannels.assessmentReviewControl,
  ipcChannels.assessmentFinish,
  ipcChannels.assessmentDiscard,
  ipcChannels.findingUpdateStatus,
];

describe('assessment permissions', () => {
  it.each(CHANGES)('%s is refused for the user role', (channel) => {
    signIn('user');
    expect(call(channel, {})).toEqual({ ok: false, error: 'Not allowed.' });
  });

  it.each(CHANGES)('%s is open to administrators', (channel) => {
    signIn('administrator');
    expect(call(channel, {}).error).not.toBe('Not allowed.');
  });

  it('lets the user role view assessments and current results', () => {
    signIn('user');
    expect(call(ipcChannels.assessmentList).ok).toBe(true);
    expect(call(ipcChannels.assessmentCurrentResults).ok).toBe(true);
  });

  it('shows nothing when signed out', () => {
    expect(call(ipcChannels.assessmentList).ok).toBe(false);
  });
});
