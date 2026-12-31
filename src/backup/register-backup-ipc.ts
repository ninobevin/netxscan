import { BrowserWindow, app, dialog, type IpcMainInvokeEvent } from 'electron';
import path from 'node:path';
import { clearSession, requireRole } from '../auth/session';
import { handle } from '../ipc/handle';
import { asString } from '../ipc/payload';
import { BACKUP_PASSWORD_MIN_LENGTH, type RestoredBackup } from '../shared/backup-types';
import { ipcChannels } from '../shared/ipc-channels';
import { sendTaskStatus } from '../tasks/send-task-status';
import { runTask } from '../tasks/task-runner';
import { createBackup, lastBackupAt, restoreBackup } from './backup';

const FILE_TYPES = [{ name: 'NetXScan backup', extensions: ['nxbackup'] }];

/** Asks where to save the backup. Paths never come from the page, only from these dialogs. */
async function chooseTarget(): Promise<string | null> {
  const today = new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD in local time
  const options: Electron.SaveDialogOptions = {
    title: 'Save backup',
    defaultPath: path.join(app.getPath('documents'), `netxscan-${today}.nxbackup`),
    filters: FILE_TYPES,
  };
  const parent = BrowserWindow.getFocusedWindow();
  const chosen = parent
    ? await dialog.showSaveDialog(parent, options)
    : await dialog.showSaveDialog(options);
  return chosen.canceled ? null : chosen.filePath || null;
}

async function chooseSource(): Promise<string | null> {
  const options: Electron.OpenDialogOptions = {
    title: 'Choose a backup',
    properties: ['openFile'],
    filters: FILE_TYPES,
  };
  const parent = BrowserWindow.getFocusedWindow();
  const chosen = parent
    ? await dialog.showOpenDialog(parent, options)
    : await dialog.showOpenDialog(options);
  return chosen.canceled ? null : (chosen.filePaths[0] ?? null);
}

/** Runs as a task, so that no scan or check writes data during a backup or restore. */
function runBackupTask(
  event: IpcMainInvokeEvent,
  label: string,
  work: (signal: AbortSignal) => Promise<void>,
): Promise<{ cancelled: boolean }> {
  return runTask(
    { kind: 'backup', label, total: null, onStatus: sendTaskStatus(event.sender) },
    ({ signal }) => work(signal),
  );
}

export function registerBackupIpc(): void {
  handle(ipcChannels.backupStatus, () => {
    requireRole('administrator');
    return { lastBackupAt: lastBackupAt() };
  });

  handle(ipcChannels.backupCreate, async (input, event) => {
    requireRole('administrator');
    const password = asString(input.password);
    if (password.length < BACKUP_PASSWORD_MIN_LENGTH) {
      throw new Error(`Use at least ${BACKUP_PASSWORD_MIN_LENGTH} characters for the password.`);
    }
    const target = await chooseTarget();
    if (!target) {
      return { path: null };
    }
    const { cancelled } = await runBackupTask(event, 'Backup', (signal) =>
      createBackup(target, password, signal),
    );
    return { path: cancelled ? null : target };
  });

  handle(ipcChannels.backupRestore, async (input, event) => {
    requireRole('administrator');
    const password = asString(input.password);
    const source = await chooseSource();
    if (!source) {
      return { restored: null };
    }
    let restored: RestoredBackup | null = null;
    await runBackupTask(event, 'Restoring a backup', async (signal) => {
      restored = await restoreBackup(source, password, signal);
      // The accounts now come from the backup.
      clearSession();
    });
    return { restored };
  });
}
