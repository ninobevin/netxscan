import type { Asset } from '../../shared/asset-types';

export type LocationFilterValue = {
  branch: 'all' | 'none' | number;
  location: 'all' | number;
};

export const ALL_LOCATIONS: LocationFilterValue = { branch: 'all', location: 'all' };

export function matchesLocation(asset: Asset, filter: LocationFilterValue): boolean {
  if (filter.branch === 'none') {
    return asset.locationId === null;
  }
  return (
    (filter.branch === 'all' || asset.branchId === filter.branch) &&
    (filter.location === 'all' || asset.locationId === filter.location)
  );
}
