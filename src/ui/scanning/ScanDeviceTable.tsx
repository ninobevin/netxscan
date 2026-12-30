import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { SCAN_CHANGE_LABELS, type ScanDevice } from '../../shared/scan-types';
import { ScanStatusBadge } from './ScanStatusBadge';

type ScanDeviceTableProps = {
  devices: ScanDevice[];
  /** Whether to show what changed since an earlier scan. */
  compared: boolean;
  onAdd: (ipv4s: string[]) => Promise<void>;
  /** Opens the choice of which inventory device it is. Null when the user may not link devices. */
  onLink: ((device: ScanDevice) => void) | null;
  onOpenAsset: (id: number) => void;
};

function isUnlinked({ status }: ScanDevice): boolean {
  return status === 'new' || status === 'maybe';
}

/** The devices of a scan. Those that are not in the inventory can be selected and added. */
export function ScanDeviceTable({
  devices,
  compared,
  onAdd,
  onLink,
  onOpenAsset,
}: ScanDeviceTableProps) {
  const [selected, setSelected] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const unlinked = devices.filter(isUnlinked);
  // Those that may already be in the inventory are only added when someone selects them.
  const newIps = devices.filter((device) => device.status === 'new').map((device) => device.ipv4);

  const toggle = (ipv4: string, on: boolean) =>
    setSelected((current) => (on ? [...current, ipv4] : current.filter((item) => item !== ipv4)));

  const add = async () => {
    setAdding(true);
    await onAdd(selected);
    setAdding(false);
    setSelected([]);
  };

  return (
    <>
      {unlinked.length > 0 ? (
        <div className="flex items-center gap-3 px-4 pb-4">
          <Button size="sm" disabled={adding || selected.length === 0} onClick={() => void add()}>
            Add to Inventory
          </Button>
          <span className="text-sm text-muted-foreground">
            {selected.length === 0
              ? 'Select the devices to add.'
              : `${selected.length} of ${unlinked.length} selected`}
          </span>
        </div>
      ) : null}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-10">
              {newIps.length > 0 ? (
                <Checkbox
                  checked={newIps.every((ipv4) => selected.includes(ipv4))}
                  onCheckedChange={(value) => setSelected(value ? newIps : [])}
                  aria-label="Select all devices that are not in the inventory"
                />
              ) : null}
            </TableHead>
            <TableHead>IP address</TableHead>
            <TableHead>Hostname</TableHead>
            <TableHead>MAC address</TableHead>
            <TableHead>Result</TableHead>
            {compared ? <TableHead>Change since earlier scan</TableHead> : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {devices.length === 0 ? (
            <TableRow>
              <TableCell
                className="py-8 text-center text-muted-foreground"
                colSpan={compared ? 6 : 5}
              >
                No devices to show.
              </TableCell>
            </TableRow>
          ) : null}
          {devices.map((device) => (
            // An address can be listed twice when another device now uses it.
            <TableRow key={`${device.ipv4}-${device.assetId}`}>
              <TableCell>
                {isUnlinked(device) ? (
                  <Checkbox
                    checked={selected.includes(device.ipv4)}
                    onCheckedChange={(value) => toggle(device.ipv4, Boolean(value))}
                    aria-label={`Select ${device.ipv4}`}
                  />
                ) : null}
              </TableCell>
              <TableCell className="font-mono">
                <DeviceAddress device={device} onOpenAsset={onOpenAsset} />
              </TableCell>
              <TableCell>{device.hostname ?? '—'}</TableCell>
              <TableCell>
                <span className="font-mono">{device.macAddress ?? '—'}</span>
                <div className="text-xs text-muted-foreground">{device.macNote}</div>
              </TableCell>
              <TableCell>
                <div className="flex items-center gap-2">
                  <ScanStatusBadge status={device.status} />
                  {onLink && isUnlinked(device) ? (
                    <Button size="sm" variant="outline" onClick={() => onLink(device)}>
                      {device.status === 'maybe' ? 'Confirm' : 'Link'}
                    </Button>
                  ) : null}
                </div>
              </TableCell>
              {compared ? (
                <TableCell>
                  {device.change ? (
                    SCAN_CHANGE_LABELS[device.change]
                  ) : (
                    <span className="text-muted-foreground">No change</span>
                  )}
                </TableCell>
              ) : null}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </>
  );
}

/** The IP address, which opens the device's page when it is in the inventory. */
function DeviceAddress({
  device,
  onOpenAsset,
}: Pick<ScanDeviceTableProps, 'onOpenAsset'> & { device: ScanDevice }) {
  const { assetId, ipv4 } = device;
  if (assetId === null) {
    return ipv4;
  }
  return (
    <Button variant="link" className="h-auto p-0" onClick={() => onOpenAsset(assetId)}>
      {ipv4}
    </Button>
  );
}
