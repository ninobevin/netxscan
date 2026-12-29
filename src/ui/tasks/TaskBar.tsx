import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import type { RunningTask } from '../../shared/task-types';

/** Shows the running task on every screen, with a button to cancel it. */
export function TaskBar({ task }: { task: RunningTask }) {
  const [cancelling, setCancelling] = useState(false);

  const cancel = async () => {
    setCancelling(true);
    const result = await window.netxscan.cancelRunningTask();
    if (!result.ok) {
      setCancelling(false);
      toast.error(result.error);
    }
  };

  return (
    <section
      aria-label="Running task"
      className="mb-6 flex items-center gap-4 rounded-xl border bg-card px-4 py-3"
    >
      <Loader2 className="h-5 w-5 shrink-0 animate-spin text-primary" />
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex justify-between gap-4 text-sm">
          <span className="truncate font-medium">{task.label}</span>
          <span className="shrink-0 text-muted-foreground">
            {task.total === null ? 'Running…' : `${task.done} of ${task.total}`}
          </span>
        </div>
        {task.total ? <Progress value={(task.done / task.total) * 100} /> : null}
      </div>
      <Button variant="outline" size="sm" disabled={cancelling} onClick={() => void cancel()}>
        Cancel
      </Button>
    </section>
  );
}
