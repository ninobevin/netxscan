import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { clearSession, setSession } from '../auth/session';
import { openTestDatabase } from '../db/test-database';
import type { UserRole } from '../shared/auth-types';
import { ipcChannels } from '../shared/ipc-channels';
import { registerLocationIpc } from './register-location-ipc';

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
  registerLocationIpc();
});

afterEach(() => {
  clearSession();
  cleanUp();
});

it.each([
  ipcChannels.branchSave,
  ipcChannels.branchDelete,
  ipcChannels.locationSave,
  ipcChannels.locationDelete,
  ipcChannels.assetSetLocation,
])('%s is refused for the user role', (channel) => {
  signIn('user');
  expect(call(channel, {})).toEqual({ ok: false, error: 'Not allowed.' });
});

it('checks what it is sent', () => {
  signIn('administrator');
  expect(call(ipcChannels.locationSave, { name: 'Room 1' }).error).toBe('Choose a branch.');
  expect(call(ipcChannels.assetSetLocation, { ids: [], locationId: 1 }).error).toBe(
    'Select at least one device.',
  );
  expect(call(ipcChannels.assetSetLocation, { ids: [1] }).error).toBe('Invalid location.');
});
