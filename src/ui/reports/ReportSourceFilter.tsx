import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { AssessmentSummary } from '../../shared/assessment-types';
import { deviceLabel, formatDate } from '../assessments/format';

const CURRENT = 'current';

/** `assessmentId` is null for the current state. */
export type ReportSource = { assessmentId: number | null; deviceId: number | null };

type ReportSourceFilterProps = {
  kind: 'overall' | 'device';
  /** Finished assessments, newest first. */
  assessments: AssessmentSummary[];
  value: ReportSource;
  onChange: (value: ReportSource) => void;
};

export function assessmentLabel(assessment: AssessmentSummary): string {
  const type = assessment.type === 'full' ? 'Full' : `Recheck of ${assessment.deviceLabel ?? ''}`;
  return `${assessment.seriesNumber}, ${formatDate(assessment.finishedAt ?? '')}, ${type}`;
}

/** Chooses the current state or a past assessment, and the device for a device report. */
export function ReportSourceFilter({
  kind,
  assessments,
  value,
  onChange,
}: ReportSourceFilterProps) {
  const { assessmentId, deviceId } = value;
  const [devices, setDevices] = useState<{ id: number; label: string }[]>([]);

  useEffect(() => {
    if (kind !== 'device') {
      return;
    }
    let current = true;
    void (async () => {
      const result = assessmentId
        ? await window.netxscan.getAssessment(assessmentId)
        : await window.netxscan.listAssets();
      if (!current) {
        return;
      }
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      const list = 'assessment' in result ? result.assessment.devices : result.assets;
      setDevices(list.map((device) => ({ id: device.id, label: deviceLabel(device) })));
      onChange({ assessmentId, deviceId: list[0]?.id ?? null });
    })();
    return () => {
      current = false;
    };
    // Load the devices again only when the source changes, not after a device is chosen.
  }, [kind, assessmentId]);

  const shown = assessments.filter((item) => kind === 'device' || item.type === 'full');

  return (
    <>
      <div className="space-y-2">
        <Label htmlFor="report-source">Results from</Label>
        <Select
          value={assessmentId ? String(assessmentId) : CURRENT}
          onValueChange={(id) =>
            onChange({ assessmentId: id === CURRENT ? null : Number(id), deviceId: null })
          }
        >
          <SelectTrigger id="report-source" className="w-[340px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={CURRENT}>Current state</SelectItem>
            {shown.map((item) => (
              <SelectItem key={item.id} value={String(item.id)}>
                {assessmentLabel(item)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {kind === 'device' ? (
        <div className="space-y-2">
          <Label htmlFor="report-device">Device</Label>
          <Select
            value={deviceId ? String(deviceId) : ''}
            onValueChange={(id) => onChange({ assessmentId, deviceId: Number(id) })}
          >
            <SelectTrigger id="report-device" className="w-[220px]">
              <SelectValue placeholder="No devices" />
            </SelectTrigger>
            <SelectContent>
              {devices.map((device) => (
                <SelectItem key={device.id} value={String(device.id)}>
                  {device.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}
    </>
  );
}
