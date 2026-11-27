import type { PublicSession } from '../../shared/auth-types';
import type { CompanyBranding } from '../../shared/company-types';
import type {
  Asset,
  AssetStatus,
  Catalog,
  CatalogResult,
  JobProgress,
  ScanHost,
} from '../../shared/asset-types';
import { compareIpv4 } from '../../shared/ip';
import { createStore } from './create-store';

// All renderer data lives here, outside React. Main pushes changes; components subscribe to slices.

// ---------- session ----------

export type SessionState = { ready: boolean; session: PublicSession | null; branding: CompanyBranding };

export const sessionStore = createStore<SessionState>({
  ready: false,
  session: null,
  branding: { name: '', logoDataUrl: null },
});

export async function refreshBranding(): Promise<void> {
  const result = await window.netxscan.getCompanyBranding();
  if (result.ok) {
    sessionStore.set((state) => ({ ...state, branding: result.branding }));
  }
}

function applySession(session: PublicSession | null): void {
  const previous = sessionStore.get().session;
  sessionStore.set((state) => ({ ...state, ready: true, session }));
  const usable = session && !session.setupRequired;
  const wasUsable = previous && !previous.setupRequired;
  if (usable && (!wasUsable || previous?.username !== session.username)) {
    void loadData();
  }
  if (!session) {
    resetData();
  }
}

/** Re-read the session from main (after login/profile changes; pushes also arrive automatically). */
export async function refreshSession(): Promise<void> {
  applySession(await window.netxscan.getSession());
}

// ---------- catalog (branches, locations, device types, rules) ----------

export const catalogStore = createStore<Catalog | null>(null);

/** Apply a catalog mutation reply. Returns the error message, or null on success. */
export function takeCatalog(result: CatalogResult): string | null {
  if (!result.ok) {
    return result.error;
  }
  catalogStore.set(result.catalog);
  return null;
}

// ---------- inventory ----------

export type InventoryState = { loaded: boolean; byId: Map<number, Asset>; list: Asset[] };

export const inventoryStore = createStore<InventoryState>({ loaded: false, byId: new Map(), list: [] });

function sameAsset(a: Asset, b: Asset): boolean {
  for (const key of Object.keys(a) as Array<keyof Asset>) {
    if (a[key] !== b[key]) {
      return false;
    }
  }
  return true;
}

/**
 * Merge changed assets. Unchanged assets keep their object identity, so memoised rows for them
 * do not re-render.
 */
function applyAssets(upserted: Asset[], removedIds: number[], replaceAll = false): void {
  const state = inventoryStore.get();
  const byId = new Map(state.byId);
  let changed = !state.loaded;
  if (replaceAll) {
    const keep = new Set(upserted.map((asset) => asset.id));
    for (const id of byId.keys()) {
      if (!keep.has(id)) {
        byId.delete(id);
        changed = true;
      }
    }
  }
  for (const asset of upserted) {
    const old = byId.get(asset.id);
    if (old && sameAsset(old, asset)) {
      continue;
    }
    byId.set(asset.id, asset);
    changed = true;
  }
  for (const id of removedIds) {
    changed = byId.delete(id) || changed;
  }
  if (!changed) {
    return;
  }
  inventoryStore.set({ loaded: true, byId, list: [...byId.values()] });
  if (removedIds.length > 0) {
    selectionStore.set((current) => {
      if (!removedIds.some((id) => current.has(id))) {
        return current;
      }
      const next = new Set(current);
      removedIds.forEach((id) => next.delete(id));
      return next;
    });
  }
}

// ---------- inventory selection, filters, drawer ----------

export const selectionStore = createStore<Set<number>>(new Set());

export function setSelected(ids: number[], on: boolean): void {
  selectionStore.set((current) => {
    const next = new Set(current);
    ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
    return next;
  });
}

export function clearSelection(): void {
  selectionStore.set(new Set());
}

export type InventoryFilters = {
  search: string;
  branchId: number | 'all' | 'none';
  locationId: number | 'all' | 'none';
  categoryId: number | 'all' | 'none';
  status: AssetStatus | 'all';
  source: 'all' | 'ad' | 'network';
  macPending: boolean;
  page: number;
  pageSize: 25 | 50 | 100 | 200;
  collapsed: Set<string>;
};

export const DEFAULT_FILTERS: InventoryFilters = {
  search: '',
  branchId: 'all',
  locationId: 'all',
  categoryId: 'all',
  status: 'all',
  source: 'all',
  macPending: false,
  page: 1,
  pageSize: 50,
  collapsed: new Set(),
};

export const filterStore = createStore<InventoryFilters>(DEFAULT_FILTERS);

/** Change filters; any change other than the page itself goes back to page 1. */
export function setFilters(patch: Partial<InventoryFilters>): void {
  filterStore.set((current) => ({ ...current, page: 1, ...patch }));
}

export const drawerStore = createStore<number | null>(null);

// ---------- network scan ----------

export type ScanState = {
  hosts: Map<string, ScanHost>;
  list: ScanHost[];
  running: boolean;
  done: number;
  total: number;
  selected: Set<string>;
};

export const scanStore = createStore<ScanState>({
  hosts: new Map(),
  list: [],
  running: false,
  done: 0,
  total: 0,
  selected: new Set(),
});

export function resetScan(): void {
  scanStore.set((state) => ({ ...state, hosts: new Map(), list: [], selected: new Set(), done: 0, total: 0 }));
}

// ---------- background jobs (status refresh, WinRM check, AD scan) ----------

export type JobState = Record<JobProgress['job'], JobProgress | null>;

export const jobStore = createStore<JobState>({ status: null, winrm: null, ad: null });

// ---------- loading ----------

async function loadData(): Promise<void> {
  const [assets, catalog] = await Promise.all([window.netxscan.listAssets(), window.netxscan.getCatalog()]);
  if (catalog.ok) {
    catalogStore.set(catalog.catalog);
  }
  if (assets.ok) {
    applyAssets(assets.assets, [], true);
  }
}

function resetData(): void {
  catalogStore.set(null);
  inventoryStore.set({ loaded: false, byId: new Map(), list: [] });
  clearSelection();
  filterStore.set(DEFAULT_FILTERS);
  drawerStore.set(null);
  resetScan();
}

let started = false;

/** Subscribe to main-process pushes once, then read the session. Call before the first render. */
export function startStores(): void {
  if (started) {
    return;
  }
  started = true;
  window.netxscan.onSessionChanged(applySession);
  window.netxscan.onAssetsChanged((change) => applyAssets(change.upserted, change.removedIds));
  window.netxscan.onJobProgress((progress) => {
    jobStore.set((state) => ({ ...state, [progress.job]: progress }));
  });
  window.netxscan.onScanProgress((progress) => {
    scanStore.set((state) => {
      let { hosts, list } = state;
      if (progress.hosts.length > 0) {
        hosts = new Map(hosts);
        progress.hosts.forEach((host) => hosts.set(host.ipv4, host));
        list = [...hosts.values()].sort((a, b) => compareIpv4(a.ipv4, b.ipv4));
      }
      // Host-only updates (after Add to Inventory) carry total 0 and keep the current progress.
      const progressUpdate = progress.running || progress.total > 0;
      return {
        ...state,
        hosts,
        list,
        running: progressUpdate ? progress.running : state.running,
        done: progressUpdate ? progress.done : state.done,
        total: progressUpdate ? progress.total : state.total,
      };
    });
  });
  void refreshSession().then(refreshBranding);
}
