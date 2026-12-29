import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { AdhicsControl } from '../../shared/adhics-types';
import type { ControlDocument } from '../../shared/evidence-types';

type DocumentControlsDialogProps = {
  document: ControlDocument;
  isAdmin: boolean;
  onClose: () => void;
  onSaved: () => void;
};

/** Chooses every control that one document is evidence for. */
export function DocumentControlsDialog({
  document,
  isAdmin,
  onClose,
  onSaved,
}: DocumentControlsDialogProps) {
  const linkedIds = document.controls.map((control) => control.id);
  const [controls, setControls] = useState<AdhicsControl[]>([]);
  const [selected, setSelected] = useState(linkedIds);
  const [query, setQuery] = useState('');

  useEffect(() => {
    void window.netxscan.getAdhicsTree().then((result) => {
      if (result.ok) {
        setControls(
          result.domains.flatMap((domain) => domain.families.flatMap((family) => family.controls)),
        );
      } else {
        toast.error(result.error);
      }
    });
  }, []);

  const save = async () => {
    const result = await window.netxscan.setDocumentControls(document.id, selected);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(`Controls of ${document.title} saved.`);
    onSaved();
  };

  const search = query.trim().toLowerCase();
  const shown = controls.filter((control) =>
    `${control.code} ${control.title}`.toLowerCase().includes(search),
  );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Controls for {document.title}</DialogTitle>
          <DialogDescription>
            Choose every control this document is evidence for. Each control gets its own result.
            {isAdmin ? '' : ' Only an administrator can take a control away.'}
          </DialogDescription>
        </DialogHeader>
        <Input
          aria-label="Search controls"
          placeholder="Search controls"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="max-h-80 space-y-3 overflow-y-auto">
          {shown.map((control) => (
            <div key={control.id} className="flex items-start gap-2">
              <Checkbox
                id={`document-control-${control.id}`}
                checked={selected.includes(control.id)}
                disabled={!isAdmin && linkedIds.includes(control.id)}
                onCheckedChange={(checked) =>
                  setSelected(
                    checked === true
                      ? [...selected, control.id]
                      : selected.filter((id) => id !== control.id),
                  )
                }
              />
              <Label htmlFor={`document-control-${control.id}`} className="font-normal leading-5">
                {control.code} {control.title}
              </Label>
            </div>
          ))}
          {shown.length === 0 ? (
            <p className="text-sm text-muted-foreground">No control matches.</p>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={selected.length === 0} onClick={() => void save()}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
