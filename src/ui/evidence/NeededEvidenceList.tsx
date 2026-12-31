import { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import type { NeededEvidence } from '../../shared/evidence-types';
import { DOCUMENT_TYPE_LABELS } from '../../shared/evidence-types';
import { CancelAiButton } from '../ai/CancelAiButton';
import { useAi } from '../ai/use-ai';

type NeededEvidenceListProps = {
  controlId: number;
  isAdmin: boolean;
};

/** What to upload for a control. The AI writes the list once, and then everyone uses it. */
export function NeededEvidenceList({ controlId, isAdmin }: NeededEvidenceListProps) {
  const [needed, setNeeded] = useState<NeededEvidence | null>(null);
  const ai = useAi();

  useEffect(() => {
    void window.netxscan
      .getNeededEvidence(controlId)
      .then((result) => setNeeded(result.ok ? result.needed : null));
  }, [controlId]);

  const askAi = async () => {
    const result = await ai.ask(() => window.netxscan.askNeededEvidence(controlId));
    if (result?.needed) {
      setNeeded(result.needed);
    }
  };

  if (!needed && !ai.provider) {
    return null;
  }

  return (
    <>
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">What to upload</h3>
          {ai.asking ? <CancelAiButton label="Writing the list" onCancel={ai.cancel} /> : null}
          {ai.provider && !ai.asking && (!needed || isAdmin) ? (
            <Button size="sm" variant="outline" onClick={() => void askAi()}>
              <Sparkles aria-hidden />
              {needed ? 'Write a new list' : 'List with AI'}
            </Button>
          ) : null}
        </div>
        {needed ? (
          <>
            <ul className="space-y-2">
              {needed.items.map((item) => (
                <li key={item.title} className="rounded-md border p-3 text-sm">
                  <span className="flex flex-wrap items-center gap-2 font-medium">
                    {item.title}
                    <Badge variant="secondary">{DOCUMENT_TYPE_LABELS[item.type]}</Badge>
                  </span>
                  <p className="text-muted-foreground">{item.details}</p>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">
              Written by AI. Compare it with what ADHICS requires.
            </p>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            The AI can list the documents this control needs.
          </p>
        )}
      </section>
      <Separator />
    </>
  );
}
