// Pure inventory view: filter → sort → group → paginate. No React; unit-testable.
import type { Asset, Catalog } from '../../shared/asset-types';
import { cidrContains, compareIpv4, parseCidr, type Cidr } from '../../shared/ip';
import type { InventoryFilters } from '../store/app-store';

export type ViewGroup = { key: string; label: string; count: number; collapsed: boolean };

/** One line of the visible page: a group header or an asset id. */
export type ViewLine = { kind: 'group'; group: ViewGroup } | { kind: 'asset'; id: number };

export type InventoryView = {
  lines: ViewLine[];
  /** Every asset id that matches the filters (for "select all matching"). */
  matchingIds: number[];
  total: number;
  page: number;
  pageCount: number;
};

type SubnetRef = { key: string; label: string; branchName: string; cidr: Cidr };

function subnetRefs(catalog: Catalog | null): SubnetRef[] {
  if (!catalog) {
    return [];
  }
  const refs: SubnetRef[] = [];
  for (const branch of catalog.branches) {
    for (const subnet of branch.subnets) {
      const cidr = parseCidr(subnet.cidr);
      if (cidr) {
        refs.push({
          key: `subnet:${subnet.id}`,
          label: subnet.label ? `${subnet.label} · ${subnet.cidr}` : subnet.cidr,
          branchName: branch.name,
          cidr,
        });
      }
    }
  }
  return refs.sort((a, b) => b.cidr.prefix - a.cidr.prefix);
}

function matchesFilter(asset: Asset, filters: InventoryFilters, needle: string): boolean {
  const pick = (value: number | null, filter: number | 'all' | 'none') =>
    filter === 'all' || (filter === 'none' ? value === null : value === filter);
  if (!pick(asset.branchId, filters.branchId) || !pick(asset.locationId, filters.locationId)) {
    return false;
  }
  if (!pick(asset.categoryId, filters.categoryId)) {
    return false;
  }
  if (filters.status !== 'all' && asset.status !== filters.status) {
    return false;
  }
  if (filters.source !== 'all' && asset.source !== filters.source) {
    return false;
  }
  if (filters.macPending && asset.macAddress) {
    return false;
  }
  if (!needle) {
    return true;
  }
  return [asset.ipv4, asset.hostname, asset.macAddress, asset.vendor, asset.manufacturer, asset.model, asset.serialNumber]
    .some((value) => value?.toLowerCase().includes(needle));
}

export function buildInventoryView(
  assets: Asset[],
  filters: InventoryFilters,
  catalog: Catalog | null,
): InventoryView {
  const needle = filters.search.trim().toLowerCase();
  const refs = subnetRefs(catalog);
  const groupOf = (asset: Asset): { key: string; label: string; order: string } => {
    const ref = asset.ipv4 ? refs.find((item) => cidrContains(item.cidr, asset.ipv4!)) : undefined;
    const branch = asset.branchName ?? ref?.branchName ?? null;
    if (ref) {
      return { key: ref.key, label: `${branch ?? 'Unassigned'} — ${ref.label}`, order: `0${branch ?? '~'}|${ref.label}` };
    }
    if (branch) {
      return { key: `branch:${asset.branchId}`, label: `${branch} — other subnets`, order: `0${branch}|~` };
    }
    return { key: 'unassigned', label: 'Unassigned (no branch subnet)', order: '1' };
  };

  const groups = new Map<string, { label: string; order: string; items: Asset[] }>();
  for (const asset of assets) {
    if (!matchesFilter(asset, filters, needle)) {
      continue;
    }
    const group = groupOf(asset);
    const entry = groups.get(group.key) ?? { label: group.label, order: group.order, items: [] };
    entry.items.push(asset);
    groups.set(group.key, entry);
  }

  const ordered = [...groups.entries()].sort(([, a], [, b]) => a.order.localeCompare(b.order));
  const matchingIds: number[] = [];
  // Flatten in group order; collapsed groups keep their header but contribute no rows.
  const flat: ViewLine[] = [];
  for (const [key, entry] of ordered) {
    entry.items.sort((a, b) => compareIpv4(a.ipv4, b.ipv4) || a.id - b.id);
    entry.items.forEach((asset) => matchingIds.push(asset.id));
    const collapsed = filters.collapsed.has(key);
    flat.push({ kind: 'group', group: { key, label: entry.label, count: entry.items.length, collapsed } });
    if (!collapsed) {
      entry.items.forEach((asset) => flat.push({ kind: 'asset', id: asset.id }));
    }
  }

  // Paginate by asset rows; a page repeats the header of the group it starts in.
  const assetLines = flat.filter((line) => line.kind === 'asset').length;
  const pageCount = Math.max(1, Math.ceil(assetLines / filters.pageSize));
  const page = Math.min(Math.max(1, filters.page), pageCount);
  const first = (page - 1) * filters.pageSize;
  const last = first + filters.pageSize;
  const lines: ViewLine[] = [];
  let index = 0;
  let header: ViewLine | null = null;
  for (const line of flat) {
    if (line.kind === 'group') {
      header = line;
      if (line.group.collapsed && index >= first && index < last) {
        lines.push(line);
        header = null;
      }
      continue;
    }
    if (index >= first && index < last) {
      if (header) {
        lines.push(header);
        header = null;
      }
      lines.push(line);
    }
    index += 1;
  }
  if (assetLines === 0) {
    lines.push(...flat);
  }
  return { lines, matchingIds, total: matchingIds.length, page, pageCount };
}
