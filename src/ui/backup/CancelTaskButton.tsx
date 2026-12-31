import { LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** Shows that a backup or restore is running, and cancels it. */
export function CancelTaskButton({ label }: { label: string }) {
  return (
    <Button variant="outline" onClick={() => void window.netxscan.cancelRunningTask()}>
      <LoaderCircle className="animate-spin" aria-hidden />
      {label}… Cancel
    </Button>
  );
}
