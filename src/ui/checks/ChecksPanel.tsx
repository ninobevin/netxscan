import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { AdhicsScript, LeafControlOption, ScriptInput } from '../../shared/adhics-types';
import { METHOD_LABELS } from '../../shared/adhics-types';
import type { Category } from '../../shared/asset-types';
import type { PublicSession } from '../../shared/auth-types';
import { ConfirmButton } from '../assessments/ConfirmButton';
import { SeverityBadge } from '../SeverityBadge';
import { defaultWinrmBody } from '../script-templates';
import { CheckDialog } from './CheckDialog';

type ChecksPanelProps = {
  session: PublicSession;
  /** Shows only this control's checks at first. */
  focusControlCode: string | null;
};

export function ChecksPanel({ session, focusControlCode }: ChecksPanelProps) {
  const isAdmin = session.role === 'administrator';
  const [checks, setChecks] = useState<AdhicsScript[]>([]);
  const [controls, setControls] = useState<LeafControlOption[]>([]);
  const [deviceTypes, setDeviceTypes] = useState<Category[]>([]);
  const [query, setQuery] = useState(focusControlCode ?? '');
  const [draft, setDraft] = useState<ScriptInput | null>(null);

  const load = useCallback(async () => {
    const [scripts, leaf, types] = await Promise.all([
      window.netxscan.listAssessmentScripts(),
      window.netxscan.listLeafControls(),
      window.netxscan.listCategories(),
    ]);
    if (!scripts.ok || !leaf.ok || !types.ok) {
      toast.error('The checks could not be loaded.');
      return;
    }
    setChecks(scripts.scripts);
    setControls(leaf.controls);
    setDeviceTypes(types.categories);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const addCheck = () => {
    const search = query.trim().toUpperCase();
    const control = controls.find((item) => item.code === search);
    setDraft({
      controlId: control?.id ?? 0,
      name: '',
      description: '',
      runner: 'winrm',
      severity: 'medium',
      deviceTypeIds: [],
      enabled: true,
      timeoutSec: 30,
      body: defaultWinrmBody(control?.code ?? ''),
    });
  };

  const remove = async (check: AdhicsScript) => {
    const result = await window.netxscan.deleteAssessmentScript(check.id);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setChecks(result.scripts);
    toast.success(`${check.name} deleted.`);
  };

  /** Why a check is not used in new assessments, if it is not. */
  const notUsedReason = (check: AdhicsScript): string | null => {
    const control = controls.find((item) => item.id === check.controlId);
    if (!control) {
      return 'Control is non-technical';
    }
    if (control.notApplicable) {
      return 'Control is Not applicable';
    }
    return check.enabled ? null : 'Disabled';
  };

  const deviceTypeNames = (check: AdhicsScript) =>
    deviceTypes
      .filter((type) => check.deviceTypeIds.includes(type.id))
      .map((type) => type.name)
      .join(', ');

  const search = query.trim().toLowerCase();
  const shown = checks.filter((check) =>
    `${check.controlCode} ${check.name} ${deviceTypeNames(check)}`.toLowerCase().includes(search),
  );

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-4 space-y-0">
        <div className="space-y-1.5">
          <CardTitle className="text-lg">Checks</CardTitle>
          <CardDescription>
            What to verify on each device type for the technical ADHICS controls.
          </CardDescription>
        </div>
        {isAdmin ? <Button onClick={addCheck}>New check</Button> : null}
      </CardHeader>
      <CardContent className="space-y-4">
        <Input
          className="max-w-xs"
          aria-label="Search checks"
          placeholder="Control, name or device type"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Check</TableHead>
              <TableHead>How it is checked</TableHead>
              <TableHead>Severity</TableHead>
              <TableHead>Device types</TableHead>
              <TableHead>Status</TableHead>
              {isAdmin ? (
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              ) : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                  {search ? 'No check matches.' : 'No checks yet.'}
                </TableCell>
              </TableRow>
            ) : null}
            {shown.map((check) => {
              const notUsed = notUsedReason(check);
              return (
                <TableRow key={check.id}>
                  <TableCell>
                    <div className="font-medium">{check.name}</div>
                    <div className="text-xs text-muted-foreground">{check.controlCode}</div>
                  </TableCell>
                  <TableCell>
                    <div>{METHOD_LABELS[check.runner]}</div>
                    {check.aiApproval ? (
                      <div className="text-xs text-muted-foreground">
                        Written by AI, approved by {check.aiApproval.by}
                      </div>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    <SeverityBadge severity={check.severity} />
                  </TableCell>
                  <TableCell className="max-w-64">{deviceTypeNames(check) || 'None'}</TableCell>
                  <TableCell>
                    <Badge variant={notUsed ? 'secondary' : 'default'}>{notUsed ?? 'In use'}</Badge>
                  </TableCell>
                  {isAdmin ? (
                    <TableCell>
                      <div className="flex justify-end gap-2">
                        <Button size="sm" variant="outline" onClick={() => setDraft(check)}>
                          Edit
                        </Button>
                        <ConfirmButton
                          label="Delete"
                          size="sm"
                          variant="outline"
                          destructive
                          title={`Delete ${check.name}?`}
                          description="Its findings are deleted too. Finished assessments keep their results."
                          confirmLabel="Delete"
                          onConfirm={() => void remove(check)}
                        />
                      </div>
                    </TableCell>
                  ) : null}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </CardContent>
      {draft ? (
        <CheckDialog
          initial={draft}
          controls={controls}
          deviceTypes={deviceTypes}
          onClose={() => setDraft(null)}
          onSaved={(next) => {
            setChecks(next);
            setDraft(null);
          }}
        />
      ) : null}
    </Card>
  );
}
