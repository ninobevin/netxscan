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
  'Fingerprint',
  'Tag',
] as const;

export type CategoryIconName = (typeof CATEGORY_ICON_ALLOWLIST)[number];

export type Category = {
  id: number;
  name: string;
  icon: string;
  builtin: boolean;
};

export type Asset = {
  id: number;
  ipv4: string;
  hostname: string | null;
  categoryId: number | null;
  categoryName: string | null;
  categoryIcon: string | null;
  /** True when the app guessed the device type from the MAC address and nobody has set it. */
  categoryFromMac: boolean;
  locationId: number | null;
  /** The branch and location together, such as "Main branch / Reception". */
  locationName: string | null;
  branchId: number | null;
  winrmOk: boolean;
  osVersion: string | null;
  macAddress: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ScanHost = {
  ipv4: string;
  hostname: string | null;
  winrmOk: boolean;
  osVersion: string | null;
};

export type OkError = { ok: true } | { ok: false; error: string };

export type AssetListResult = { ok: true; assets: Asset[] } | { ok: false; error: string };

/** `unreadable` counts devices that answered but did not let the app read their details. */
export type AccessibilityResult =
  | { ok: true; assets: Asset[]; cancelled: boolean; unreadable: number }
  | { ok: false; error: string };

export type CategoryListResult =
  | { ok: true; categories: Category[] }
  | { ok: false; error: string };

/** `subnet` is null when the current network can't be told. */
export type HostSubnetResult =
  | { ok: true; subnet: string | null }
  | { ok: false; error: string };

export type ScanRunResult =
  | { ok: true; scanned: number; live: number; cancelled: boolean }
  | { ok: false; error: string };

export type AddToAssetsResult =
  | { ok: true; added: number; skipped: number }
  | { ok: false; error: string };

export type WinrmProgress = {
  assetId: number;
  ipv4: string;
  status: 'checking' | 'ok' | 'failed';
  osVersion?: string | null;
  macAddress?: string | null;
  hostname?: string | null;
};
