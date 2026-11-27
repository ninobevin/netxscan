import { BrowserWindow } from 'electron';

/** Push an event to every open renderer window. */
export function broadcast(channel: string, payload: unknown): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) {
      window.webContents.send(channel, payload);
    }
  }
}

/**
 * Collects items and sends them as one array at most every `intervalMs`,
 * so long jobs cause a few renderer updates instead of one per item.
 */
export function createBatcher<T>(
  intervalMs: number,
  send: (items: T[]) => void,
): { push: (item: T) => void; flush: () => void } {
  let pending: T[] = [];
  let timer: NodeJS.Timeout | null = null;
  const flush = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    const items = pending;
    pending = [];
    send(items);
  };
  return {
    push(item: T) {
      pending.push(item);
      if (!timer) {
        timer = setTimeout(flush, intervalMs);
      }
    },
    flush,
  };
}
