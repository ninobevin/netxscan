import { useState } from 'react';
import { toast } from 'sonner';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { Asset } from '../../shared/asset-types';
import { deviceLabel } from '../assessments/format';

type MergeDevicesDialogProps = {
  devices: [Asset, Asset];
  onClose: () => void;
  onMerged: (assets: Asset[]) => void;
};

/** Joins two inventory entries of one device. */
export function MergeDevicesDialog({ devices, onClose, onMerged }: MergeDevicesDialogProps) {
  const [first, second] = devices;
  const [keepId, setKeepId] = useState(first.id);
  const [saving, setSaving] = useState(false);

  const merge = async () => {
    setSaving(true);
    const result = await window.netxscan.mergeAssets(
      keepId,
      keepId === first.id ? second.id : first.id,
    );
    setSaving(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success('Devices merged.');
    onMerged(result.assets);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Merge two entries of one device</DialogTitle>
          <DialogDescription>
            The entry you keep gets the MAC addresses, scans, assessments and findings of the other,
            and any details it does not have. The other entry is then deleted. This can’t be undone.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="merge-keep">Keep the name, device type and location of</Label>
          <Select value={String(keepId)} onValueChange={(value) => setKeepId(Number(value))}>
            <SelectTrigger id="merge-keep">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {devices.map((device) => (
                <SelectItem key={device.id} value={String(device.id)}>
                  {deviceLabel(device)} ({device.ipv4})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={saving} onClick={() => void merge()}>
            Merge
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
