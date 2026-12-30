import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type {
  AssessmentCheck,
  AssessmentDevice,
  ManualResult,
  NotCheckedReason,
} from '../../shared/assessment-types';
import { METHOD_LABELS } from '../../shared/adhics-types';
import { NOT_CHECKED_REASON_LABELS, SOURCE_LABELS } from '../../shared/assessment-types';
import { SaveReportButton } from '../reports/SaveReportButton';
import { deviceLabel } from './format';
import { ResultBadge } from './ResultBadge';

const NO_REASON = 'none';

type DeviceChecksProps = {
  device: AssessmentDevice;
  /** The finished assessment to save a device report from. Null while it is in progress. */
  assessmentId: number | null;
  limitedMethods: string | null;
  editable: boolean;
  onRecord: (resultId: number, result: ManualResult | null) => void;
  onMarkNotApplicable: (check: AssessmentCheck) => void;
  onReasonChange: (deviceId: number, reason: NotCheckedReason | null) => void;
};

export function DeviceChecks({
  device,
  assessmentId,
  limitedMethods,
  editable,
  onRecord,
  onMarkNotApplicable,
  onReasonChange,
}: DeviceChecksProps) {
  const details = [device.ipv4, device.categoryName, device.locationName].filter(Boolean);

  const resultButton = (check: AssessmentCheck, result: ManualResult, label: string) => {
    const selected = check.result === result;
    return (
      <Button
        size="sm"
        variant={selected ? 'default' : 'outline'}
        aria-pressed={selected}
        onClick={() => onRecord(check.id, selected ? null : result)}
      >
        {label}
      </Button>
    );
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center justify-between gap-2">
          {deviceLabel(device)}
          {assessmentId ? (
            <SaveReportButton
              query={{ kind: 'device', assessmentId, deviceId: device.id }}
              label="Save device PDF"
              size="sm"
            />
          ) : null}
        </CardTitle>
        <CardDescription>{details.join(' · ')}</CardDescription>
        {!editable && device.notCheckedReason ? (
          <p className="text-sm">
            Could not check everything: {NOT_CHECKED_REASON_LABELS[device.notCheckedReason]}
          </p>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-4">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Check</TableHead>
              <TableHead>Result</TableHead>
              {editable ? <TableHead className="text-right">Mark as</TableHead> : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {device.checks.length === 0 ? (
              <TableRow>
                <TableCell colSpan={3} className="py-8 text-center text-muted-foreground">
                  No checks apply to this device
                  {device.categoryName ? ' type.' : ', because its device type is not set.'}
                  {limitedMethods ? ` ${limitedMethods}.` : ''}
                </TableCell>
              </TableRow>
            ) : null}
            {device.checks.map((check) => (
              <TableRow key={check.id}>
                <TableCell>
                  <div className="font-medium">{check.checkName}</div>
                  <div className="text-xs text-muted-foreground">
                    {check.controlCode} {check.controlTitle}
                    {check.method ? ` · ${METHOD_LABELS[check.method]}` : ''}
                  </div>
                  {check.instructions ? (
                    <div className="whitespace-pre-line text-xs">{check.instructions}</div>
                  ) : null}
                </TableCell>
                <TableCell>
                  <ResultBadge result={check.result} />
                  {check.result ? (
                    <div className="mt-1 text-xs text-muted-foreground">
                      {SOURCE_LABELS[check.source]}
                    </div>
                  ) : null}
                  {check.summary ? <div className="mt-1 text-xs">{check.summary}</div> : null}
                </TableCell>
                {editable ? (
                  <TableCell>
                    <div className="flex justify-end gap-2">
                      {resultButton(check, 'pass', 'Pass')}
                      {resultButton(check, 'fail', 'Fail')}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => onMarkNotApplicable(check)}
                      >
                        Not applicable
                      </Button>
                    </div>
                  </TableCell>
                ) : null}
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {editable ? (
          <div className="flex flex-wrap items-center gap-3">
            <Label htmlFor="not-checked-reason">Could not check this device?</Label>
            <Select
              value={device.notCheckedReason ?? NO_REASON}
              onValueChange={(value) =>
                onReasonChange(device.id, value === NO_REASON ? null : (value as NotCheckedReason))
              }
            >
              <SelectTrigger id="not-checked-reason" className="w-[260px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_REASON}>No reason set</SelectItem>
                {Object.entries(NOT_CHECKED_REASON_LABELS).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
