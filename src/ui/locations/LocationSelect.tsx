import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { Asset } from '../../shared/asset-types';
import type { Branch, Location } from '../../shared/location-types';
import { deviceLabel } from '../assessments/format';

type LocationSelectProps = {
  asset: Asset;
  branches: Branch[];
  locations: Location[];
  onChange: (locationId: number | null) => void;
};

/** Sets the location of one device. The choices are grouped by branch. */
export function LocationSelect({ asset, branches, locations, onChange }: LocationSelectProps) {
  const groups = branches
    .map((branch) => ({
      branch,
      places: locations.filter((location) => location.branchId === branch.id),
    }))
    .filter((group) => group.places.length > 0);

  return (
    <Select
      value={asset.locationId === null ? 'none' : String(asset.locationId)}
      onValueChange={(value) => onChange(value === 'none' ? null : Number(value))}
    >
      <SelectTrigger
        className="h-8 w-[220px]"
        aria-label={`Location of ${deviceLabel(asset)}`}
        title={asset.locationName ?? undefined}
      >
        <SelectValue>{asset.locationName ?? 'No location'}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="none">No location</SelectItem>
        {groups.map(({ branch, places }) => (
          <SelectGroup key={branch.id}>
            <SelectLabel>{branch.name}</SelectLabel>
            {places.map((location) => (
              <SelectItem key={location.id} value={String(location.id)}>
                {location.name}
              </SelectItem>
            ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  );
}
