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
 * - maybe: it answered and looks like an inventory device, but someone has to confirm it.
 * - known: it answered and is in the inventory.
 * - no_answer: it did not answer.
 */
export type ScanDeviceStatus = 'new' | 'maybe' | 'known' | 'no_answer';

export const SCAN_STATUS_LABELS: Record<ScanDeviceStatus, string> = {
  new: 'Not in inventory',
  maybe: 'Needs confirming',
  known: 'In inventory',
  no_answer: 'Did not answer',
};

/** What changed for a device between two scans. */
export type ScanChange = 'appeared' | 'gone' | 'moved' | 'renamed';

export const SCAN_CHANGE_LABELS: Record<ScanChange, string> = {
  appeared: 'Not in the earlier scan',
  gone: 'No longer answers',
  moved: 'IP address changed',
  renamed: 'Name changed',
};

export type ScanDevice = ScanHost & {
  /** "Private MAC", or who made the network card. Null when unknown. */
  macNote: string | null;
  /** The inventory device it is, or null when it is not linked to one. */
  assetId: number | null;
  /** The inventory device it may be, when the status is `maybe`. */
  suggestedAssetId: number | null;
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
export type AddToAssetsResult = { ok: true; added: number } | Failure;
