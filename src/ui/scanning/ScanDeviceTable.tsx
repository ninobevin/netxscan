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
  onOpenAsset: (id: number) => void;
};

/** The devices of a scan. Those that are not in the inventory can be selected and added. */
export function ScanDeviceTable({ devices, compared, onAdd, onOpenAsset }: ScanDeviceTableProps) {
  const [selected, setSelected] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const addable = devices.filter((device) => device.status === 'new').map((device) => device.ipv4);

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
      {addable.length > 0 ? (
        <div className="flex items-center gap-3 px-4 pb-4">
          <Button size="sm" disabled={adding || selected.length === 0} onClick={() => void add()}>
            Add to Inventory
          </Button>
          <span className="text-sm text-muted-foreground">
            {selected.length === 0
              ? 'Select the devices to add.'
              : `${selected.length} of ${addable.length} selected`}
          </span>
        </div>
      ) : null}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-10">
              {addable.length > 0 ? (
                <Checkbox
                  checked={selected.length === addable.length}
                  onCheckedChange={(value) => setSelected(value ? addable : [])}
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
            <TableRow key={device.ipv4}>
              <TableCell>
                {device.status === 'new' ? (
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
              <TableCell className="font-mono">{device.macAddress ?? '—'}</TableCell>
              <TableCell>
                <ScanStatusBadge status={device.status} />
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
