import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSession, setSession } from '../auth/session';
import { getDb } from '../db/client';
import { openTestDatabase } from '../db/test-database';
import type { UserRole } from '../shared/auth-types';
import type { DocumentChangeResult } from '../shared/evidence-types';
import { ipcChannels } from '../shared/ipc-channels';
import { listDocuments } from './documents';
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

function call(channel: string, payload: unknown = {}): Promise<DocumentChangeResult> {
  return mocks.handlers.get(channel)?.(null, payload) as Promise<DocumentChangeResult>;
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
  it('lets the user role upload, replace, share and open', async () => {
    signIn('user');
    expect(await call(ipcChannels.documentAdd, { controlId, title: '', type: 'form' })).toEqual({
      ok: true,
    });
    const [document] = listDocuments(controlId);
    expect(document.versions[0].addedBy).toBe('user');
    const { id } = document;
    expect((await call(ipcChannels.documentReplace, { id })).ok).toBe(true);
    const controlIds = [controlId, controlId + 1];
    expect((await call(ipcChannels.documentSetControls, { id, controlIds })).ok).toBe(true);
    const versionId = document.versions[0].id;
    expect((await call(ipcChannels.documentOpen, { versionId })).ok).toBe(true);
    expect(mocks.openPath).toHaveBeenCalledOnce();
  });

  it('lets only administrators remove documents and set results', async () => {
    signIn('user');
    await call(ipcChannels.documentAdd, { controlId, title: '', type: 'form' });
    const [{ id }] = listDocuments(controlId);
    const refused = { ok: false, error: 'Not allowed.' };
    const result = { controlId, result: 'compliant', note: '' };
    expect(await call(ipcChannels.documentRemove, { id, controlId })).toEqual(refused);
    expect(await call(ipcChannels.reviewSave, result)).toEqual(refused);
    const moved = await call(ipcChannels.documentSetControls, { id, controlIds: [controlId + 1] });
    expect(moved.ok).toBe(false);

    signIn('administrator');
    expect((await call(ipcChannels.reviewSave, result)).ok).toBe(true);
    expect((await call(ipcChannels.documentRemove, { id, controlId })).ok).toBe(true);
  });

  it.each([
    ipcChannels.documentList,
    ipcChannels.documentListAll,
    ipcChannels.documentSetControls,
    ipcChannels.reviewGet,
    ipcChannels.reviewSave,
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
    expect(result).toEqual({ ok: true, cancelled: true });
    expect(await call(ipcChannels.documentList, { controlId })).toEqual({ ok: true, documents: [] });
  });
});
