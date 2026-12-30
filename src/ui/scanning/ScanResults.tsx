import { useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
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
  SCAN_MODE_LABELS,
  SCAN_STATUS_LABELS,
  type EarlierScan,
  type ScanDetail,
  type ScanDevice,
} from '../../shared/scan-types';
import { formatDateTime } from '../assessments/format';
import { LinkDeviceDialog } from './LinkDeviceDialog';
import { ScanDeviceTable } from './ScanDeviceTable';

type ScanResultsProps = {
  isAdmin: boolean;
  scan: ScanDetail;
  onChange: (scan: ScanDetail) => void;
  onOpenAsset: (id: number) => void;
};

type Filter = 'all' | 'changed' | ScanDevice['status'];

const FILTER_LABELS: Record<Filter, string> = {
  all: 'All devices',
  changed: 'Changed',
  ...SCAN_STATUS_LABELS,
};

function matches(device: ScanDevice, filter: Filter): boolean {
  if (filter === 'changed') {
    return device.change !== null;
  }
  return filter === 'all' || device.status === filter;
}

function scanLabel({ mode, startedAt }: EarlierScan): string {
  return `${SCAN_MODE_LABELS[mode]}, ${formatDateTime(startedAt)}`;
}

/** What to know before trusting the list. Null when there is nothing to say. */
function noteFor({ cancelled, found, mode, comparedWith }: ScanDetail): string | null {
  if (cancelled) {
    return 'This scan was cancelled, so it can’t tell which devices did not answer.';
  }
  if (found === 0) {
    return 'No device answered. Check that this computer is connected to the network you scanned.';
  }
  if (comparedWith && comparedWith.mode !== mode) {
    return 'These are different types of scan. A Quick scan misses devices that ignore ping.';
  }
  return null;
}

/** A saved scan: who answered, what is new or missing, and what changed since an earlier scan. */
export function ScanResults({ isAdmin, scan, onChange, onOpenAsset }: ScanResultsProps) {
  const [filter, setFilter] = useState<Filter>('all');
  const [linking, setLinking] = useState<ScanDevice | null>(null);
  const { comparedWith, earlierScans } = scan;
  const note = noteFor(scan);

  const reload = async (compareWithId?: number) => {
    const response = await window.netxscan.getScan(scan.id, compareWithId);
    if (response.ok) {
      onChange(response.scan);
    } else {
      toast.error(response.error);
    }
  };

  const add = async (ipv4s: string[]) => {
    const response = await window.netxscan.addScanToAssets(scan.id, ipv4s);
    if (!response.ok) {
      toast.error(response.error);
      return;
    }
    toast.success(
      response.added === 1
        ? '1 device added to the inventory.'
        : `${response.added} devices added to the inventory.`,
    );
    await reload(comparedWith?.id);
  };

  const link = async (ipv4: string, assetId: number) => {
    const response = await window.netxscan.linkScanToAsset(scan.id, ipv4, assetId);
    if (!response.ok) {
      toast.error(response.error);
      return;
    }
    toast.success('Device linked. It will be recognised in the next scans.');
    await reload(comparedWith?.id);
  };

  return (
    <Card>
      <CardHeader className="p-4">
        <CardTitle className="flex items-center gap-2 text-sm">
          {SCAN_MODE_LABELS[scan.mode]} of {scan.target}
          {scan.cancelled ? <Badge variant="outline">Cancelled</Badge> : null}
        </CardTitle>
        <CardDescription>
          {formatDateTime(scan.startedAt)} by {scan.startedBy}. {scan.found} answered,{' '}
          {scan.notInInventory} not in the inventory
          {scan.cancelled ? '.' : `, ${scan.noAnswer} in the inventory did not answer.`}
        </CardDescription>
        {note ? <p className="text-sm">{note}</p> : null}
      </CardHeader>
      <CardContent className="flex flex-wrap gap-4 p-4 pt-0">
        <div className="space-y-2">
          <Label htmlFor="scan-filter">Show</Label>
          <Select value={filter} onValueChange={(value) => setFilter(value as Filter)}>
            <SelectTrigger id="scan-filter" className="w-[180px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(FILTER_LABELS) as Filter[]).map((value) => (
                <SelectItem key={value} value={value}>
                  {FILTER_LABELS[value]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {comparedWith ? (
          <div className="space-y-2">
            <Label htmlFor="scan-compare">Compare with</Label>
            <Select
              value={String(comparedWith.id)}
              onValueChange={(value) => void reload(Number(value))}
            >
              <SelectTrigger id="scan-compare" className="w-[320px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {earlierScans.map((earlier) => (
                  <SelectItem key={earlier.id} value={String(earlier.id)}>
                    {scanLabel(earlier)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
      </CardContent>
      <ScanDeviceTable
        // A new scan or filter starts with nothing selected.
        key={`${scan.id}-${filter}`}
        devices={scan.devices.filter((device) => matches(device, filter))}
        compared={comparedWith !== null}
        onAdd={add}
        onLink={isAdmin ? setLinking : null}
        onOpenAsset={onOpenAsset}
      />
      {linking ? (
        <LinkDeviceDialog
          device={linking}
          onAdd={() => add([linking.ipv4])}
          onLink={(assetId) => link(linking.ipv4, assetId)}
          onClose={() => setLinking(null)}
        />
      ) : null}
    </Card>
  );
}
