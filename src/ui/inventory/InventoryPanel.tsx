import { memo, useMemo, useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronRight, Loader2, Search, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import type { PublicSession } from '../../shared/auth-types';
import type { Category, Location } from '../../shared/asset-types';
import { CategoryIcon } from '../CategoryIcon';
import {
  catalogStore,
  clearSelection,
  drawerStore,
  filterStore,
  inventoryStore,
  jobStore,
  selectionStore,
  setFilters,
  setSelected,
  type InventoryFilters,
} from '../store/app-store';
import { useStore } from '../store/create-store';
import { ConfirmDialog, ProgressBar, SimpleSelect, formatWhen } from '../common/controls';
import { buildInventoryView } from './view';
import { AssetDrawer } from './AssetDrawer';
import { DeviceTypesDialog, RulesDialog } from './CatalogDialogs';

const NO_CATEGORIES: Category[] = [];
const NO_LOCATIONS: Location[] = [];
const COLUMNS = 11;

export function InventoryPanel({ session }: { session: PublicSession }) {
  const isAdmin = session.role === 'administrator';
  const loaded = useStore(inventoryStore, (state) => state.loaded);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Inventory</h1>
          <p className="text-sm text-muted-foreground">
            Saved assets. Offline assets stay here with their last-seen time.
          </p>
        </div>
        {isAdmin ? <CatalogButtons /> : null}
      </div>
      <Toolbar />
      <JobBanner />
      <SelectionBar isAdmin={isAdmin} />
      {loaded ? <AssetTable isAdmin={isAdmin} /> : <p className="text-sm text-muted-foreground">Loading…</p>}
      <AssetDrawer isAdmin={isAdmin} />
    </div>
  );
}

function CatalogButtons() {
  const [open, setOpen] = useState<'types' | 'rules' | null>(null);
  return (
    <div className="flex gap-2">
      <Button variant="secondary" size="sm" onClick={() => setOpen('types')}>
        Device types
      </Button>
      <Button variant="secondary" size="sm" onClick={() => setOpen('rules')}>
        Identification rules
      </Button>
      <DeviceTypesDialog open={open === 'types'} onOpenChange={(value) => setOpen(value ? 'types' : null)} />
      <RulesDialog open={open === 'rules'} onOpenChange={(value) => setOpen(value ? 'rules' : null)} />
    </div>
  );
}

// ---------- toolbar (filters live in filterStore) ----------

function idValue(value: number | 'all' | 'none'): string {
  return String(value);
}

function parseIdValue(value: string): number | 'all' | 'none' {
  return value === 'all' || value === 'none' ? value : Number(value);
}

function Toolbar() {
  const filters = useStore(filterStore, (state) => state);
  const catalog = useStore(catalogStore, (state) => state);
  const branches = catalog?.branches ?? [];
  const locations = (catalog?.locations ?? NO_LOCATIONS).filter(
    (location) => typeof filters.branchId !== 'number' || location.branchId === filters.branchId,
  );
  const categories = catalog?.categories ?? NO_CATEGORIES;

  return (
    <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-3">
      <div className="min-w-[14rem] flex-1 space-y-1">
        <label htmlFor="inv-search" className="text-xs text-muted-foreground">
          Search
        </label>
        <div className="relative">
          <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            id="inv-search"
            className="h-9 pl-8"
            placeholder="IP, hostname, MAC, vendor, model, serial"
            value={filters.search}
            onChange={(event) => setFilters({ search: event.target.value })}
          />
        </div>
      </div>
      <SimpleSelect
        id="inv-branch"
        label="Branch"
        value={idValue(filters.branchId)}
        onChange={(value) => setFilters({ branchId: parseIdValue(value), locationId: 'all' })}
        options={[
          { value: 'all', label: 'All branches' },
          { value: 'none', label: 'Unassigned' },
          ...branches.map((branch) => ({ value: String(branch.id), label: branch.name })),
        ]}
      />
      <SimpleSelect
        id="inv-location"
        label="Location"
        value={idValue(filters.locationId)}
        onChange={(value) => setFilters({ locationId: parseIdValue(value) })}
        options={[
          { value: 'all', label: 'All locations' },
          { value: 'none', label: 'No location' },
          ...locations.map((location) => ({
            value: String(location.id),
            label: typeof filters.branchId === 'number' ? location.name : `${location.branchName} · ${location.name}`,
          })),
        ]}
      />
      <SimpleSelect
        id="inv-device"
        label="Device"
        value={idValue(filters.categoryId)}
        onChange={(value) => setFilters({ categoryId: parseIdValue(value) })}
        options={[
          { value: 'all', label: 'All devices' },
          { value: 'none', label: 'No device type' },
          ...categories.map((category) => ({ value: String(category.id), label: category.name })),
        ]}
      />
      <SimpleSelect
        id="inv-status"
        label="Status"
        className="w-[130px]"
        value={filters.status}
        onChange={(value) => setFilters({ status: value as InventoryFilters['status'] })}
        options={[
          { value: 'all', label: 'Any status' },
          { value: 'online', label: 'Online' },
          { value: 'offline', label: 'Offline' },
        ]}
      />
      <SimpleSelect
        id="inv-source"
        label="Source"
        className="w-[130px]"
        value={filters.source}
        onChange={(value) => setFilters({ source: value as InventoryFilters['source'] })}
        options={[
          { value: 'all', label: 'AD + network' },
          { value: 'ad', label: 'AD only' },
          { value: 'network', label: 'Network only' },
        ]}
      />
      <label className="flex h-9 items-center gap-2 text-sm">
        <Checkbox checked={filters.macPending} onCheckedChange={(value) => setFilters({ macPending: Boolean(value) })} />
        MAC pending
      </label>
    </div>
  );
}

// ---------- running jobs ----------

function JobBanner() {
  const status = useStore(jobStore, (state) => (state.status?.running ? state.status : null));
  const winrm = useStore(jobStore, (state) => (state.winrm?.running ? state.winrm : null));
  const job = winrm ?? status;
  if (!job) {
    return null;
  }
  return (
    <div className="flex items-center gap-4 rounded-xl border bg-card px-4 py-3">
      <div className="flex-1">
        <ProgressBar
          done={job.done}
          total={job.total}
          label={`${job.job === 'winrm' ? 'Checking accessibility' : 'Refreshing status'}: ${job.done} / ${job.total}`}
        />
      </div>
      <Button variant="secondary" size="sm" onClick={() => void window.netxscan.cancelJob(job.job)}>
        Cancel
      </Button>
    </div>
  );
}

// ---------- selection bar (bulk actions) ----------

function SelectionBar({ isAdmin }: { isAdmin: boolean }) {
  const count = useStore(selectionStore, (state) => state.size);
  const catalog = useStore(catalogStore, (state) => state);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  if (count === 0) {
    return null;
  }
  const ids = () => [...selectionStore.get()];
  const run = async (action: Promise<{ ok: boolean; error?: string }>, success: string) => {
    setBusy(true);
    const result = await action;
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error ?? 'Request failed.');
      return false;
    }
    toast.success(success);
    return true;
  };

  return (
    <div className="sticky top-0 z-10 flex flex-wrap items-end gap-2 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3">
      <div className="mr-2 pb-2 text-sm font-medium">
        {count} selected
        <button type="button" className="ml-2 text-xs text-primary underline" onClick={clearSelection}>
          Clear
        </button>
      </div>
      <Button
        size="sm"
        variant="secondary"
        disabled={busy}
        onClick={() => void run(window.netxscan.refreshAssetStatus(ids()), 'Status refreshed.')}
      >
        Refresh status
      </Button>
      {isAdmin ? (
        <>
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => void run(window.netxscan.checkAccessibility(ids()), 'Accessibility check finished.')}
          >
            Check accessibility
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() =>
              void run(window.netxscan.bulkUpdateAssets({ ids: ids(), acceptSuggestion: true }), 'Suggestions accepted.')
            }
          >
            Accept suggestions
          </Button>
          <SimpleSelect
            id="bulk-device"
            label="Set device"
            className="h-8 w-[170px]"
            value=""
            placeholder="Choose…"
            onChange={(value) =>
              void run(
                window.netxscan.bulkUpdateAssets({ ids: ids(), categoryId: value === 'none' ? null : Number(value) }),
                'Device type set.',
              )
            }
            options={[
              { value: 'none', label: 'Clear device type' },
              ...(catalog?.categories ?? []).map((category) => ({ value: String(category.id), label: category.name })),
            ]}
          />
          <SimpleSelect
            id="bulk-location"
            label="Set location"
            className="h-8 w-[200px]"
            value=""
            placeholder="Choose…"
            onChange={(value) =>
              void run(
                window.netxscan.bulkUpdateAssets(
                  value.startsWith('b:')
                    ? { ids: ids(), branchId: Number(value.slice(2)), locationId: null }
                    : { ids: ids(), locationId: Number(value) },
                ),
                'Location set.',
              )
            }
            options={(catalog?.branches ?? []).flatMap((branch) => [
              { value: `b:${branch.id}`, label: `${branch.name} (branch only)` },
              ...(catalog?.locations ?? [])
                .filter((location) => location.branchId === branch.id)
                .map((location) => ({ value: String(location.id), label: `${branch.name} · ${location.name}` })),
            ])}
          />
          <Button size="sm" variant="destructive" disabled={busy} onClick={() => setConfirmDelete(true)}>
            Delete
          </Button>
          <ConfirmDialog
            open={confirmDelete}
            onOpenChange={setConfirmDelete}
            title={`Delete ${count} asset(s)?`}
            description="They are removed from Inventory and can't be restored. A later scan can add them again."
            confirmLabel="Delete"
            destructive
            busy={busy}
            onConfirm={() =>
              void run(window.netxscan.deleteAssets(ids()), `Deleted ${count} asset(s).`).then(() => setConfirmDelete(false))
            }
          />
        </>
      ) : null}
    </div>
  );
}

// ---------- table ----------

function AssetTable({ isAdmin }: { isAdmin: boolean }) {
  const list = useStore(inventoryStore, (state) => state.list);
  const filters = useStore(filterStore, (state) => state);
  const catalog = useStore(catalogStore, (state) => state);
  // The only derived-data hook: recomputed when assets, filters or catalog change.
  const view = useMemo(() => buildInventoryView(list, filters, catalog), [list, filters, catalog]);
  const pageIds = view.lines.flatMap((line) => (line.kind === 'asset' ? [line.id] : []));
  const allOnPage = useStore(selectionStore, (selection) => pageIds.length > 0 && pageIds.every((id) => selection.has(id)));

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <span>
          {view.total} matching asset(s)
          {view.total > 0 ? (
            <button type="button" className="ml-2 text-primary underline" onClick={() => setSelected(view.matchingIds, true)}>
              Select all {view.total}
            </button>
          ) : null}
        </span>
        <Pager page={view.page} pageCount={view.pageCount} pageSize={filters.pageSize} />
      </div>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <Checkbox
                  checked={allOnPage}
                  onCheckedChange={(value) => setSelected(pageIds, Boolean(value))}
                  aria-label="Select all on this page"
                />
              </TableHead>
              <TableHead className="w-24">Status</TableHead>
              <TableHead>IP</TableHead>
              <TableHead>Hostname</TableHead>
              <TableHead>MAC</TableHead>
              <TableHead>Brand / model</TableHead>
              <TableHead>Device</TableHead>
              <TableHead>Location</TableHead>
              <TableHead>OS</TableHead>
              <TableHead className="w-16">WinRM</TableHead>
              <TableHead className="w-14">Source</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {view.lines.length === 0 ? (
              <TableRow>
                <TableCell colSpan={COLUMNS} className="py-10 text-center text-muted-foreground">
                  No assets match. Scan Active Directory or the network to add some.
                </TableCell>
              </TableRow>
            ) : (
              view.lines.map((line) =>
                line.kind === 'group' ? (
                  <GroupRow key={`g:${line.group.key}`} groupKey={line.group.key} label={line.group.label} count={line.group.count} collapsed={line.group.collapsed} />
                ) : (
                  <AssetRow key={line.id} id={line.id} isAdmin={isAdmin} />
                ),
              )
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function Pager({ page, pageCount, pageSize }: { page: number; pageCount: number; pageSize: InventoryFilters['pageSize'] }) {
  return (
    <div className="flex items-center gap-2">
      <SimpleSelect
        id="inv-page-size"
        className="h-8 w-[110px]"
        value={String(pageSize)}
        onChange={(value) => setFilters({ pageSize: Number(value) as InventoryFilters['pageSize'] })}
        options={[25, 50, 100, 200].map((size) => ({ value: String(size), label: `${size} / page` }))}
      />
      <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => filterStore.set((f) => ({ ...f, page: page - 1 }))}>
        Previous
      </Button>
      <span>
        Page {page} / {pageCount}
      </span>
      <Button
        size="sm"
        variant="secondary"
        disabled={page >= pageCount}
        onClick={() => filterStore.set((f) => ({ ...f, page: page + 1 }))}
      >
        Next
      </Button>
    </div>
  );
}

const GroupRow = memo(function GroupRow({
  groupKey,
  label,
  count,
  collapsed,
}: {
  groupKey: string;
  label: string;
  count: number;
  collapsed: boolean;
}) {
  const toggle = () =>
    filterStore.set((filters) => {
      const next = new Set(filters.collapsed);
      if (next.has(groupKey)) {
        next.delete(groupKey);
      } else {
        next.add(groupKey);
      }
      return { ...filters, collapsed: next };
    });
  return (
    <TableRow className="bg-muted/50 hover:bg-muted/50">
      <TableCell colSpan={COLUMNS} className="py-1.5">
        <button type="button" className="flex items-center gap-1 text-xs font-semibold" onClick={toggle} aria-expanded={!collapsed}>
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          {label}
          <span className="font-normal text-muted-foreground">({count})</span>
        </button>
      </TableCell>
    </TableRow>
  );
});

/** One asset. Reads its own data, so a change to another asset does not re-render it. */
const AssetRow = memo(function AssetRow({ id, isAdmin }: { id: number; isAdmin: boolean }) {
  const asset = useStore(inventoryStore, (state) => state.byId.get(id));
  const checked = useStore(selectionStore, (selection) => selection.has(id));
  const busy = useStore(
    jobStore,
    (state) => Boolean(state.winrm?.running && state.winrm.activeIds.includes(id)),
  );
  const suggestion = useStore(catalogStore, (catalog) =>
    asset?.suggestedCategoryId ? catalog?.categories.find((c) => c.id === asset.suggestedCategoryId) : undefined,
  );
  if (!asset) {
    return null;
  }
  const brand = [asset.manufacturer, asset.model].filter(Boolean).join(' ') || asset.vendor;
  const showSuggestion = !asset.categoryId && suggestion;

  return (
    <TableRow className="cursor-pointer" onClick={() => drawerStore.set(id)} data-state={checked ? 'selected' : undefined}>
      <TableCell onClick={(event) => event.stopPropagation()}>
        <Checkbox checked={checked} onCheckedChange={(value) => setSelected([id], Boolean(value))} aria-label={`Select ${asset.ipv4 ?? id}`} />
      </TableCell>
      <TableCell>
        <span className="flex items-center gap-1.5 text-xs" title={`Last seen ${formatWhen(asset.lastSeenAt)}`}>
          <span className={cn('h-2 w-2 rounded-full', asset.status === 'online' ? 'bg-emerald-500' : 'bg-gray-400')} />
          {asset.status === 'online' ? 'Online' : formatWhen(asset.lastSeenAt)}
        </span>
      </TableCell>
      <TableCell className="font-mono text-xs">{asset.ipv4 ?? '—'}</TableCell>
      <TableCell className="max-w-[160px] truncate">{asset.hostname ?? '—'}</TableCell>
      <TableCell className="font-mono text-xs">
        {asset.macAddress ?? <Badge variant="outline">pending</Badge>}
      </TableCell>
      <TableCell className="max-w-[200px] truncate" title={brand ?? undefined}>
        {brand ?? '—'}
      </TableCell>
      <TableCell>
        {asset.categoryId ? (
          <span className="flex items-center gap-1.5">
            <CategoryIcon name={asset.categoryIcon} />
            {asset.categoryName}
          </span>
        ) : showSuggestion ? (
          <span
            className="inline-flex items-center gap-1 rounded-md border border-dashed px-1.5 py-0.5 text-xs text-muted-foreground"
            title={asset.suggestionReason ?? undefined}
          >
            <CategoryIcon name={suggestion.icon} className="h-3.5 w-3.5" />
            {suggestion.name}?
            {isAdmin ? (
              <button
                type="button"
                className="ml-1 text-primary underline"
                onClick={(event) => {
                  event.stopPropagation();
                  void window.netxscan.bulkUpdateAssets({ ids: [id], acceptSuggestion: true });
                }}
              >
                Accept
              </button>
            ) : null}
          </span>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </TableCell>
      <TableCell className="max-w-[200px] truncate text-sm">
        {asset.branchName ? (
          <>
            {asset.branchName}
            {asset.locationName ? <span className="text-muted-foreground"> · {asset.locationName}</span> : null}
          </>
        ) : (
          <span className="text-muted-foreground">Unassigned</span>
        )}
      </TableCell>
      <TableCell className="max-w-[180px] truncate text-xs" title={asset.osVersion ?? undefined}>
        {asset.osVersion ?? '—'}
      </TableCell>
      <TableCell>
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="Checking" />
        ) : asset.winrmOk ? (
          <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-label="WinRM OK" />
        ) : (
          <XCircle className="h-4 w-4 text-muted-foreground" aria-label="WinRM not available" />
        )}
      </TableCell>
      <TableCell>
        <Badge variant={asset.source === 'ad' ? 'default' : 'outline'} className="text-[10px]">
          {asset.source === 'ad' ? 'AD' : 'Net'}
        </Badge>
      </TableCell>
    </TableRow>
  );
});
