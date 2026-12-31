import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { AI_PROVIDERS } from '../../shared/ai-types';

type Failed = { ok: false; error: string };

/** Asks the AI one thing at a time. Closing the screen that uses it cancels the request. */
export function useAi() {
  const [provider, setProvider] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const pending = useRef(false);

  const cancel = () => {
    if (pending.current) {
      void window.netxscan.cancelRunningTask();
    }
  };

  useEffect(() => {
    void window.netxscan.getAiSettings().then((result) => {
      if (result.ok && result.settings.hasKey) {
        setProvider(AI_PROVIDERS[result.settings.provider].label);
      }
    });
    return cancel;
  }, []);

  /** Shows an error if there is one, and then returns null. */
  const ask = async <T extends { ok: true }>(
    request: () => Promise<T | Failed>,
  ): Promise<T | null> => {
    // Another task may be running, and cancel must never stop that one.
    const running = await window.netxscan.getRunningTask();
    if (running.ok && running.task) {
      toast.error(`${running.task.label} is running. Wait for it to finish or cancel it.`);
      return null;
    }
    pending.current = true;
    setAsking(true);
    const result = await request();
    pending.current = false;
    setAsking(false);
    if (!result.ok) {
      toast.error(result.error);
      return null;
    }
    return result;
  };

  return {
    /** The name of the provider, or null when no key is saved. */
    provider,
    asking,
    ask,
    cancel,
  };
}
