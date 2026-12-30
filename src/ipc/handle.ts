import { ipcMain, type IpcMainInvokeEvent } from 'electron';
import { errorMessage } from './error-message';
import { asBody } from './payload';

/** Registers a handler that returns `{ ok: true, ... }`, or `{ ok: false, error }` if it throws. */
export function handle(
  channel: string,
  action: (payload: Record<string, unknown>, event: IpcMainInvokeEvent) => object | Promise<object>,
): void {
  ipcMain.handle(channel, async (event, payload: unknown) => {
    try {
      return { ok: true, ...(await action(asBody(payload), event)) };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });
}
