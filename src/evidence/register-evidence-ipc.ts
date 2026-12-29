import { BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { requireAppSession, requireRole } from '../auth/session';
import { errorMessage } from '../ipc/error-message';
import { asBody, asNumber, asString } from '../ipc/payload';
import type { ControlDocument, DocumentType } from '../shared/evidence-types';
import { ipcChannels } from '../shared/ipc-channels';
import {
  addDocument,
  documentFilePath,
  listDocuments,
  removeDocument,
  replaceDocument,
} from './documents';
import { ALLOWED_EXTENSIONS } from './file-store';

type Payload = Record<string, unknown>;

/** Registers a handler that returns `{ ok: true, ... }`, or `{ ok: false, error }` if it throws. */
function handle(channel: string, action: (payload: Payload) => object | Promise<object>): void {
  ipcMain.handle(channel, async (_event, payload: unknown) => {
    try {
      return { ok: true, ...(await action(asBody(payload))) };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });
}

/** Asks the person for a file. The path never comes from the page, only from this dialog. */
async function chooseFile(): Promise<string | null> {
  const options: Electron.OpenDialogOptions = {
    title: 'Choose a document',
    properties: ['openFile'],
    filters: [{ name: 'PDF, Word, Excel or image', extensions: ALLOWED_EXTENSIONS }],
  };
  const parent = BrowserWindow.getFocusedWindow();
  const chosen = parent
    ? await dialog.showOpenDialog(parent, options)
    : await dialog.showOpenDialog(options);
  return chosen.canceled ? null : (chosen.filePaths[0] ?? null);
}

async function upload(save: (sourcePath: string) => ControlDocument[]): Promise<object> {
  const sourcePath = await chooseFile();
  return sourcePath ? { documents: save(sourcePath) } : { documents: [], cancelled: true };
}

export function registerEvidenceIpc(): void {
  handle(ipcChannels.documentList, (payload) => {
    requireAppSession();
    return { documents: listDocuments(asNumber(payload.controlId) ?? 0) };
  });

  handle(ipcChannels.documentAdd, (payload) => {
    const { username } = requireAppSession();
    return upload((sourcePath) =>
      addDocument(
        {
          controlId: asNumber(payload.controlId) ?? 0,
          title: asString(payload.title),
          type: asString(payload.type) as DocumentType,
          sourcePath,
        },
        username,
      ),
    );
  });

  handle(ipcChannels.documentReplace, (payload) => {
    const { username } = requireAppSession();
    return upload((sourcePath) =>
      replaceDocument(asNumber(payload.id) ?? 0, sourcePath, username),
    );
  });

  handle(ipcChannels.documentRemove, (payload) => {
    requireRole('administrator');
    return { documents: removeDocument(asNumber(payload.id) ?? 0) };
  });

  handle(ipcChannels.documentOpen, async (payload) => {
    requireAppSession();
    const problem = await shell.openPath(documentFilePath(asNumber(payload.versionId) ?? 0));
    if (problem) {
      throw new Error(problem);
    }
    return {};
  });
}
