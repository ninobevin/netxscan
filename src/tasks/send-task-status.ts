import type { WebContents } from 'electron';
import { ipcChannels } from '../shared/ipc-channels';
import type { RunningTask } from '../shared/task-types';

/** Tells the window which task is running. The window may close before the task ends. */
export function sendTaskStatus(window: WebContents) {
  return (status: RunningTask | null): void => {
    if (!window.isDestroyed()) {
      window.send(ipcChannels.taskStatus, status);
    }
  };
}
