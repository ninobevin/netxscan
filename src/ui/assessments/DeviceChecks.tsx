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
import { NOT_CHECKED_REASON_LABELS } from '../../shared/assessment-types';
import { deviceLabel } from './format';
import { ResultBadge } from './ResultBadge';

const NO_REASON = 'none';

type DeviceChecksProps = {
  device: AssessmentDevice;
  editable: boolean;
  onRecord: (resultId: number, result: ManualResult | null) => void;
  onReasonChange: (deviceId: number, reason: NotCheckedReason | null) => void;
};

export function DeviceChecks({ device, editable, onRecord, onReasonChange }: DeviceChecksProps) {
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
        <CardTitle>{deviceLabel(device)}</CardTitle>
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
            {device.checks.map((check) => (
              <TableRow key={check.id}>
                <TableCell>
                  <div className="font-medium">{check.checkName}</div>
                  <div className="text-xs text-muted-foreground">
                    {check.controlCode} {check.controlTitle}
                  </div>
                  {check.summary ? <div className="text-xs">{check.summary}</div> : null}
                </TableCell>
                <TableCell>
                  <ResultBadge result={check.result} />
                </TableCell>
                {editable ? (
                  <TableCell>
                    <div className="flex justify-end gap-2">
                      {resultButton(check, 'pass', 'Pass')}
                      {resultButton(check, 'fail', 'Fail')}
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
              <SelectTrigger id="not-checked-reason" className="w-[200px]">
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
