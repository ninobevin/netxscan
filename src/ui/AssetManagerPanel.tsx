import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Loader2,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { deviceLabel } from './assessments/format';
import { CategoryIcon } from './CategoryIcon';
import { DomainSelect } from './inventory/DomainSelect';
import { DuplicateHint } from './inventory/DuplicateHint';
import { MergeDevicesDialog } from './inventory/MergeDevicesDialog';
import { ManageDevicesDialog } from './CatalogManageDialogs';
import { ALL_LOCATIONS, matchesLocation, type LocationFilterValue } from './locations/location-filter';
import { LocationFilter } from './locations/LocationFilter';
import { LocationSelect } from './locations/LocationSelect';
import { ManageLocationsDialog } from './locations/ManageLocationsDialog';
import { SetLocationDialog } from './locations/SetLocationDialog';
import { WindowsLoginFields } from './WindowsLoginFields';
import { showSaveSuccess } from './show-save-success';
import { showAccessibilityResult } from './tasks/show-accessibility-result';
import type { Asset, Category } from '../shared/asset-types';
import type { PublicSession } from '../shared/auth-types';
import type { Branch, Location } from '../shared/location-types';
import type { WindowsLogin } from '../shared/run-types';
import type { RunningTask } from '../shared/task-types';

const NO_LOGIN: WindowsLogin = { username: '', password: '' };

const PAGE_SIZES = [10, 25, 50, 100] as const;

function subnet24(ip: string): string {
  const parts = ip.split('.');
  return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
}

type AssetManagerPanelProps = {
  session: PublicSession;
  task: RunningTask | null;
  onOpenAsset: (id: number) => void;
};

export function AssetManagerPanel({ session, task, onOpenAsset }: AssetManagerPanelProps) {
  const isAdmin = session.role === 'administrator';
  const [assets, setAssets] = useState<Asset[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [deviceFilter, setDeviceFilter] = useState<string>('all');
  const [locationFilter, setLocationFilter] = useState<LocationFilterValue>(ALL_LOCATIONS);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<(typeof PAGE_SIZES)[number]>(25);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [checking, setChecking] = useState<Set<number>>(new Set());
  const [message, setMessage] = useState<string | null>(null);
  const [manageDevicesOpen, setManageDevicesOpen] = useState(false);
  const [manageLocationsOpen, setManageLocationsOpen] = useState(false);
  const [locationDialogOpen, setLocationDialogOpen] = useState(false);
  const [merging, setMerging] = useState<[Asset, Asset] | null>(null);
  const [credOpen, setCredOpen] = useState(false);
  const [login, setLogin] = useState<WindowsLogin>(NO_LOGIN);
  const [deleting, setDeleting] = useState(false);
  const busy = deleting || task?.kind === 'accessibility';

  const refresh = async () => {
    const [assetResult, categoryResult, locationResult] = await Promise.all([
      window.netxscan.listAssets(),
      window.netxscan.listCategories(),
      window.netxscan.listLocations(),
    ]);
    if (assetResult.ok) {
      setAssets(assetResult.assets);
    }
    if (categoryResult.ok) {
      setCategories(categoryResult.categories);
    }
    if (locationResult.ok) {
      setBranches(locationResult.branches);
      setLocations(locationResult.locations);
    }
  };

  useEffect(() => {
    void refresh();
    return window.netxscan.onWinrmProgress((event) => {
      setChecking((current) => {
        const next = new Set(current);
        if (event.status === 'checking') {
          next.add(event.assetId);
        } else {
          next.delete(event.assetId);
        }
        return next;
      });
      if (event.status !== 'checking') {
        setAssets((current) =>
          current.map((asset) => (asset.id === event.assetId ? event.asset : asset)),
        );
      }
    });
  }, []);

  const filtered = useMemo(() => {
    return assets.filter((asset) => {
      if (deviceFilter === 'none' && asset.categoryId !== null) {
        return false;
      }
      if (
        deviceFilter !== 'all' &&
        deviceFilter !== 'none' &&
        String(asset.categoryId) !== deviceFilter
      ) {
        return false;
      }
      return matchesLocation(asset, locationFilter);
    });
  }, [assets, deviceFilter, locationFilter]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const pageRows = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const groups = useMemo(() => {
    const map = new Map<string, Asset[]>();
    for (const asset of pageRows) {
      const key = subnet24(asset.ipv4);
      const list = map.get(key) ?? [];
      list.push(asset);
      map.set(key, list);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [pageRows]);

  const pageIds = pageRows.map((asset) => asset.id);
  const allPageSelected =
    pageIds.length > 0 && pageIds.every((id) => selected.has(id));
  const filteredIds = filtered.map((asset) => asset.id);

  const openMerge = (ids: number[]) => {
    const [first, second] = assets.filter((asset) => ids.includes(asset.id));
    if (first && second) {
      setMerging([first, second]);
    }
  };

  const toggleId = (id: number, on: boolean) => {
    setSelected((current) => {
      const next = new Set(current);
      if (on) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
  };

  const onDeviceChange = async (id: number, categoryId: string) => {
    const next = categoryId === '' ? null : Number(categoryId);
    const result = await window.netxscan.updateAsset(id, { categoryId: next });
    if (result.ok) {
      setAssets(result.assets);
      showSaveSuccess();
    }
  };

  const onDomainChange = async (id: number, inDomain: boolean | null) => {
    const result = await window.netxscan.updateAsset(id, { inDomain });
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setAssets(result.assets);
    showSaveSuccess();
  };

  const onLocationChange = async (id: number, locationId: number | null) => {
    const result = await window.netxscan.setAssetsLocation([id], locationId);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setAssets(result.assets);
    showSaveSuccess();
  };

  const updateLocations = (nextBranches: Branch[], nextLocations: Location[]) => {
    setBranches(nextBranches);
    setLocations(nextLocations);
  };

  const openCheck = async () => {
    if (selected.size === 0) {
      setMessage('Select at least one asset.');
      return;
    }
    const identity = await window.netxscan.getWindowsIdentity();
    setLogin({ ...NO_LOGIN, username: identity.ok ? identity.username : '' });
    setMessage(null);
    setCredOpen(true);
  };

  const onCheck = async () => {
    const { password } = login;
    const username = login.username.trim();
    if (!username || !password) {
      setMessage('Windows username and password are required.');
      return;
    }
    setCredOpen(false);
    setLogin(NO_LOGIN);
    const result = await window.netxscan.checkAccessibility([...selected], username, password);
    setChecking(new Set());
    if (result.ok) {
      setAssets(result.assets);
    }
    showAccessibilityResult(result);
  };

  const onDelete = async () => {
    if (selected.size === 0) {
      return;
    }
    setDeleting(true);
    const result = await window.netxscan.deleteAssets([...selected]);
    setDeleting(false);
    if (result.ok) {
      setAssets(result.assets);
      setSelected(new Set());
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-2">
          <Label>Device</Label>
          <Select
            value={deviceFilter}
            onValueChange={(value) => {
              setDeviceFilter(value);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-[200px]">
              <SelectValue placeholder="Device" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All</SelectItem>
              <SelectItem value="none">No device</SelectItem>
              {categories.map((category) => (
                <SelectItem key={category.id} value={String(category.id)}>
                  {category.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <LocationFilter
          branches={branches}
          locations={locations}
          value={locationFilter}
          onChange={(value) => {
            setLocationFilter(value);
            setPage(1);
          }}
          allowNone
        />
        <div className="space-y-2">
          <Label>Rows per page</Label>
          <Select
            value={String(pageSize)}
            onValueChange={(value) => {
              setPageSize(Number(value) as (typeof PAGE_SIZES)[number]);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-[120px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PAGE_SIZES.map((size) => (
                <SelectItem key={size} value={String(size)}>
                  {size}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button
          variant="secondary"
          onClick={() => setSelected(new Set(filteredIds))}
        >
          Select all matching filter
        </Button>
        {isAdmin ? (
          <>
            <Button
              disabled={busy || Boolean(task) || selected.size === 0}
              onClick={() => void openCheck()}
            >
              Check accessibility
            </Button>
            <Button
              variant="secondary"
              disabled={busy || selected.size === 0}
              onClick={() => setLocationDialogOpen(true)}
            >
              Set location
            </Button>
            <Button
              variant="secondary"
              disabled={busy || selected.size !== 2}
              title="Select two entries of the same device"
              onClick={() => openMerge([...selected])}
            >
              Merge
            </Button>
            <Button variant="secondary" onClick={() => setManageDevicesOpen(true)}>
              Device types
            </Button>
            <Button variant="secondary" onClick={() => setManageLocationsOpen(true)}>
              Branches and locations
            </Button>
            <Button
              variant="destructive"
              disabled={busy || selected.size === 0}
              onClick={() => void onDelete()}
            >
              Delete selected
            </Button>
          </>
        ) : null}
      </div>
      {message ? <p className="text-sm text-muted-foreground">{message}</p> : null}
      <p className="text-xs text-muted-foreground">
        {filtered.length} asset(s) · {selected.size} selected · grouped by /24 on this page
      </p>
      <div className="rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <Checkbox
                  checked={allPageSelected}
                  onCheckedChange={(value) => {
                    setSelected((current) => {
                      const next = new Set(current);
                      for (const id of pageIds) {
                        if (value) {
                          next.add(id);
                        } else {
                          next.delete(id);
                        }
                      }
                      return next;
                    });
                  }}
                  aria-label="Select all on this page"
                />
              </TableHead>
              <TableHead>Last IP</TableHead>
              <TableHead>Name</TableHead>
              <TableHead>MAC</TableHead>
              <TableHead>Device</TableHead>
              <TableHead>Location</TableHead>
              <TableHead>OS</TableHead>
              <TableHead>WinRM</TableHead>
              <TableHead>In domain</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {groups.length === 0 ? (
              <TableRow>
                <TableCell className="py-8 text-center text-muted-foreground" colSpan={9}>
                  No saved assets. Add hosts from Scanning.
                </TableCell>
              </TableRow>
            ) : (
              groups.flatMap(([subnet, rows]) => {
                const closed = collapsed.has(subnet);
                const header = (
                  <TableRow key={`${subnet}-h`} className="bg-muted/40 hover:bg-muted/40">
                    <TableCell colSpan={9}>
                      <button
                        type="button"
                        className="inline-flex items-center gap-2 text-sm font-medium"
                        onClick={() => {
                          setCollapsed((current) => {
                            const next = new Set(current);
                            if (next.has(subnet)) {
                              next.delete(subnet);
                            } else {
                              next.add(subnet);
                            }
                            return next;
                          });
                        }}
                      >
                        {closed ? (
                          <ChevronRight className="h-4 w-4" />
                        ) : (
                          <ChevronDown className="h-4 w-4" />
                        )}
                        {subnet}
                        <span className="text-xs font-normal text-muted-foreground">
                          {rows.length}
                        </span>
                      </button>
                    </TableCell>
                  </TableRow>
                );
                if (closed) {
                  return [header];
                }
                return [
                  header,
                  ...rows.map((asset) => (
                    <TableRow key={asset.id}>
                      <TableCell>
                        <Checkbox
                          checked={selected.has(asset.id)}
                          onCheckedChange={(value) => toggleId(asset.id, Boolean(value))}
                          aria-label={`Select ${asset.ipv4}`}
                        />
                      </TableCell>
                      <TableCell className="font-mono">
                        <Button
                          variant="link"
                          className="h-auto p-0"
                          onClick={() => onOpenAsset(asset.id)}
                        >
                          {asset.ipv4}
                        </Button>
                      </TableCell>
                      <TableCell>
                        {deviceLabel(asset)}
                        {asset.name && asset.hostname ? (
                          <p className="text-xs text-muted-foreground">{asset.hostname}</p>
                        ) : null}
                        <DuplicateHint
                          asset={asset}
                          assets={assets}
                          onMerge={isAdmin ? openMerge : null}
                        />
                      </TableCell>
                      <TableCell className="text-xs">
                        {asset.macs.length === 0 ? '—' : null}
                        {asset.macs.map(({ address, note }) => (
                          <div key={address}>
                            <span className="font-mono">{address}</span>
                            <p className="text-muted-foreground">{note}</p>
                          </div>
                        ))}
                      </TableCell>
                      <TableCell>
                        {isAdmin ? (
                          <span className="inline-flex items-center gap-2">
                            <CategoryIcon
                              name={asset.categoryIcon ?? 'CircleDashed'}
                            />
                            <Select
                              value={asset.categoryId === null ? 'none' : String(asset.categoryId)}
                              onValueChange={(value) => {
                                void onDeviceChange(
                                  asset.id,
                                  value === 'none' ? '' : value,
                                );
                              }}
                            >
                              <SelectTrigger className="h-8 w-[180px]">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="none">No device</SelectItem>
                                {categories.map((category) => (
                                  <SelectItem key={category.id} value={String(category.id)}>
                                    {category.name}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-2">
                            <CategoryIcon
                              name={asset.categoryIcon ?? 'CircleDashed'}
                            />
                            {asset.categoryName ?? 'No device'}
                          </span>
                        )}
                        {asset.categoryFromMac ? (
                          <p className="mt-1 text-xs text-muted-foreground">Guessed from MAC</p>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        {isAdmin ? (
                          <LocationSelect
                            asset={asset}
                            branches={branches}
                            locations={locations}
                            onChange={(locationId) => void onLocationChange(asset.id, locationId)}
                          />
                        ) : (
                          asset.locationName ?? 'No location'
                        )}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {asset.osVersion ?? '—'}
                      </TableCell>
                      <TableCell>
                        {checking.has(asset.id) ? (
                          <Loader2 className="h-4 w-4 animate-spin text-primary" />
                        ) : asset.winrmOk ? (
                          <CheckCircle2 className="h-4 w-4 text-primary" />
                        ) : (
                          <XCircle className="h-4 w-4 text-muted-foreground" />
                        )}
                      </TableCell>
                      <TableCell>
                        <DomainSelect
                          asset={asset}
                          canEdit={isAdmin}
                          onChange={(inDomain) => void onDomainChange(asset.id, inDomain)}
                        />
                      </TableCell>
                    </TableRow>
                  )),
                ];
              })
            )}
          </TableBody>
        </Table>
      </div>
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">
          Page {safePage} of {pageCount}
        </span>
        <div className="flex gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={safePage <= 1}
            onClick={() => setPage((value) => Math.max(1, value - 1))}
          >
            Previous
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={safePage >= pageCount}
            onClick={() => setPage((value) => value + 1)}
          >
            Next
          </Button>
        </div>
      </div>
      <Dialog
        open={credOpen}
        onOpenChange={(open) => {
          setCredOpen(open);
          if (!open) {
            setLogin(NO_LOGIN);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Windows credentials</DialogTitle>
            <DialogDescription>
              Used only for this Check accessibility run. The password stays in memory and is not
              saved.
            </DialogDescription>
          </DialogHeader>
          <WindowsLoginFields login={login} onChange={setLogin} />
          <DialogFooter>
            <Button
              variant="secondary"
              onClick={() => {
                setLogin(NO_LOGIN);
                setCredOpen(false);
              }}
            >
              Cancel
            </Button>
            <Button disabled={Boolean(task)} onClick={() => void onCheck()}>
              Continue
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ManageDevicesDialog
        open={manageDevicesOpen}
        onOpenChange={setManageDevicesOpen}
        categories={categories}
        onCategoriesChange={setCategories}
        onAssetsMayChange={() => {
          void refresh();
        }}
      />
      {manageLocationsOpen ? (
        <ManageLocationsDialog
          branches={branches}
          locations={locations}
          onLocationsChange={(nextBranches, nextLocations) => {
            updateLocations(nextBranches, nextLocations);
            setLocationFilter(ALL_LOCATIONS);
            void refresh();
          }}
          onClose={() => setManageLocationsOpen(false)}
        />
      ) : null}
      {merging ? (
        <MergeDevicesDialog
          devices={merging}
          onClose={() => setMerging(null)}
          onMerged={(nextAssets) => {
            setAssets(nextAssets);
            setSelected(new Set());
            setMerging(null);
          }}
        />
      ) : null}
      {locationDialogOpen ? (
        <SetLocationDialog
          devices={assets.filter((asset) => selected.has(asset.id))}
          branches={branches}
          locations={locations}
          onLocationsChange={updateLocations}
          onClose={() => setLocationDialogOpen(false)}
          onSaved={(nextAssets) => {
            setAssets(nextAssets);
            setSelected(new Set());
            setLocationDialogOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}
