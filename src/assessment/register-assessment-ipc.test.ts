import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerAdhicsIpc } from '../adhics/register-adhics-ipc';
import { clearSession, setSession } from '../auth/session';
import { openTestDatabase } from '../db/test-database';
import type { UserRole } from '../shared/auth-types';
import { ipcChannels } from '../shared/ipc-channels';
import { registerRunChecksIpc } from '../run-checks/register-run-checks-ipc';
import { runTask } from '../tasks/task-runner';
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
  registerRunChecksIpc();
});

afterEach(() => {
  clearSession();
  cleanUp();
});

const CHANGES = [
  ipcChannels.assessmentStart,
  ipcChannels.assessmentRecordResult,
  ipcChannels.assessmentSetNotCheckedReason,
  ipcChannels.assessmentFinish,
  ipcChannels.assessmentDiscard,
  ipcChannels.findingUpdateStatus,
  ipcChannels.runOverview,
  ipcChannels.runStart,
];

describe('assessment permissions', () => {
  it.each(CHANGES)('%s is refused for the user role', async (channel) => {
    signIn('user');
    expect(await call(channel, {})).toEqual({ ok: false, error: 'Not allowed.' });
  });

  it.each(CHANGES)('%s is open to administrators', async (channel) => {
    signIn('administrator');
    expect((await call(channel, {})).error).not.toBe('Not allowed.');
  });

  it('lets the user role view assessments and current results', () => {
    signIn('user');
    expect(call(ipcChannels.assessmentList).ok).toBe(true);
    expect(call(ipcChannels.assessmentCurrentResults).ok).toBe(true);
  });

  it('does not finish or discard an assessment while checks are running', async () => {
    signIn('administrator');
    const options = {
      kind: 'checks',
      label: 'Checks of ASM-1',
      total: 1,
      onStatus: vi.fn(),
    } as const;
    await runTask(options, async () => {
      for (const channel of [ipcChannels.assessmentFinish, ipcChannels.assessmentDiscard]) {
        expect(call(channel, { id: 1 }).error).toContain('Checks of ASM-1 is running');
      }
    });
  });

  it('shows nothing when signed out', () => {
    expect(call(ipcChannels.assessmentList).ok).toBe(false);
  });
});
