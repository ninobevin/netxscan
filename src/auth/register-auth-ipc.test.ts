import * as OTPAuth from 'otpauth';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AppDatabase } from '../db/client';
import { openTestDatabase } from '../db/test-database';
import { ipcChannels } from '../shared/ipc-channels';
import { DEFAULT_SECURITY_SETTINGS } from '../shared/security-types';
import { registerAuthIpc } from './register-auth-ipc';
import { savePassword } from './password';
import { clearSession } from './session';
import { clearPendingTotp } from './totp';

type Handler = (event: unknown, payload?: unknown) => unknown;

const handlers = vi.hoisted(() => new Map<string, unknown>());
vi.mock('electron', () => ({
  ipcMain: { handle: (channel: string, handler: unknown) => handlers.set(channel, handler) },
}));
// Return the QR code's text instead of an image, so tests can read the secret in it.
vi.mock('qrcode', () => ({ default: { toDataURL: async (text: string) => text } }));

const adminChannels = [
  ipcChannels.userList,
  ipcChannels.userAdd,
  ipcChannels.userUpdate,
  ipcChannels.userDelete,
  ipcChannels.userResetAuthenticator,
  ipcChannels.securitySaveSettings,
];

let db: AppDatabase;
let cleanUp: () => void;

async function call(channel: string, payload?: unknown) {
  return (handlers.get(channel) as Handler)(null, payload);
}

function finishSetupForEveryone(): void {
  db.exec('UPDATE users SET totp_enabled = 1');
  savePassword(1, 'Password-2468');
  savePassword(2, 'Password-2468');
}

beforeEach(async () => {
  ({ db, cleanUp } = await openTestDatabase());
  registerAuthIpc();
});

afterEach(() => {
  clearPendingTotp();
  clearSession();
  cleanUp();
});

it('takes the default administrator through first-time setup', async () => {
  expect(await call(ipcChannels.setupStatus)).toEqual({ firstTimeSetup: true });
  await call(ipcChannels.login, { username: 'admin', password: 'Admin123!' });
  expect(await call(ipcChannels.userList)).toEqual({
    ok: false,
    error: 'Finish account setup first.',
  });

  await call(ipcChannels.changePassword, {
    currentPassword: 'Admin123!',
    nextPassword: 'NewPassword1!',
  });
  const { qrDataUrl } = (await call(ipcChannels.totpBegin)) as { qrDataUrl: string };
  const code = OTPAuth.URI.parse(qrDataUrl).generate();
  expect(await call(ipcChannels.totpConfirm, { code })).toMatchObject({
    ok: true,
    session: { setupRequired: false },
  });

  expect(await call(ipcChannels.setupStatus)).toEqual({ firstTimeSetup: false });
  expect(await call(ipcChannels.userList)).toMatchObject({ ok: true });
});

it.each([
  ipcChannels.changePassword,
  ipcChannels.totpBegin,
  ipcChannels.totpConfirm,
  ipcChannels.profileUpdate,
  ...adminChannels,
])('%s is refused before sign-in', async (channel) => {
  expect(await call(channel, {})).toEqual({ ok: false, error: 'Not signed in.' });
});

it.each(adminChannels)('%s is refused for the user role', async (channel) => {
  finishSetupForEveryone();
  await call(ipcChannels.login, { username: 'support', password: 'Password-2468' });
  expect(await call(channel, {})).toEqual({ ok: false, error: 'Not allowed.' });
});

it('saves the security settings, and shows them before sign-in', async () => {
  finishSetupForEveryone();
  await call(ipcChannels.login, { username: 'admin', password: 'Password-2468' });
  const settings = { ...DEFAULT_SECURITY_SETTINGS, minLength: 14 };
  expect(await call(ipcChannels.securitySaveSettings, settings)).toEqual({ ok: true, settings });

  await call(ipcChannels.logout);
  expect(await call(ipcChannels.securityGetSettings)).toEqual({ ok: true, settings });
});

it('signs out', async () => {
  finishSetupForEveryone();
  await call(ipcChannels.login, { username: 'admin', password: 'Password-2468' });
  expect(await call(ipcChannels.getSession)).toMatchObject({ username: 'admin' });

  await call(ipcChannels.logout);
  expect(await call(ipcChannels.getSession)).toBeNull();
  expect(await call(ipcChannels.userList)).toEqual({ ok: false, error: 'Not signed in.' });
});
