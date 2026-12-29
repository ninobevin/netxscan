import { toast } from 'sonner';
import type { AccessibilityResult } from '../../shared/asset-types';

/** Uses a toast because the user may be on another screen when the check ends. */
export function showAccessibilityResult(result: AccessibilityResult): void {
  if (!result.ok) {
    toast.error(result.error);
  } else if (result.cancelled) {
    toast.info('Accessibility check cancelled. Devices already checked were saved.');
  } else if (result.unreadable > 0) {
    toast.warning(
      `Accessibility check finished, but ${result.unreadable} device(s) did not let the app read their details. Check the Windows username and password.`,
      { duration: 15000 },
    );
  } else {
    toast.success('Accessibility check finished.');
  }
}
