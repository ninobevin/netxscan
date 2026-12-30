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

export type AssetMac = {
  address: string;
  /** "Private MAC", or who made the network card. Null when unknown. */
  note: string | null;
};

export type Asset = {
  id: number;
  /** A name someone gave it, shown instead of the hostname. */
  name: string | null;
  /** The last IP address it used. It can change, so it does not identify the device. */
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
  /** Whether it is in the Windows domain. Null when not known. */
  inDomain: boolean | null;
  osVersion: string | null;
  /** The MAC address it used last. */
  macAddress: string | null;
  /** Every MAC address it is recognised by, such as one for LAN and one for Wi-Fi. */
  macs: AssetMac[];
  /** The ID stored in a Windows PC. Check accessibility reads it. */
  hardwareId: string | null;
  /** Another inventory device with the same hardware ID or MAC address, if there is one. */
  duplicateOfId: number | null;
  /** When it last answered a scan. Null if it has not since scans are saved. */
  lastSeenAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type OkError = { ok: true } | { ok: false; error: string };

export type AssetListResult = { ok: true; assets: Asset[] } | { ok: false; error: string };

/**
 * `unreadable` counts devices that answered but did not let the app read their details.
 * `replaced` counts devices whose address or name now belongs to another computer.
 */
export type AccessibilityResult =
  | { ok: true; assets: Asset[]; cancelled: boolean; unreadable: number; replaced: number }
  | { ok: false; error: string };

export type CategoryListResult =
  | { ok: true; categories: Category[] }
  | { ok: false; error: string };

/** `subnet` is null when the current network can't be told. */
export type HostSubnetResult =
  | { ok: true; subnet: string | null }
  | { ok: false; error: string };

/** `asset` is the device as saved after the check. */
export type WinrmProgress =
  | { status: 'checking'; assetId: number }
  | { status: 'done'; assetId: number; asset: Asset };
