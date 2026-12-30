import { toast } from 'sonner';
import type { RunChecksResult } from '../../shared/run-types';

/** Uses a toast because the user may be on another screen when the run ends. */
export function showRunResult(result: RunChecksResult): void {
  if (!result.ok) {
    toast.error(result.error, { duration: 15000 });
    return;
  }
  if (result.cancelled) {
    toast.info('Run cancelled. The results so far were saved.');
    return;
  }
  const { pass, fail, error, skipped, refused } = result.counts;
  const summary = `Run finished: ${pass} passed, ${fail} failed, ${error} ended in error, ${skipped} skipped.`;
  if (refused.length > 0) {
    toast.warning(`${summary} These PCs did not accept the Windows login: ${refused.join(', ')}.`, {
      duration: 15000,
    });
  } else {
    toast.success(summary, { duration: 8000 });
  }
}
