import { useEffect, useState } from 'react';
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
import type { ScanDevice } from '../../shared/scan-types';
import { deviceLabel } from '../assessments/format';

type LinkDeviceDialogProps = {
  device: ScanDevice;
  onAdd: () => Promise<void>;
  onLink: (assetId: number) => Promise<void>;
  onClose: () => void;
};

/** Asks which inventory device a scanned one is. It starts with the app's guess, if any. */
export function LinkDeviceDialog({ device, onAdd, onLink, onClose }: LinkDeviceDialogProps) {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [assetId, setAssetId] = useState(device.suggestedAssetId);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void window.netxscan.listAssets().then((result) => {
      if (result.ok) {
        setAssets(result.assets);
      } else {
        toast.error(result.error);
      }
    });
  }, []);

  const finish = async (action: Promise<void>) => {
    setSaving(true);
    await action;
    onClose();
  };

  const details = [device.hostname, device.macAddress, device.macNote].filter(Boolean).join(', ');

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Which device is {device.ipv4}?</DialogTitle>
          <DialogDescription>
            {details ? `${details}. ` : ''}If it is already in the inventory, link it. Its location,
            assessments and findings stay together, and its MAC address is remembered.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="link-device">Inventory device</Label>
          <Select
            value={assetId === null || assets.length === 0 ? '' : String(assetId)}
            onValueChange={(value) => setAssetId(Number(value))}
          >
            <SelectTrigger id="link-device">
              <SelectValue placeholder="Choose a device" />
            </SelectTrigger>
            <SelectContent>
              {assets.map((asset) => (
                <SelectItem key={asset.id} value={String(asset.id)}>
                  {deviceLabel(asset)} ({asset.ipv4})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={saving} onClick={() => void finish(onAdd())}>
            Add as a new device
          </Button>
          <Button
            disabled={saving || assetId === null}
            onClick={() => assetId !== null && void finish(onLink(assetId))}
          >
            Same device
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
