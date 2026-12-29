import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSession, setSession } from '../auth/session';
import { getDb } from '../db/client';
import { openTestDatabase } from '../db/test-database';
import type { UserRole } from '../shared/auth-types';
import type { DocumentListResult } from '../shared/evidence-types';
import { ipcChannels } from '../shared/ipc-channels';
import { registerEvidenceIpc } from './register-evidence-ipc';

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, (event: unknown, payload: unknown) => Promise<unknown>>(),
  showOpenDialog: vi.fn(),
  openPath: vi.fn(),
}));
vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, handler: never) => mocks.handlers.set(channel, handler),
  },
  BrowserWindow: { getFocusedWindow: () => null as unknown },
  dialog: { showOpenDialog: mocks.showOpenDialog },
  shell: { openPath: mocks.openPath },
}));

let cleanUp: () => void;
let controlId: number;

function call(channel: string, payload: unknown = {}): Promise<DocumentListResult> {
  return mocks.handlers.get(channel)?.(null, payload) as Promise<DocumentListResult>;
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
  registerEvidenceIpc();
  const control = getDb().prepare(`SELECT id FROM adhics_controls WHERE code = 'HR 1.1'`).get();
  controlId = Number(control?.id);
  const sourcePath = path.join(path.dirname(getDb().filePath), 'policy.pdf');
  fs.writeFileSync(sourcePath, '%PDF');
  mocks.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [sourcePath] });
  mocks.openPath.mockReset().mockResolvedValue('');
});

afterEach(() => {
  clearSession();
  cleanUp();
});

describe('evidence permissions', () => {
  it('lets the user role upload, replace and open, but not remove', async () => {
    signIn('user');
    const added = await call(ipcChannels.documentAdd, { controlId, title: '', type: 'form' });
    if (!added.ok) {
      throw new Error(added.error);
    }
    const [document] = added.documents;
    expect(document.versions[0].addedBy).toBe('user');
    expect((await call(ipcChannels.documentReplace, { id: document.id })).ok).toBe(true);
    const versionId = document.versions[0].id;
    expect((await call(ipcChannels.documentOpen, { versionId })).ok).toBe(true);
    expect(mocks.openPath).toHaveBeenCalledOnce();
    expect(await call(ipcChannels.documentRemove, { id: document.id })).toEqual({
      ok: false,
      error: 'Not allowed.',
    });

    signIn('administrator');
    expect((await call(ipcChannels.documentRemove, { id: document.id })).ok).toBe(true);
  });

  it.each([
    ipcChannels.documentList,
    ipcChannels.documentAdd,
    ipcChannels.documentReplace,
    ipcChannels.documentRemove,
    ipcChannels.documentOpen,
  ])('%s is refused when signed out', async (channel) => {
    expect((await call(channel)).ok).toBe(false);
  });

  it('changes nothing when the file dialog is cancelled', async () => {
    signIn('user');
    mocks.showOpenDialog.mockResolvedValue({ canceled: true, filePaths: [] });
    const result = await call(ipcChannels.documentAdd, { controlId, title: '', type: 'form' });
    expect(result).toEqual({ ok: true, documents: [], cancelled: true });
    expect(await call(ipcChannels.documentList, { controlId })).toEqual({ ok: true, documents: [] });
  });
});
