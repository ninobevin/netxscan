import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { Asset } from '../../shared/asset-types';
import { catalogStore, drawerStore, inventoryStore } from '../store/app-store';
import { useStore } from '../store/create-store';
import { SideDrawer, SimpleSelect, formatWhen } from '../common/controls';

export function AssetDrawer({ isAdmin }: { isAdmin: boolean }) {
  const id = useStore(drawerStore, (value) => value);
  const asset = useStore(inventoryStore, (state) => (id === null ? undefined : state.byId.get(id)));
  return (
    <SideDrawer
      open={id !== null && asset !== undefined}
      onOpenChange={(open) => !open && drawerStore.set(null)}
      title={asset ? (asset.hostname ?? asset.ipv4 ?? `Asset ${asset.id}`) : 'Asset'}
    >
      {/* key resets the MAC field when another asset opens */}
      {asset ? <AssetDetails key={asset.id} asset={asset} isAdmin={isAdmin} /> : null}
    </SideDrawer>
  );
}

async function save(action: Promise<{ ok: boolean; error?: string }>, success: string): Promise<boolean> {
  const result = await action;
  if (!result.ok) {
    toast.error(result.error ?? 'Request failed.');
    return false;
  }
  toast.success(success);
  return true;
}

function Field({ label, value, mono }: { label: string; value: string | null | undefined; mono?: boolean }) {
  return (
    <div className="grid grid-cols-[130px_1fr] gap-2 py-1 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={mono ? 'break-all font-mono text-xs' : 'break-words'}>{value || '—'}</dd>
    </div>
  );
}

function AssetDetails({ asset, isAdmin }: { asset: Asset; isAdmin: boolean }) {
  const catalog = useStore(catalogStore, (state) => state);
  const [mac, setMac] = useState(asset.macAddress ?? '');
  const categories = catalog?.categories ?? [];
  const branches = catalog?.branches ?? [];
  const locations = (catalog?.locations ?? []).filter((location) => location.branchId === asset.branchId);
  const suggestion = categories.find((category) => category.id === asset.suggestedCategoryId);
  const update = (patch: { categoryId?: number | null; branchId?: number | null; locationId?: number | null }, msg: string) =>
    void save(window.netxscan.bulkUpdateAssets({ ids: [asset.id], ...patch }), msg);

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h3 className="text-sm font-semibold">Assignment</h3>
        {suggestion && asset.categoryId !== suggestion.id ? (
          <div className="rounded-lg border border-dashed p-3 text-sm">
            Suggested type: <strong>{suggestion.name}</strong>
            <p className="text-xs text-muted-foreground">Because: {asset.suggestionReason ?? 'rule match'}</p>
            {isAdmin ? (
              <Button size="sm" className="mt-2" onClick={() => update({ categoryId: suggestion.id }, 'Device type set.')}>
                Accept suggestion
              </Button>
            ) : null}
          </div>
        ) : null}
        <SimpleSelect
          id="drawer-device"
          label="Device type"
          className="w-full"
          disabled={!isAdmin}
          value={asset.categoryId === null ? 'none' : String(asset.categoryId)}
          onChange={(value) => update({ categoryId: value === 'none' ? null : Number(value) }, 'Device type set.')}
          options={[
            { value: 'none', label: 'Not set' },
            ...categories.map((category) => ({ value: String(category.id), label: category.name })),
          ]}
        />
        <SimpleSelect
          id="drawer-branch"
          label="Branch"
          className="w-full"
          disabled={!isAdmin}
          value={asset.branchId === null ? 'none' : String(asset.branchId)}
          onChange={(value) => update({ branchId: value === 'none' ? null : Number(value) }, 'Branch set.')}
          options={[
            { value: 'none', label: 'Unassigned' },
            ...branches.map((branch) => ({ value: String(branch.id), label: branch.name })),
          ]}
        />
        <SimpleSelect
          id="drawer-location"
          label="Location"
          className="w-full"
          disabled={!isAdmin || asset.branchId === null}
          value={asset.locationId === null ? 'none' : String(asset.locationId)}
          onChange={(value) => update({ locationId: value === 'none' ? null : Number(value) }, 'Location set.')}
          options={[
            { value: 'none', label: asset.branchId === null ? 'Choose a branch first' : 'No location' },
            ...locations.map((location) => ({ value: String(location.id), label: location.name })),
          ]}
        />
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Identity</h3>
        <dl>
          <Field label="Source" value={asset.source === 'ad' ? 'Active Directory' : 'Network scan'} />
          {asset.source === 'ad' ? <Field label="AD name" value={asset.adName} /> : null}
          {asset.source === 'ad' ? <Field label="AD last logon" value={formatWhen(asset.adLastLogon)} /> : null}
          <Field label="IP address" value={asset.ipv4} mono />
          <Field label="Hostname" value={asset.hostname} />
          <Field
            label="MAC"
            value={
              asset.macAddress
                ? `${asset.macAddress}${asset.macSource ? ` (${asset.macSource})` : ''}${asset.macRandomized ? ' · randomised' : ''}`
                : 'pending'
            }
            mono
          />
          <Field label="NIC vendor" value={asset.vendor} />
        </dl>
        {isAdmin ? (
          <form
            className="flex items-end gap-2 pt-1"
            onSubmit={(event) => {
              event.preventDefault();
              void save(window.netxscan.setAssetMac(asset.id, mac), 'MAC saved.');
            }}
          >
            <div className="flex-1 space-y-1">
              <Label htmlFor="drawer-mac" className="text-xs text-muted-foreground">
                {asset.macAddress ? 'Correct MAC' : 'Enter MAC (from the device label)'}
              </Label>
              <Input
                id="drawer-mac"
                className="font-mono"
                placeholder="AA:BB:CC:DD:EE:FF"
                value={mac}
                onChange={(event) => setMac(event.target.value)}
              />
            </div>
            <Button type="submit" variant="secondary" disabled={!mac.trim() || mac === asset.macAddress}>
              Save MAC
            </Button>
          </form>
        ) : null}
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Hardware &amp; OS</h3>
        <dl>
          <Field label="Manufacturer" value={asset.manufacturer} />
          <Field label="Model" value={asset.model} />
          <Field label="Serial number" value={asset.serialNumber} mono />
          <Field label="Chassis" value={asset.chassis} />
          <Field label="OS" value={asset.osVersion} />
          <Field label="WinRM" value={asset.winrmOk ? 'Reachable' : 'Not reachable'} />
        </dl>
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Status</h3>
        <dl>
          <Field label="Status" value={asset.status === 'online' ? 'Online' : 'Offline'} />
          <Field label="Last seen" value={formatWhen(asset.lastSeenAt)} />
          <Field label="First seen" value={formatWhen(asset.firstSeenAt)} />
        </dl>
      </section>
    </div>
  );
}
