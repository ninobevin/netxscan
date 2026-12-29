import { useEffect, useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

export type NotApplicableTarget = {
  id: number;
  code: string;
  title: string;
  dependsOn: string | null;
};

type NotApplicableDialogProps = {
  control: NotApplicableTarget | null;
  onClose: () => void;
  onConfirm: (controlId: number, reason: string) => void;
};

export function NotApplicableDialog({ control, onClose, onConfirm }: NotApplicableDialogProps) {
  const [reason, setReason] = useState('');

  useEffect(() => setReason(''), [control?.id]);

  return (
    <Dialog open={control !== null} onOpenChange={(open) => !open && onClose()}>
      {control ? (
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Mark {control.code} as Not applicable?</DialogTitle>
            <DialogDescription>{control.title}</DialogDescription>
          </DialogHeader>
          {control.dependsOn ? (
            <p className="text-sm">
              This control is about a service: <strong>{control.dependsOn}</strong>. Mark it only
              if your facility does not have it.
            </p>
          ) : (
            <p className="flex gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
              This control does not depend on an optional service, so it normally applies to every
              facility. An auditor may ask why it was left out.
            </p>
          )}
          <div className="space-y-2">
            <Label htmlFor="not-applicable-reason">Reason</Label>
            <Textarea
              id="not-applicable-reason"
              placeholder="For example: The clinic does not offer this service."
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Reports show this reason with your name and the date. Results already recorded for
              this control in an assessment in progress will be removed.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button disabled={!reason.trim()} onClick={() => onConfirm(control.id, reason)}>
              Mark Not applicable
            </Button>
          </DialogFooter>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
