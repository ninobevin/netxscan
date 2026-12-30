import { useEffect, useState } from 'react';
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
import { toast } from 'sonner';
import type { ScriptRunner } from '../../shared/adhics-types';
import type { Asset } from '../../shared/asset-types';
import type { RecheckScope } from '../../shared/assessment-types';
import { ALL_METHODS } from '../../shared/assessment-types';
import { CheckTypePicker } from './CheckTypePicker';
import { deviceLabel } from './format';

type RecheckDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onStart: (assetId: number, scope: RecheckScope, methods: ScriptRunner[]) => void;
};

export function RecheckDialog({ open, onOpenChange, onStart }: RecheckDialogProps) {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [assetId, setAssetId] = useState('');
  const [scope, setScope] = useState<RecheckScope>('failed');
  const [methods, setMethods] = useState(ALL_METHODS);

  useEffect(() => {
    if (!open) {
      return;
    }
    void window.netxscan.listAssets().then((result) => {
      if (result.ok) {
        setAssets(result.assets);
      } else {
        toast.error(result.error);
      }
    });
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Recheck one device</DialogTitle>
          <DialogDescription>
            Use this after fixing a problem. Earlier results are kept as history.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="recheck-device">Device</Label>
          <Select value={assetId} onValueChange={setAssetId}>
            <SelectTrigger id="recheck-device">
              <SelectValue placeholder="Select a device" />
            </SelectTrigger>
            <SelectContent>
              {assets.map((asset) => (
                <SelectItem key={asset.id} value={String(asset.id)}>
                  {deviceLabel(asset) === asset.ipv4 ? asset.ipv4 : `${deviceLabel(asset)} (${asset.ipv4})`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="recheck-scope">Checks</Label>
          <Select value={scope} onValueChange={(value) => setScope(value as RecheckScope)}>
            <SelectTrigger id="recheck-scope">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="failed">Only the failed checks</SelectItem>
              <SelectItem value="all">All checks</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <CheckTypePicker selected={methods} onChange={setMethods} />
        <Button
          disabled={!assetId || methods.length === 0}
          onClick={() => onStart(Number(assetId), scope, methods)}
        >
          Start recheck
        </Button>
      </DialogContent>
    </Dialog>
  );
}
