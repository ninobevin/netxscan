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
import type { Asset } from '../../shared/asset-types';
import type { Branch, Location } from '../../shared/location-types';
import { deviceLabel } from '../assessments/format';
import { SelectOrAdd } from './SelectOrAdd';

const NAMES_SHOWN = 5;

function countDevices(count: number): string {
  return count === 1 ? '1 device' : `${count} devices`;
}

function nameDevices(devices: Asset[]): string {
  const names = devices.slice(0, NAMES_SHOWN).map(deviceLabel).join(', ');
  const hidden = devices.length - NAMES_SHOWN;
  return hidden > 0 ? `${names} and ${hidden} more` : names;
}

type SetLocationDialogProps = {
  devices: Asset[];
  branches: Branch[];
  locations: Location[];
  onLocationsChange: (branches: Branch[], locations: Location[]) => void;
  onClose: () => void;
  onSaved: (assets: Asset[]) => void;
};

/** Puts all the selected devices in one location. */
export function SetLocationDialog({
  devices,
  branches,
  locations,
  onLocationsChange,
  onClose,
  onSaved,
}: SetLocationDialogProps) {
  const [branchId, setBranchId] = useState<number | null>(
    branches.length === 1 ? branches[0].id : null,
  );
  const [locationId, setLocationId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  const chooseBranch = (id: number) => {
    setBranchId(id);
    setLocationId(null);
  };

  const addBranch = async (name: string) => {
    const result = await window.netxscan.saveBranch({ name });
    if (!result.ok) {
      toast.error(result.error);
      return false;
    }
    onLocationsChange(result.branches, result.locations);
    const added = result.branches.find((branch) => branch.name === name.trim());
    if (added) {
      chooseBranch(added.id);
    }
    return true;
  };

  const addLocation = async (name: string) => {
    if (branchId === null) {
      return false;
    }
    const result = await window.netxscan.saveLocation({ branchId, name });
    if (!result.ok) {
      toast.error(result.error);
      return false;
    }
    onLocationsChange(result.branches, result.locations);
    const added = result.locations.find(
      (location) => location.branchId === branchId && location.name === name.trim(),
    );
    setLocationId(added?.id ?? null);
    return true;
  };

  const save = async (nextLocationId: number | null) => {
    setSaving(true);
    const result = await window.netxscan.setAssetsLocation(
      devices.map((device) => device.id),
      nextLocationId,
    );
    setSaving(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    const action = nextLocationId === null ? 'cleared' : 'set';
    toast.success(`Location ${action} for ${countDevices(devices.length)}.`);
    onSaved(result.assets);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="focus:outline-none">
        <DialogHeader>
          <DialogTitle>Set location for {countDevices(devices.length)}</DialogTitle>
          <DialogDescription>{nameDevices(devices)}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <SelectOrAdd
            id="set-branch"
            label="Branch"
            placeholder={branches.length === 0 ? 'No branches yet' : 'Choose a branch'}
            options={branches}
            value={branchId}
            onChange={chooseBranch}
            onAdd={addBranch}
          />
          <SelectOrAdd
            key={branchId}
            id="set-location"
            label="Location"
            placeholder={branchId === null ? 'Choose a branch first' : 'Choose a location'}
            options={locations.filter((location) => location.branchId === branchId)}
            value={locationId}
            onChange={setLocationId}
            onAdd={addLocation}
            disabled={branchId === null}
          />
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            className="sm:mr-auto"
            disabled={saving}
            onClick={() => void save(null)}
          >
            Clear location
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={saving || locationId === null} onClick={() => void save(locationId)}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
