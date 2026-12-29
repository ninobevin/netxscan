import { addScanHosts, listAssets, recordSeen } from '../assets/repository';
import { getDb } from '../db/client';
import type {
  EarlierScan,
  ScanDetail,
  ScanDevice,
  ScanDeviceStatus,
  ScanHost,
  ScanMode,
  ScanSummary,
} from '../shared/scan-types';
import { changeSince, isDifferentMac } from './compare-scans';
import { ipv4ToInt, type ScanTarget } from './expand-targets';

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

/** Inventory devices in the scanned range that are not among the hosts that answered. */
function findNoAnswer({ addresses, cancelled, hosts }: FinishedScan): ScanHost[] {
  if (cancelled || addresses.kind === 'hostname') {
    return [];
  }
  const scanned = new Set(addresses.ips);
  const answered = new Set(hosts.map((host) => host.ipv4));
  return listAssets().filter((asset) => scanned.has(asset.ipv4) && !answered.has(asset.ipv4));
}

/** Saves a scan and updates the inventory devices that answered. Returns its id. */
export function saveScan(scan: FinishedScan): number {
  const db = getDb();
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
      `INSERT INTO scan_hosts (scan_id, ipv4, hostname, mac_address, answered)
       VALUES (?, ?, ?, ?, ?)`,
    );
    const insertHosts = (hosts: ScanHost[], answered: 0 | 1) =>
      hosts.forEach((host) =>
        insertHost.run(scanId, host.ipv4, host.hostname, host.macAddress, answered),
      );
    insertHosts(scan.hosts, 1);
    insertHosts(findNoAnswer(scan), 0);
    recordSeen(scan.hosts, scan.startedAt);
    return scanId;
  });
  return save(undefined);
}

const SUMMARY_SELECT = `
  SELECT s.*,
         COUNT(CASE WHEN h.answered = 1 THEN 1 END) AS found,
         COUNT(CASE WHEN h.answered = 1 AND a.id IS NULL THEN 1 END) AS not_in_inventory,
         COUNT(CASE WHEN h.answered = 0 THEN 1 END) AS no_answer
    FROM scans s
    LEFT JOIN scan_hosts h ON h.scan_id = s.id
    LEFT JOIN assets a ON a.ipv4 = h.ipv4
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

function statusOf(row: Row): ScanDeviceStatus {
  if (!row.answered) {
    return 'no_answer';
  }
  if (row.asset_id === null) {
    return 'new';
  }
  return isDifferentMac(row.mac_address as string | null, row.asset_mac as string | null)
    ? 'different'
    : 'known';
}

function listDevices(scanId: number): ScanDevice[] {
  return getDb()
    .prepare(
      `SELECT h.ipv4, h.hostname, h.mac_address, h.answered,
              a.id AS asset_id, a.mac_address AS asset_mac
         FROM scan_hosts h
         LEFT JOIN assets a ON a.ipv4 = h.ipv4
        WHERE h.scan_id = ?`,
    )
    .all(scanId)
    .map((row) => ({
      ipv4: String(row.ipv4),
      hostname: row.hostname as string | null,
      macAddress: row.mac_address as string | null,
      assetId: row.asset_id === null ? null : Number(row.asset_id),
      status: statusOf(row),
      change: null,
    }));
}

/** Adds what changed to each device, and the devices that only answered the earlier scan. */
function compareDevices(devices: ScanDevice[], earlier: ScanDevice[]): ScanDevice[] {
  const answered = (list: ScanDevice[]) =>
    new Map(list.filter((item) => item.status !== 'no_answer').map((item) => [item.ipv4, item]));
  const before = answered(earlier);
  const now = answered(devices);
  const listed = new Set(devices.map((device) => device.ipv4));
  const missing = [...before.values()]
    .filter((device) => !listed.has(device.ipv4))
    .map((device): ScanDevice => ({ ...device, status: 'no_answer' }));
  return [...devices, ...missing].map((device) => ({
    ...device,
    change: changeSince(before.get(device.ipv4), now.get(device.ipv4)),
  }));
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

/** Adds the chosen devices of a scan to the inventory. Those already there are skipped. */
export function addScannedDevices(
  scanId: number,
  ipv4s: string[],
): { added: number; skipped: number } {
  const { devices, startedAt } = getScan(scanId);
  const chosen = devices.filter(
    (device) => device.status !== 'no_answer' && ipv4s.includes(device.ipv4),
  );
  if (chosen.length === 0) {
    throw new Error('Select at least one device.');
  }
  return addScanHosts(chosen, startedAt);
}
