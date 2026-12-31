import { useEffect } from 'react';

const CHECK_MS = 10_000;
const MINUTE_MS = 60_000;
const ACTIVITY = ['mousemove', 'mousedown', 'wheel', 'keydown'] as const;

/** Signs out after the minutes without activity set in Settings. `active` turns it on. */
export function useIdleSignOut(active: boolean, onSignedOut: () => void): void {
  useEffect(() => {
    if (!active) {
      return;
    }
    let lastActivity = Date.now();

    const signOutIfIdle = async () => {
      const idle = Date.now() - lastActivity;
      if (idle < MINUTE_MS) {
        return;
      }
      const result = await window.netxscan.getSecuritySettings();
      if (result.ok && result.settings.idleMinutes > 0) {
        if (idle >= result.settings.idleMinutes * MINUTE_MS) {
          await window.netxscan.logout();
          onSignedOut();
        }
      }
    };

    // Checks before it counts the activity, so waking a sleeping computer does not skip sign-out.
    const onActivity = () => {
      void signOutIfIdle();
      lastActivity = Date.now();
    };

    ACTIVITY.forEach((name) => window.addEventListener(name, onActivity));
    const timer = window.setInterval(() => void signOutIfIdle(), CHECK_MS);
    return () => {
      ACTIVITY.forEach((name) => window.removeEventListener(name, onActivity));
      window.clearInterval(timer);
    };
  }, [active]);
}
