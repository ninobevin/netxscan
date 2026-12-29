import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { ScriptRunner } from '../../shared/adhics-types';
import { LEVEL_LABELS } from '../../shared/adhics-types';
import type { StartOverview } from '../../shared/assessment-types';
import { ALL_METHODS } from '../../shared/assessment-types';
import { CheckTypePicker } from './CheckTypePicker';

type StartFullDialogProps = {
  onClose: () => void;
  onStart: (methods: ScriptRunner[]) => void;
};

/** Shows what a full assessment will leave out, so nothing is skipped by surprise. */
export function StartFullDialog({ onClose, onStart }: StartFullDialogProps) {
  const [overview, setOverview] = useState<StartOverview | null>(null);
  const [methods, setMethods] = useState(ALL_METHODS);

  useEffect(() => {
    void (async () => {
      const result = await window.netxscan.getStartOverview();
      if (result.ok) {
        setOverview(result.overview);
      } else {
        toast.error(result.error);
      }
    })();
  }, []);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Start a full assessment?</DialogTitle>
          <DialogDescription>
            Each device gets the checks for its device type, and the current
            results of policies and evidence are included. You can leave and continue later.
          </DialogDescription>
        </DialogHeader>
        {overview ? (
          <div className="space-y-4 text-sm">
            <p>
              Control categories: <strong>{LEVEL_LABELS[overview.level]}</strong>
            </p>
            <CheckTypePicker selected={methods} onChange={setMethods} />
            {overview.devicesWithoutType.length > 0 ? (
              <section className="rounded-md border border-amber-300 bg-amber-50 p-3 text-amber-900">
                <h3 className="font-semibold">
                  Devices without a type ({overview.devicesWithoutType.length})
                </h3>
                <p>These get no checks. Set their type in Inventory first to include them.</p>
                <ul className="mt-2 max-h-32 list-disc overflow-y-auto pl-5">
                  {overview.devicesWithoutType.map((name) => (
                    <li key={name}>{name}</li>
                  ))}
                </ul>
              </section>
            ) : null}
            <section>
              <h3 className="font-semibold">Not applicable controls</h3>
              {overview.notApplicable.length === 0 ? (
                <p className="text-muted-foreground">
                  None. You can mark one during the assessment.
                </p>
              ) : (
                <ul className="mt-1 max-h-48 space-y-2 overflow-y-auto">
                  {overview.notApplicable.map((item) => (
                    <li key={item.code}>
                      {item.code} {item.title}
                      <span className="block text-xs text-muted-foreground">{item.reason}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!overview || methods.length === 0} onClick={() => onStart(methods)}>
            Start
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
