import { useState } from 'react';
import { MapPin, Network, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { PublicSession } from '../../shared/auth-types';
import type { Branch, Location } from '../../shared/asset-types';
import { catalogStore, takeCatalog } from '../store/app-store';
import { useStore } from '../store/create-store';
import { ConfirmDialog, SectionCard, SimpleSelect } from '../common/controls';
import { cn } from '@/lib/utils';

const EMPTY_LOCATIONS: Location[] = [];

/** Run a catalog mutation; toast the outcome. Returns true on success. */
async function mutate(action: Promise<Parameters<typeof takeCatalog>[0]>, success: string): Promise<boolean> {
  const error = takeCatalog(await action);
  if (error) {
    toast.error(error);
    return false;
  }
  toast.success(success);
  return true;
}

export function BranchesPanel({ session }: { session: PublicSession }) {
  const isAdmin = session.role === 'administrator';
  const branches = useStore(catalogStore, (catalog) => catalog?.branches);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [newName, setNewName] = useState('');

  if (!branches) {
    return <p className="text-sm text-muted-foreground">Loading…</p>;
  }
  const selected = branches.find((branch) => branch.id === selectedId) ?? branches[0] ?? null;

  const addBranch = async () => {
    if (await mutate(window.netxscan.saveBranch({ name: newName, notes: '' }), 'Branch added.')) {
      setNewName('');
      const created = catalogStore.get()?.branches.find((branch) => branch.name === newName.trim());
      setSelectedId(created?.id ?? null);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Branches &amp; Locations</h1>
        <p className="text-sm text-muted-foreground">
          Set these up first. Each branch lists its subnets/VLANs; scanned devices are assigned to a branch by
          their IP address.
        </p>
      </div>
      <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
        <div className="space-y-2 rounded-xl border bg-card p-3">
          {branches.length === 0 ? (
            <p className="px-2 py-4 text-sm text-muted-foreground">No branches yet.</p>
          ) : (
            branches.map((branch) => (
              <button
                key={branch.id}
                type="button"
                onClick={() => setSelectedId(branch.id)}
                className={cn(
                  'flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-muted',
                  selected?.id === branch.id && 'bg-muted font-medium',
                )}
              >
                <span className="truncate">{branch.name}</span>
                <span className="text-xs text-muted-foreground">{branch.subnets.length} subnet(s)</span>
              </button>
            ))
          )}
          {isAdmin ? (
            <form
              className="flex gap-2 border-t pt-3"
              onSubmit={(event) => {
                event.preventDefault();
                void addBranch();
              }}
            >
              <Input
                aria-label="New branch name"
                placeholder="New branch name"
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
              />
              <Button type="submit" size="icon" disabled={!newName.trim()} aria-label="Add branch">
                <Plus />
              </Button>
            </form>
          ) : null}
        </div>
        {selected ? (
          <BranchEditor key={selected.id} branch={selected} isAdmin={isAdmin} onDeleted={() => setSelectedId(null)} />
        ) : (
          <SectionCard title="Add your first branch">
            <p className="text-sm text-muted-foreground">
              A branch is an office site. After creating it, add its subnets (e.g. 10.10.10.0/24 for PCs,
              10.10.20.0/24 for cameras) and the locations inside it (Reception, X-ray room…).
            </p>
          </SectionCard>
        )}
      </div>
    </div>
  );
}

type SubnetDraft = { cidr: string; label: string; defaultLocationId: number | null };

function BranchEditor({ branch, isAdmin, onDeleted }: { branch: Branch; isAdmin: boolean; onDeleted: () => void }) {
  const locations = useStore(catalogStore, (catalog) => catalog?.locations ?? EMPTY_LOCATIONS);
  const branchLocations = locations.filter((location) => location.branchId === branch.id);
  const [name, setName] = useState(branch.name);
  const [notes, setNotes] = useState(branch.notes);
  const [subnets, setSubnets] = useState<SubnetDraft[]>(() =>
    branch.subnets.map((subnet) => ({
      cidr: subnet.cidr,
      label: subnet.label,
      defaultLocationId: subnet.defaultLocationId,
    })),
  );
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  const updateSubnet = (index: number, patch: Partial<SubnetDraft>) =>
    setSubnets((current) => current.map((item, i) => (i === index ? { ...item, ...patch } : item)));

  const saveDetails = async () => {
    setBusy(true);
    await mutate(window.netxscan.saveBranch({ id: branch.id, name, notes }), 'Branch saved.');
    setBusy(false);
  };
  const saveSubnets = async () => {
    setBusy(true);
    await mutate(
      window.netxscan.setBranchSubnets(
        branch.id,
        subnets.filter((item) => item.cidr.trim()).map((item) => ({ ...item, cidr: item.cidr.trim() })),
      ),
      'Subnets saved.',
    );
    setBusy(false);
  };
  const remove = async () => {
    setBusy(true);
    if (await mutate(window.netxscan.deleteBranch(branch.id), 'Branch deleted.')) {
      onDeleted();
    }
    setBusy(false);
    setConfirmDelete(false);
  };

  const locationOptions = [
    { value: 'none', label: 'No default' },
    ...branchLocations.map((location) => ({ value: String(location.id), label: location.name })),
  ];

  return (
    <div className="space-y-4">
      <SectionCard
        title={branch.name}
        actions={
          isAdmin ? (
            <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(true)}>
              <Trash2 /> Delete branch
            </Button>
          ) : null
        }
      >
        <div className="grid gap-3 sm:grid-cols-[1fr_2fr_auto] sm:items-end">
          <div className="space-y-1">
            <Label htmlFor="branch-name" className="text-xs text-muted-foreground">
              Name
            </Label>
            <Input id="branch-name" value={name} disabled={!isAdmin} onChange={(event) => setName(event.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="branch-notes" className="text-xs text-muted-foreground">
              Notes (address, contact)
            </Label>
            <Input id="branch-notes" value={notes} disabled={!isAdmin} onChange={(event) => setNotes(event.target.value)} />
          </div>
          {isAdmin ? (
            <Button
              variant="secondary"
              disabled={busy || (name === branch.name && notes === branch.notes)}
              onClick={() => void saveDetails()}
            >
              Save
            </Button>
          ) : null}
        </div>
      </SectionCard>

      <SectionCard
        title="Subnets / VLANs"
        description="Devices whose IP is in one of these subnets belong to this branch. A default location is applied to new devices from that subnet."
        actions={
          isAdmin ? (
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setSubnets((current) => [...current, { cidr: '', label: '', defaultLocationId: null }])}
              >
                <Plus /> Add subnet
              </Button>
              <Button size="sm" disabled={busy} onClick={() => void saveSubnets()}>
                Save subnets
              </Button>
            </>
          ) : null
        }
      >
        {subnets.length === 0 ? (
          <p className="text-sm text-muted-foreground">No subnets yet.</p>
        ) : (
          <div className="space-y-2">
            {subnets.map((subnet, index) => (
              <div key={index} className="grid items-end gap-2 sm:grid-cols-[180px_1fr_200px_auto]">
                <div className="space-y-1">
                  <Label htmlFor={`cidr-${index}`} className="text-xs text-muted-foreground">
                    Subnet (CIDR)
                  </Label>
                  <div className="relative">
                    <Network className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      id={`cidr-${index}`}
                      className="pl-8 font-mono"
                      placeholder="10.10.20.0/24"
                      value={subnet.cidr}
                      disabled={!isAdmin}
                      onChange={(event) => updateSubnet(index, { cidr: event.target.value })}
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`label-${index}`} className="text-xs text-muted-foreground">
                    Label
                  </Label>
                  <Input
                    id={`label-${index}`}
                    placeholder="VLAN 20 Cameras"
                    value={subnet.label}
                    disabled={!isAdmin}
                    onChange={(event) => updateSubnet(index, { label: event.target.value })}
                  />
                </div>
                <SimpleSelect
                  id={`default-location-${index}`}
                  label="Default location"
                  className="w-full"
                  value={subnet.defaultLocationId === null ? 'none' : String(subnet.defaultLocationId)}
                  options={locationOptions}
                  disabled={!isAdmin}
                  onChange={(value) => updateSubnet(index, { defaultLocationId: value === 'none' ? null : Number(value) })}
                />
                {isAdmin ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove subnet ${subnet.cidr || index + 1}`}
                    onClick={() => setSubnets((current) => current.filter((_, i) => i !== index))}
                  >
                    <Trash2 />
                  </Button>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      <LocationsCard branch={branch} locations={branchLocations} isAdmin={isAdmin} />

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete ${branch.name}?`}
        description="Its subnets and locations are deleted too. A branch that still has assets cannot be deleted."
        confirmLabel="Delete branch"
        destructive
        busy={busy}
        onConfirm={() => void remove()}
      />
    </div>
  );
}

function LocationsCard({ branch, locations, isAdmin }: { branch: Branch; locations: Location[]; isAdmin: boolean }) {
  const [name, setName] = useState('');
  const [editId, setEditId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Location | null>(null);

  const add = async () => {
    if (await mutate(window.netxscan.saveLocation({ branchId: branch.id, name }), 'Location added.')) {
      setName('');
    }
  };
  const rename = async () => {
    if (editId && (await mutate(window.netxscan.saveLocation({ id: editId, branchId: branch.id, name: editName }), 'Location renamed.'))) {
      setEditId(null);
    }
  };

  return (
    <SectionCard title="Locations" description={`Rooms or areas inside ${branch.name}.`}>
      <div className="space-y-2">
        {locations.length === 0 ? <p className="text-sm text-muted-foreground">No locations yet.</p> : null}
        {locations.map((location) =>
          editId === location.id ? (
            <form
              key={location.id}
              className="flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void rename();
              }}
            >
              <Input aria-label="Location name" value={editName} onChange={(event) => setEditName(event.target.value)} autoFocus />
              <Button type="submit" size="sm">
                Save
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setEditId(null)}>
                Cancel
              </Button>
            </form>
          ) : (
            <div key={location.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-muted/60">
              <MapPin className="h-4 w-4 text-muted-foreground" />
              <span className="flex-1 text-sm">{location.name}</span>
              {isAdmin ? (
                <>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Rename ${location.name}`}
                    onClick={() => {
                      setEditId(location.id);
                      setEditName(location.name);
                    }}
                  >
                    <Pencil />
                  </Button>
                  <Button variant="ghost" size="icon" aria-label={`Delete ${location.name}`} onClick={() => setDeleteTarget(location)}>
                    <Trash2 />
                  </Button>
                </>
              ) : null}
            </div>
          ),
        )}
        {isAdmin ? (
          <form
            className="flex gap-2 pt-2"
            onSubmit={(event) => {
              event.preventDefault();
              void add();
            }}
          >
            <Input aria-label="New location name" placeholder="New location, e.g. Reception" value={name} onChange={(event) => setName(event.target.value)} />
            <Button type="submit" disabled={!name.trim()}>
              <Plus /> Add
            </Button>
          </form>
        ) : null}
      </div>
      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={`Delete ${deleteTarget?.name ?? 'location'}?`}
        description="Assets in this location keep their branch but lose the location."
        confirmLabel="Delete location"
        destructive
        onConfirm={() => {
          const target = deleteTarget;
          setDeleteTarget(null);
          if (target) {
            void mutate(window.netxscan.deleteLocation(target.id), 'Location deleted.');
          }
        }}
      />
    </SectionCard>
  );
}
