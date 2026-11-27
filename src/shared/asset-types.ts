export const CATEGORY_ICON_ALLOWLIST = [
  'Monitor',
  'Laptop',
  'Cctv',
  'HardDrive',
  'Network',
  'Shield',
  'Printer',
  'Server',
  'Router',
  'Smartphone',
  'Radio',
  'ScanLine',
  'Tag',
] as const;

export type CategoryIconName = (typeof CATEGORY_ICON_ALLOWLIST)[number];

export type Category = {
  id: number;
  name: string;
  icon: string;
  builtin: boolean;
};

export type BranchSubnet = {
  id: number;
  branchId: number;
  cidr: string;
  label: string;
  defaultLocationId: number | null;
};

export type Branch = {
  id: number;
  name: string;
  notes: string;
  subnets: BranchSubnet[];
};

export type Location = {
  id: number;
  branchId: number;
  branchName: string;
  name: string;
};

export type TtlClass = 'windows' | 'unix' | 'network';
export type RuleConfidence = 'high' | 'medium' | 'low';

export type DeviceRule = {
  id: number;
  priority: number;
  vendorRegex: string;
  hostnameRegex: string;
  ttlClass: TtlClass | null;
  categoryId: number;
  confidence: RuleConfidence;
};

/** Everything the renderer needs to label and filter assets, loaded and replaced as one unit. */
export type Catalog = {
  branches: Branch[];
  locations: Location[];
  categories: Category[];
  rules: DeviceRule[];
};

export type AssetStatus = 'online' | 'offline';
export type MacSource = 'arp' | 'nmap' | 'winrm' | 'snmp' | 'manual' | 'migrated';

export type AssetSource = 'ad' | 'network';

export type Asset = {
  id: number;
  /** 'ad' = domain computer from Active Directory (identity = AD GUID); 'network' = found by scan (identity = MAC). */
  source: AssetSource;
  adName: string | null;
  adLastLogon: string | null;
  manufacturer: string | null;
  model: string | null;
  serialNumber: string | null;
  chassis: string | null;
  /** Unique identity. Null = "MAC pending". */
  macAddress: string | null;
  macSource: MacSource | null;
  macRandomized: boolean;
  vendor: string | null;
  ipv4: string | null;
  hostname: string | null;
  categoryId: number | null;
  categoryName: string | null;
  categoryIcon: string | null;
  suggestedCategoryId: number | null;
  suggestionReason: string | null;
  branchId: number | null;
  branchName: string | null;
  locationId: number | null;
  locationName: string | null;
  status: AssetStatus;
  firstSeenAt: string | null;
  lastSeenAt: string | null;
  winrmOk: boolean;
  osVersion: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ScanHost = {
  ipv4: string;
  hostname: string | null;
  mac: string | null;
  macSource: MacSource | null;
  macRandomized: boolean;
  vendor: string | null;
  ttl: number | null;
  suggestedCategoryId: number | null;
  suggestionReason: string | null;
  branchId: number | null;
  /** Inventory row this host matched (by MAC, or by IP for a pending row). */
  inventoryId: number | null;
  inventorySource: AssetSource | null;
};

export type ScanRequest =
  | { mode: 'ping' | 'nmap'; branchId: number; target?: undefined }
  | { mode: 'ping' | 'nmap'; target: string; branchId?: undefined };

export type ScanProgress = {
  running: boolean;
  done: number;
  total: number;
  /** Hosts found or updated since the previous batch. */
  hosts: ScanHost[];
};

export type JobKind = 'scan' | 'status' | 'winrm' | 'ad';

export type JobProgress = {
  job: 'status' | 'winrm' | 'ad';
  running: boolean;
  done: number;
  total: number;
  activeIds: number[];
  /** Short human-readable step, e.g. "Reading Active Directory…". */
  phase?: string;
};

export type AdScanResult =
  | {
      ok: true;
      found: number;
      online: number;
      offline: number;
      unassigned: number;
      added: number;
      cancelled: boolean;
    }
  | { ok: false; error: string };

/** Pushed by main whenever stored assets change outside a direct reply. */
export type AssetsChanged = {
  upserted: Asset[];
  removedIds: number[];
};

export type AssetBulkUpdate = {
  ids: number[];
  categoryId?: number | null;
  /** Setting a location also sets the asset's branch to that location's branch. */
  locationId?: number | null;
  /** Setting a branch clears a location that belongs to another branch. */
  branchId?: number | null;
  acceptSuggestion?: boolean;
};

export type OkError = { ok: true } | { ok: false; error: string };

export type AssetListResult = { ok: true; assets: Asset[] } | { ok: false; error: string };

export type CatalogResult = { ok: true; catalog: Catalog } | { ok: false; error: string };

export type CategoryListResult =
  | { ok: true; categories: Category[] }
  | { ok: false; error: string };

export type LocationListResult =
  | { ok: true; locations: Location[] }
  | { ok: false; error: string };

export type ScanRunResult =
  | { ok: true; scanned: number; live: number; cancelled: boolean }
  | { ok: false; error: string };

export type AddToAssetsResult =
  | { ok: true; added: number; updated: number; pendingMac: number }
  | { ok: false; error: string };
