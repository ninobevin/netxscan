import { ipcMain } from 'electron';
import { requireAppSession } from '../auth/session';
import { errorMessage } from '../ipc/error-message';
import { ipcChannels } from '../shared/ipc-channels';
import { cancelRunningTask, getRunningTask } from './task-runner';

export function registerTaskIpc(): void {
  ipcMain.handle(ipcChannels.taskCurrent, () => {
    try {
      requireAppSession();
      return { ok: true, task: getRunningTask() };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });

  ipcMain.handle(ipcChannels.taskCancel, () => {
    try {
      requireAppSession();
      cancelRunningTask();
      return { ok: true };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });
}
