import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { Asset, AssetListResult } from '../../shared/asset-types';
import { ConfirmButton } from '../assessments/ConfirmButton';

type DeviceIdentityCardProps = {
  asset: Asset;
  isAdmin: boolean;
  onChange: (asset: Asset) => void;
};

/** The name of a device, and what the app recognises it by. */
export function DeviceIdentityCard({ asset, isAdmin, onChange }: DeviceIdentityCardProps) {
  const [name, setName] = useState(asset.name ?? '');

  const apply = (result: AssetListResult, message: string) => {
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    const saved = result.assets.find((item) => item.id === asset.id);
    if (saved) {
      onChange(saved);
      toast.success(message);
    }
  };

  const saveName = async () =>
    apply(await window.netxscan.updateAsset(asset.id, { name }), 'Name saved.');

  const remove = async (value: string) =>
    apply(await window.netxscan.removeAssetIdentifier(asset.id, value), 'Removed.');

  const identifiers = [
    ...(asset.hardwareId ? [{ value: asset.hardwareId, note: 'Hardware ID' }] : []),
    ...asset.macs.map(({ address, note }) => ({ value: address, note: note ?? 'MAC address' })),
  ];

  return (
    <Card>
      <CardHeader className="p-4">
        <CardTitle className="text-sm">Name and identity</CardTitle>
        <CardDescription>
          The app recognises this device by these, even when its IP address changes.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 p-4 pt-0">
        {isAdmin ? (
          <form
            className="flex items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void saveName();
            }}
          >
            <div className="w-full max-w-xs space-y-2">
              <Label htmlFor="device-name">Name</Label>
              <Input
                id="device-name"
                value={name}
                maxLength={63}
                placeholder={asset.hostname ?? 'Reception phone'}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <Button type="submit" disabled={name.trim() === (asset.name ?? '')}>
              Save
            </Button>
          </form>
        ) : null}
        {identifiers.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            None yet, so it is recognised by its IP address. A scan on its own network or Check
            accessibility can find them.
          </p>
        ) : (
          <ul className="divide-y text-sm">
            {identifiers.map(({ value, note }) => (
              <li key={value} className="flex items-center justify-between gap-2 py-2">
                <div>
                  <span className="font-mono">{value}</span>
                  <p className="text-xs text-muted-foreground">{note}</p>
                </div>
                {isAdmin ? (
                  <ConfirmButton
                    label="Remove"
                    title={`Remove ${value}?`}
                    description="Do this when it belongs to another device, or the part was replaced. The app stops recognising this device by it."
                    confirmLabel="Remove"
                    variant="outline"
                    size="sm"
                    onConfirm={() => void remove(value)}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
