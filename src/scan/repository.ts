import { describeMac } from '../assets/mac-address';
import { addScanHosts, getAssetById, listAssets, recordSeen } from '../assets/repository';
import { getDb } from '../db/client';
import type { Asset } from '../shared/asset-types';
import type {
  EarlierScan,
  ScanDetail,
  ScanDevice,
  ScanHost,
  ScanMode,
  ScanSummary,
} from '../shared/scan-types';
import { compareDevices } from './compare-scans';
import { ipv4ToInt, type ScanTarget } from './expand-targets';
import { matchHosts, suggestAsset, withoutSharedMacs } from './match-hosts';

type Row = Record<string, unknown>;

type FinishedScan = {
  target: string;
  /** The addresses that the target covers. */
  addresses: ScanTarget;
  mode: ScanMode;
  startedBy: string;
  startedAt: string;
  cancelled: boolean;
  /** The devices that answered. */
  hosts: ScanHost[];
};

/** The same text for the same addresses, however they were typed, such as a CIDR or a range. */
function rangeKey(addresses: ScanTarget): string {
  return addresses.kind === 'hostname'
    ? addresses.host.toLowerCase()
    : `${addresses.ips[0]}-${addresses.ips[addresses.ips.length - 1]}`;
}

/** Inventory devices last seen in the scanned range that did not answer at any address. */
function findNoAnswer(
  { addresses, cancelled }: FinishedScan,
  assets: Asset[],
  answeredIds: Set<number>,
): Asset[] {
  if (cancelled || addresses.kind === 'hostname') {
    return [];
  }
  const scanned = new Set(addresses.ips);
  return assets.filter((asset) => scanned.has(asset.ipv4) && !answeredIds.has(asset.id));
}

/** Saves a scan and updates the inventory devices that answered. Returns its id. */
export function saveScan(scan: FinishedScan): number {
  const db = getDb();
  const assets = listAssets();
  const hosts = withoutSharedMacs(scan.hosts);
  const matches = matchHosts(hosts, assets);
  const answeredIds = new Set(matches.values());
  const save = db.transaction(() => {
    const scanId = db
      .prepare(
        `INSERT INTO scans (target, scanned_range, mode, started_by, started_at, cancelled)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        scan.target,
        rangeKey(scan.addresses),
        scan.mode,
        scan.startedBy,
        scan.startedAt,
        scan.cancelled ? 1 : 0,
      ).lastInsertRowid;

    const insertHost = db.prepare(
      `INSERT INTO scan_hosts (scan_id, ipv4, hostname, mac_address, answered, asset_id)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
    for (const { ipv4, hostname, macAddress } of hosts) {
      insertHost.run(scanId, ipv4, hostname, macAddress, 1, matches.get(ipv4) ?? null);
    }
    for (const { id, ipv4, hostname, macAddress } of findNoAnswer(scan, assets, answeredIds)) {
      insertHost.run(scanId, ipv4, hostname, macAddress, 0, id);
    }
    for (const id of answeredIds) {
      const own = hosts.filter((host) => matches.get(host.ipv4) === id);
      recordSeen(id, own, scan.startedAt);
    }
    return scanId;
  });
  return save(undefined);
}

const SUMMARY_SELECT = `
  SELECT s.*,
         COUNT(CASE WHEN h.answered = 1 THEN 1 END) AS found,
         COUNT(CASE WHEN h.answered = 1 AND h.asset_id IS NULL THEN 1 END) AS not_in_inventory,
         COUNT(CASE WHEN h.answered = 0 THEN 1 END) AS no_answer
    FROM scans s
    LEFT JOIN scan_hosts h ON h.scan_id = s.id
`;

function mapSummary(row: Row): ScanSummary {
  return {
    id: Number(row.id),
    target: String(row.target),
    mode: row.mode as ScanMode,
    startedBy: String(row.started_by),
    startedAt: String(row.started_at),
    cancelled: Boolean(row.cancelled),
    found: Number(row.found),
    notInInventory: Number(row.not_in_inventory),
    noAnswer: Number(row.no_answer),
  };
}

export function listScans(): ScanSummary[] {
  return getDb()
    .prepare(`${SUMMARY_SELECT} GROUP BY s.id ORDER BY s.id DESC`)
    .all()
    .map(mapSummary);
}

function listEarlierScans(scan: ScanSummary): EarlierScan[] {
  return getDb()
    .prepare(
      `SELECT id, mode, started_at FROM scans
        WHERE id < ? AND cancelled = 0
          AND scanned_range = (SELECT scanned_range FROM scans WHERE id = ?)
        ORDER BY id DESC`,
    )
    .all(scan.id, scan.id)
    .map((row) => ({
      id: Number(row.id),
      mode: row.mode as ScanMode,
      startedAt: String(row.started_at),
    }));
}

function listDevices(scanId: number): ScanDevice[] {
  const rows = getDb().prepare('SELECT * FROM scan_hosts WHERE scan_id = ?').all(scanId);
  const assets = listAssets();
  const answeredIds = new Set(
    rows.filter((row) => row.answered && row.asset_id).map((row) => Number(row.asset_id)),
  );
  return rows.map((row) => {
    const host: ScanHost = {
      ipv4: String(row.ipv4),
      hostname: row.hostname as string | null,
      macAddress: row.mac_address as string | null,
    };
    const assetId = row.asset_id === null ? null : Number(row.asset_id);
    const answered = Boolean(row.answered);
    const suggestedAssetId =
      answered && assetId === null ? suggestAsset(host, assets, answeredIds) : null;
    const status = assetId !== null ? 'known' : suggestedAssetId !== null ? 'maybe' : 'new';
    return {
      ...host,
      macNote: host.macAddress && describeMac(host.macAddress),
      assetId,
      suggestedAssetId,
      status: answered ? status : 'no_answer',
      change: null,
    };
  });
}

function byAddress(a: ScanDevice, b: ScanDevice): number {
  return (ipv4ToInt(a.ipv4) ?? 0) - (ipv4ToInt(b.ipv4) ?? 0);
}

/**
 * One scan, compared with an earlier scan of the same range. Without a chosen one, that is the
 * newest of the same type, because a Deep scan finds devices that a Quick scan can't.
 */
export function getScan(id: number, compareWithId?: number): ScanDetail {
  const row = getDb().prepare(`${SUMMARY_SELECT} WHERE s.id = ? GROUP BY s.id`).get(id);
  if (!row) {
    throw new Error('Scan not found.');
  }
  const summary = mapSummary(row);
  // A cancelled scan did not check every address, so comparing it would be misleading.
  const earlierScans = summary.cancelled ? [] : listEarlierScans(summary);
  const comparedWith =
    earlierScans.find((scan) => scan.id === compareWithId) ??
    earlierScans.find((scan) => scan.mode === summary.mode) ??
    earlierScans[0] ??
    null;
  const devices = listDevices(id);
  return {
    ...summary,
    devices: (comparedWith ? compareDevices(devices, listDevices(comparedWith.id)) : devices).sort(
      byAddress,
    ),
    earlierScans,
    comparedWith,
  };
}

/** Remembers which inventory device an address of a scan was. */
function setScanAsset(scanId: number, ipv4: string, assetId: number): void {
  getDb()
    .prepare('UPDATE scan_hosts SET asset_id = ? WHERE scan_id = ? AND ipv4 = ? AND answered = 1')
    .run(assetId, scanId, ipv4);
}

/** The devices of a scan that answered and are not linked to an inventory device. */
function listUnlinked({ devices }: ScanDetail): ScanDevice[] {
  return devices.filter((device) => device.status === 'new' || device.status === 'maybe');
}

/** Adds the chosen devices of a scan to the inventory as new ones. Returns how many. */
export function addScannedDevices(scanId: number, ipv4s: string[]): number {
  const scan = getScan(scanId);
  const chosen = listUnlinked(scan).filter((device) => ipv4s.includes(device.ipv4));
  if (chosen.length === 0) {
    throw new Error('Select at least one device.');
  }
  const add = getDb().transaction(() => {
    const ids = addScanHosts(chosen, scan.startedAt);
    chosen.forEach((device, index) => setScanAsset(scanId, device.ipv4, ids[index]));
  });
  add(undefined);
  return chosen.length;
}

/** Records that a device of a scan is one already in the inventory, now at another address. */
export function linkScannedDevice(scanId: number, ipv4: string, assetId: number): void {
  const scan = getScan(scanId);
  const device = listUnlinked(scan).find((item) => item.ipv4 === ipv4);
  if (!device) {
    throw new Error('This device is already linked, or did not answer the scan.');
  }
  if (!getAssetById(assetId)) {
    throw new Error('Choose a device from the inventory.');
  }
  const link = getDb().transaction(() => {
    setScanAsset(scanId, ipv4, assetId);
    recordSeen(assetId, [device], scan.startedAt);
  });
  link(undefined);
}
