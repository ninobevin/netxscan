import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import type { AdhicsControl, AdhicsTreeResult } from '../../shared/adhics-types';
import { CATEGORY_LABELS, METHOD_LABELS } from '../../shared/adhics-types';
import type { Category } from '../../shared/asset-types';
import { formatDateTime } from '../assessments/format';
import { ControlStatusBadge } from '../ControlStatusBadge';
import { SeverityBadge } from '../SeverityBadge';
import { ControlEvidence } from '../evidence/ControlEvidence';
import { NotApplicableDialog } from './NotApplicableDialog';

type ControlDialogProps = {
  control: AdhicsControl;
  deviceTypes: Category[];
  isAdmin: boolean;
  onSave: (request: Promise<AdhicsTreeResult>, success: string) => void;
  onOpenChecks: (controlCode: string) => void;
  onEvidenceChange: () => void;
  onClose: () => void;
};

export function ControlDialog({
  control,
  deviceTypes,
  isAdmin,
  onSave,
  onOpenChecks,
  onEvidenceChange,
  onClose,
}: ControlDialogProps) {
  const [marking, setMarking] = useState(false);

  const saveSettings = (settings: { technical: boolean; needsEvidence: boolean }) =>
    onSave(
      window.netxscan.saveControlSettings({ id: control.id, ...settings }),
      `${control.code} updated.`,
    );

  const uncovered = deviceTypes.filter(
    (type) =>
      !control.scripts.some((check) => check.enabled && check.deviceTypeIds.includes(type.id)),
  );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {control.code} {control.title}
          </DialogTitle>
          <DialogDescription>
            {CATEGORY_LABELS[control.category]} control,{' '}
            {control.technical ? 'technical' : 'non-technical'}
            {control.dependsOn ? `. Depends on: ${control.dependsOn}` : ''}
          </DialogDescription>
          {control.outcome ? (
            <p className="flex flex-wrap items-center gap-2 text-sm">
              <ControlStatusBadge status={control.outcome.status} />
              {control.outcome.reason}
            </p>
          ) : null}
        </DialogHeader>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold">What ADHICS requires</h3>
          <p className="max-h-64 overflow-y-auto whitespace-pre-line rounded-md bg-muted/50 p-3 text-sm">
            {control.requirement || control.description || 'No text for this control.'}
          </p>
        </section>

        <Separator />
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-4">
            <div>
              <Label htmlFor="control-technical">Technical control</Label>
              <p className="text-xs text-muted-foreground">
                Technical controls are checked on devices. Others are proven with documents.
              </p>
            </div>
            <Switch
              id="control-technical"
              checked={control.technical}
              disabled={!isAdmin}
              onCheckedChange={(technical) =>
                saveSettings({ technical, needsEvidence: control.needsEvidence })
              }
            />
          </div>
          {control.technical ? (
            <div className="flex items-center justify-between gap-4">
              <div>
                <Label htmlFor="control-evidence">What proves it</Label>
                <p className="text-xs text-muted-foreground">
                  Some technical controls also need a policy or record.
                </p>
              </div>
              <Select
                value={control.needsEvidence ? 'evidence' : 'script'}
                disabled={!isAdmin}
                onValueChange={(value) =>
                  saveSettings({ technical: true, needsEvidence: value === 'evidence' })
                }
              >
                <SelectTrigger id="control-evidence" className="w-52">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="script">Script is enough</SelectItem>
                  <SelectItem value="evidence">Also needs evidence</SelectItem>
                </SelectContent>
              </Select>
            </div>
          ) : null}
        </section>

        <Separator />
        <ControlEvidence control={control} isAdmin={isAdmin} onChange={onEvidenceChange} />

        {control.technical || control.scripts.length > 0 ? (
          <>
            <Separator />
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-4">
                <h3 className="text-sm font-semibold">Checks</h3>
                <Button size="sm" variant="outline" onClick={() => onOpenChecks(control.code)}>
                  Open checks
                </Button>
              </div>
              {!control.technical ? (
                <p className="text-sm text-muted-foreground">
                  These checks are kept but not used, because the control is non-technical.
                </p>
              ) : null}
              {control.scripts.length === 0 ? (
                <p className="text-sm text-muted-foreground">No checks yet.</p>
              ) : (
                <ul className="space-y-2">
                  {control.scripts.map((check) => (
                    <li key={check.id} className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-medium">{check.name}</span>
                      <Badge variant="outline">{METHOD_LABELS[check.runner]}</Badge>
                      <SeverityBadge severity={check.severity} />
                      {check.enabled ? null : <Badge variant="secondary">Disabled</Badge>}
                    </li>
                  ))}
                </ul>
              )}
              {control.technical && uncovered.length > 0 ? (
                <p className="text-sm text-muted-foreground">
                  Device types with no check: {uncovered.map((type) => type.name).join(', ')}
                </p>
              ) : null}
            </section>
          </>
        ) : null}

        <Separator />
        <section className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold">
              {control.notApplicable ? 'Not applicable' : 'Applies to this facility'}
            </h3>
            {control.notApplicable ? (
              <p className="text-sm">
                {control.notApplicable.reason}
                <span className="block text-xs text-muted-foreground">
                  Marked by {control.notApplicable.markedBy},{' '}
                  {formatDateTime(control.notApplicable.markedAt)}
                </span>
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Mark it Not applicable if your facility does not have the service it is about.
              </p>
            )}
          </div>
          {isAdmin ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                control.notApplicable
                  ? onSave(
                      window.netxscan.setNotApplicable(control.id, null),
                      `${control.code} applies again.`,
                    )
                  : setMarking(true)
              }
            >
              {control.notApplicable ? 'Make it apply again' : 'Mark Not applicable'}
            </Button>
          ) : null}
        </section>

        <NotApplicableDialog
          control={marking ? control : null}
          onClose={() => setMarking(false)}
          onConfirm={(id, reason) => {
            setMarking(false);
            onSave(
              window.netxscan.setNotApplicable(id, reason),
              `${control.code} marked Not applicable.`,
            );
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
