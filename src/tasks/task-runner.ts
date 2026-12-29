import type { RunningTask } from '../shared/task-types';

export type TaskContext = {
  /** Pass this to everything the task starts, so that cancelling stops it. */
  signal: AbortSignal;
  /** Counts one more item, such as a device, as done. */
  advance: () => void;
};

type TaskOptions = Pick<RunningTask, 'kind' | 'label' | 'total'> & {
  onStatus: (status: RunningTask | null) => void;
};

let current: { status: RunningTask; controller: AbortController } | null = null;

export function getRunningTask(): RunningTask | null {
  return current?.status ?? null;
}

export function cancelRunningTask(): void {
  current?.controller.abort();
}

/**
 * Runs `work` as the app's only task, and throws if another task is running.
 * Cancelling is not an error, so the caller can keep what the task already found.
 */
export async function runTask(
  { kind, label, total, onStatus }: TaskOptions,
  work: (task: TaskContext) => Promise<void>,
): Promise<{ cancelled: boolean }> {
  if (current) {
    throw new Error(`${current.status.label} is running. Wait for it to finish or cancel it.`);
  }
  const controller = new AbortController();
  const { signal } = controller;
  const task = { status: { kind, label, total, done: 0 }, controller };
  current = task;
  onStatus(task.status);

  const advance = () => {
    if (!signal.aborted) {
      task.status = { ...task.status, done: task.status.done + 1 };
      onStatus(task.status);
    }
  };

  try {
    await work({ signal, advance });
    return { cancelled: signal.aborted };
  } catch (error) {
    if (signal.aborted) {
      return { cancelled: true };
    }
    throw error;
  } finally {
    // After an error, this stops any work that is still going.
    controller.abort();
    current = null;
    onStatus(null);
  }
}
