import { expect, it, vi } from 'vitest';
import { cancelRunningTask, getRunningTask, runTask, type TaskContext } from './task-runner';

const scan = { kind: 'scan', label: 'Quick scan', total: 2, onStatus: vi.fn() } as const;
const check = { ...scan, kind: 'accessibility', label: 'Accessibility check' } as const;

/** Work that goes on until the task is cancelled. */
function untilCancelled({ signal }: TaskContext): Promise<void> {
  return new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason));
  });
}

it('refuses a second task until the first one ends', async () => {
  const first = runTask(scan, untilCancelled);
  const work = vi.fn();
  await expect(runTask(check, work)).rejects.toThrow('Quick scan is running.');
  expect(work).not.toHaveBeenCalled();

  cancelRunningTask();
  expect(await first).toEqual({ cancelled: true });
  expect(await runTask(check, async () => undefined)).toEqual({ cancelled: false });
});

it('reports progress and then that nothing is running', async () => {
  const onStatus = vi.fn();
  await runTask({ ...scan, onStatus }, async ({ advance }) => {
    advance();
    expect(getRunningTask()).toEqual({ kind: 'scan', label: 'Quick scan', total: 2, done: 1 });
  });
  expect(onStatus.mock.calls.map(([status]) => status?.done ?? null)).toEqual([0, 1, null]);
  expect(getRunningTask()).toBeNull();
});

it('passes on an error, stops the remaining work and lets the next task run', async () => {
  let signal: AbortSignal | undefined;
  const failed = runTask(scan, async (task) => {
    signal = task.signal;
    throw new Error('nmap was not found on PATH.');
  });
  await expect(failed).rejects.toThrow('nmap was not found on PATH.');
  expect(signal?.aborted).toBe(true);
  expect(getRunningTask()).toBeNull();
});
