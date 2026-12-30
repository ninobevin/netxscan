import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { ScriptRequest, WrittenScript } from '../../shared/ai-types';

/** Asks the AI for a script. Closing the dialog cancels it. */
export function useAiScript() {
  const [hasKey, setHasKey] = useState(false);
  const [writing, setWriting] = useState(false);
  const pending = useRef(false);

  const cancel = () => {
    if (pending.current) {
      void window.netxscan.cancelRunningTask();
    }
  };

  useEffect(() => {
    void window.netxscan
      .getAiSettings()
      .then((result) => setHasKey(result.ok && result.settings.hasKey));
    return cancel;
  }, []);

  const write = async (request: ScriptRequest): Promise<WrittenScript | null> => {
    // Another task may be running, and cancel must never stop that one.
    const running = await window.netxscan.getRunningTask();
    if (running.ok && running.task) {
      toast.error(`${running.task.label} is running. Wait for it to finish or cancel it.`);
      return null;
    }
    pending.current = true;
    setWriting(true);
    const result = await window.netxscan.writeScriptWithAi(request);
    pending.current = false;
    setWriting(false);
    if (!result.ok) {
      toast.error(result.error);
      return null;
    }
    return result.script;
  };

  return { hasKey, writing, write, cancel };
}
