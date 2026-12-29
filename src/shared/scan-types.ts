/** Quick scan uses ping. Deep scan uses nmap, which also finds devices that ignore ping. */
export type ScanMode = 'ping' | 'nmap';

export const SCAN_MODE_LABELS: Record<ScanMode, string> = {
  ping: 'Quick scan',
  nmap: 'Deep scan',
};

/** A device that answered, as shown while the scan is running. */
export type FoundHost = {
  ipv4: string;
  hostname: string | null;
};

export type ScanHost = FoundHost & {
  /** Null when this computer can't see it, such as for a device on another network. */
  macAddress: string | null;
};

export type ScanSummary = {
  id: number;
  target: string;
  mode: ScanMode;
  startedBy: string;
  startedAt: string;
  /** A cancelled scan did not check every address, so it never says a device did not answer. */
  cancelled: boolean;
  /** Devices that answered. */
  found: number;
  /** Devices that answered and are not in the inventory now. */
  notInInventory: number;
  /** Inventory devices in the scanned range that did not answer. */
  noAnswer: number;
};

/**
 * - new: it answered and is not in the inventory.
 * - known: it answered and is in the inventory.
 * - different: it answered, but its MAC address is not the one saved for this IP address.
 * - no_answer: it did not answer.
 */
export type ScanDeviceStatus = 'new' | 'known' | 'different' | 'no_answer';

export const SCAN_STATUS_LABELS: Record<ScanDeviceStatus, string> = {
  new: 'Not in inventory',
  known: 'In inventory',
  different: 'Different device',
  no_answer: 'Did not answer',
};

/** What changed at an IP address between two scans. */
export type ScanChange = 'appeared' | 'gone' | 'replaced' | 'renamed';

export const SCAN_CHANGE_LABELS: Record<ScanChange, string> = {
  appeared: 'Not in the earlier scan',
  gone: 'No longer answers',
  replaced: 'Different device',
  renamed: 'Name changed',
};

export type ScanDevice = ScanHost & {
  /** The inventory device with this IP address, if there is one. */
  assetId: number | null;
  status: ScanDeviceStatus;
  /** Null when nothing changed, or when the scan is not compared. */
  change: ScanChange | null;
};

export type EarlierScan = Pick<ScanSummary, 'id' | 'mode' | 'startedAt'>;

export type ScanDetail = ScanSummary & {
  devices: ScanDevice[];
  /** Completed scans of the same range, newest first. */
  earlierScans: EarlierScan[];
  comparedWith: EarlierScan | null;
};

type Failure = { ok: false; error: string };

export type ScanListResult = { ok: true; scans: ScanSummary[] } | Failure;
export type ScanDetailResult = { ok: true; scan: ScanDetail } | Failure;
export type AddToAssetsResult = { ok: true; added: number; skipped: number } | Failure;
