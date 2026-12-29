import { useEffect, useState } from 'react';
import type { RunningTask } from '../../shared/task-types';

/** The task that is running now, or null. */
export function useRunningTask(): RunningTask | null {
  const [task, setTask] = useState<RunningTask | null>(null);

  useEffect(() => {
    void window.netxscan.getRunningTask().then((result) => {
      if (result.ok) {
        setTask(result.task);
      }
    });
    return window.netxscan.onTaskStatus(setTask);
  }, []);

  return task;
}
