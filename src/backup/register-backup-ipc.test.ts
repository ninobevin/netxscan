import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSession, getActiveSession, setSession } from '../auth/session';
import { getDb } from '../db/client';
import { openTestDatabase } from '../db/test-database';
import type { UserRole } from '../shared/auth-types';
import { ipcChannels } from '../shared/ipc-channels';
import { runTask } from '../tasks/task-runner';
import { registerBackupIpc } from './register-backup-ipc';

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, (event: unknown, payload: unknown) => Promise<unknown>>(),
  showOpenDialog: vi.fn(),
  showSaveDialog: vi.fn(),
}));
vi.mock('electron', () => ({
  app: { getPath: () => '' },
  ipcMain: {
    handle: (channel: string, handler: never) => mocks.handlers.set(channel, handler),
  },
  BrowserWindow: { getFocusedWindow: () => null as unknown },
  dialog: { showOpenDialog: mocks.showOpenDialog, showSaveDialog: mocks.showSaveDialog },
  safeStorage: {},
}));

const password = 'a long password';
let cleanUp: () => void;
let backupFile: string;

function call(channel: string, payload: unknown = {}): Promise<unknown> {
  const event = { sender: { isDestroyed: () => true } };
  return mocks.handlers.get(channel)?.(event, payload) as Promise<unknown>;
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
  registerBackupIpc();
  backupFile = path.join(path.dirname(getDb().filePath), 'test.nxbackup');
  mocks.showSaveDialog.mockReset().mockResolvedValue({ canceled: false, filePath: backupFile });
  mocks.showOpenDialog.mockReset().mockResolvedValue({ canceled: false, filePaths: [backupFile] });
});

afterEach(() => {
  clearSession();
  cleanUp();
});

describe('backup and restore', () => {
  it.each([ipcChannels.backupStatus, ipcChannels.backupCreate, ipcChannels.backupRestore])(
    '%s is only for administrators',
    async (channel) => {
      expect((await call(channel, { password })) as object).toMatchObject({ ok: false });
      signIn('user');
      expect(await call(channel, { password })).toEqual({ ok: false, error: 'Not allowed.' });
      expect(mocks.showSaveDialog).not.toHaveBeenCalled();
      expect(mocks.showOpenDialog).not.toHaveBeenCalled();
    },
  );

  it('sign the administrator out after a restore', async () => {
    signIn('administrator');
    expect(await call(ipcChannels.backupCreate, { password })).toEqual({
      ok: true,
      path: backupFile,
    });
    expect(getActiveSession()).not.toBeNull();
    expect(await call(ipcChannels.backupRestore, { password })).toMatchObject({
      ok: true,
      restored: { aiKeyRemoved: false },
    });
    expect(getActiveSession()).toBeNull();
  });

  it('stay signed in when the restore fails', async () => {
    signIn('administrator');
    fs.writeFileSync(backupFile, 'something else');
    expect(await call(ipcChannels.backupRestore, { password })).toMatchObject({ ok: false });
    expect(getActiveSession()).not.toBeNull();
  });

  it('refuse a short password', async () => {
    signIn('administrator');
    expect(await call(ipcChannels.backupCreate, { password: 'short' })).toMatchObject({
      ok: false,
    });
    expect(mocks.showSaveDialog).not.toHaveBeenCalled();
  });

  it('do nothing when the file dialog is cancelled', async () => {
    signIn('administrator');
    mocks.showSaveDialog.mockResolvedValue({ canceled: true, filePath: '' });
    mocks.showOpenDialog.mockResolvedValue({ canceled: true, filePaths: [] });
    expect(await call(ipcChannels.backupCreate, { password })).toEqual({ ok: true, path: null });
    expect(await call(ipcChannels.backupRestore, { password })).toEqual({
      ok: true,
      restored: null,
    });
  });

  it('wait for a running task to finish', async () => {
    signIn('administrator');
    let finish: () => void = () => undefined;
    const scan = runTask(
      { kind: 'scan', label: 'Quick scan', total: null, onStatus: () => undefined },
      () => new Promise<void>((resolve) => (finish = resolve)),
    );
    expect(await call(ipcChannels.backupRestore, { password })).toMatchObject({
      ok: false,
      error: expect.stringContaining('Quick scan is running'),
    });
    finish();
    await scan;
  });
});
