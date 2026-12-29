import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { Branch, Location } from '../../shared/location-types';
import type { LocationFilterValue } from './location-filter';

type LocationFilterProps = {
  branches: Branch[];
  locations: Location[];
  value: LocationFilterValue;
  onChange: (value: LocationFilterValue) => void;
  /** Adds a choice for devices without a location. */
  allowNone?: boolean;
};

/** Filters by branch, then by a location inside that branch. */
export function LocationFilter({
  branches,
  locations,
  value,
  onChange,
  allowNone = false,
}: LocationFilterProps) {
  const onBranchChange = (next: string) =>
    onChange({
      branch: next === 'all' || next === 'none' ? next : Number(next),
      location: 'all',
    });

  return (
    <>
      <div className="space-y-2">
        <Label htmlFor="filter-branch">Branch</Label>
        <Select value={String(value.branch)} onValueChange={onBranchChange}>
          <SelectTrigger id="filter-branch" className="w-[180px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All</SelectItem>
            {allowNone ? <SelectItem value="none">No location</SelectItem> : null}
            {branches.map((branch) => (
              <SelectItem key={branch.id} value={String(branch.id)}>
                {branch.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="filter-location">Location</Label>
        <Select
          value={String(value.location)}
          onValueChange={(next) =>
            onChange({ ...value, location: next === 'all' ? 'all' : Number(next) })
          }
          disabled={typeof value.branch !== 'number'}
        >
          <SelectTrigger id="filter-location" className="w-[180px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All</SelectItem>
            {locations
              .filter((location) => location.branchId === value.branch)
              .map((location) => (
                <SelectItem key={location.id} value={String(location.id)}>
                  {location.name}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
      </div>
    </>
  );
}
