import { requireAssetNotInProgress } from '../assessment/repository';
import { getDb } from '../db/client';
import { deviceTypeFromMac } from './device-type-from-mac';
import { CATEGORY_ICON_ALLOWLIST } from '../shared/asset-types';
import type { Asset, Category } from '../shared/asset-types';
import { describeMac, isPrivateMac } from './mac-address';
import { isSameName } from '../scan/compare-scans';
import type { WinrmDetails } from '../scan/winrm';
import type { ScanHost } from '../shared/scan-types';

type AssetRow = {
  id: number;
  name: string | null;
  ipv4: string;
  hostname: string | null;
  category_id: number | null;
  category_name: string | null;
  category_icon: string | null;
  category_from_mac: number;
  location_id: number | null;
  location_name: string | null;
  branch_id: number | null;
  winrm_ok: number;
  in_domain: number | null;
  os_version: string | null;
  mac_address: string | null;
  macs: string | null;
  hardware_id: string | null;
  duplicate_of_id: number | null;
  last_seen_at: string | null;
  created_at: string;
  updated_at: string;
};

function mapAsset(row: AssetRow): Asset {
  return {
    id: row.id,
    name: row.name,
    ipv4: row.ipv4,
    hostname: row.hostname,
    categoryId: row.category_id,
    categoryName: row.category_name,
    categoryIcon: row.category_icon,
    categoryFromMac: Boolean(row.category_from_mac),
    locationId: row.location_id,
    locationName: row.location_name,
    branchId: row.branch_id,
    winrmOk: Boolean(row.winrm_ok),
    inDomain: row.in_domain === null ? null : Boolean(row.in_domain),
    osVersion: row.os_version,
    macAddress: row.mac_address,
    macs: (row.macs?.split(',') ?? []).map((address) => ({ address, note: describeMac(address) })),
    hardwareId: row.hardware_id,
    duplicateOfId: row.duplicate_of_id,
    lastSeenAt: row.last_seen_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Two PCs that share a MAC address, such as that of one docking station, are not the same. */
const ASSET_SELECT = `
  WITH duplicates AS (
    SELECT a.id AS asset_id, b.id AS other_id
      FROM assets a JOIN assets b ON b.hardware_id = a.hardware_id AND b.id <> a.id
    UNION
    SELECT a.id, b.id
      FROM asset_macs m
      JOIN asset_macs o ON o.mac_address = m.mac_address AND o.asset_id <> m.asset_id
      JOIN assets a ON a.id = m.asset_id
      JOIN assets b ON b.id = o.asset_id
     WHERE a.hardware_id IS NULL OR b.hardware_id IS NULL
  )
  SELECT a.id, a.name, a.ipv4, a.hostname, a.category_id, c.name AS category_name,
         c.icon AS category_icon, a.category_from_mac,
         a.location_id, l.full_name AS location_name, l.branch_id,
         a.winrm_ok, a.in_domain, a.os_version, a.mac_address, m.macs, a.hardware_id, d.other_id AS duplicate_of_id,
         a.last_seen_at, a.created_at, a.updated_at
  FROM assets a
  LEFT JOIN (SELECT asset_id, GROUP_CONCAT(mac_address ORDER BY mac_address) AS macs
               FROM asset_macs GROUP BY asset_id) m
    ON m.asset_id = a.id
  LEFT JOIN (SELECT asset_id, MIN(other_id) AS other_id FROM duplicates GROUP BY asset_id) d
    ON d.asset_id = a.id
  LEFT JOIN categories c ON c.id = a.category_id
  LEFT JOIN location_names l ON l.id = a.location_id
`;

export function listAssets(): Asset[] {
  const rows = getDb().prepare(`${ASSET_SELECT} ORDER BY a.ipv4`).all() as AssetRow[];
  return rows.map(mapAsset);
}

export function getAssetById(id: number): Asset | null {
  const row = getDb().prepare(`${ASSET_SELECT} WHERE a.id = ?`).get(id) as
    | AssetRow
    | undefined;
  return row ? mapAsset(row) : null;
}

/** Fills in a blank device type from the MAC address. A type someone chose is never replaced. */
function fillDeviceType(assetId: number, macAddress: string): void {
  const deviceType = deviceTypeFromMac(macAddress);
  if (deviceType) {
    getDb()
      .prepare(
        `UPDATE assets
            SET category_id = (SELECT id FROM categories WHERE name = ?),
                category_from_mac = 1
          WHERE id = ? AND category_id IS NULL
            AND EXISTS (SELECT 1 FROM categories WHERE name = ?)`,
      )
      .run(deviceType, assetId, deviceType);
  }
}

/** Fills in blank device types of assets saved before this was automatic. */
export function fillMissingDeviceTypes(): void {
  getDb()
    .prepare(
      'SELECT id, mac_address FROM assets WHERE category_id IS NULL AND mac_address IS NOT NULL',
    )
    .all()
    .forEach((row) => fillDeviceType(Number(row.id), String(row.mac_address)));
}

/**
 * Saves a MAC address that a device is recognised by. Devices in earlier scans that had this
 * address and were not in the inventory are now known to be this one.
 */
function saveMac(assetId: number, macAddress: string): void {
  const db = getDb();
  const { changes } = db
    .prepare('INSERT OR IGNORE INTO asset_macs (mac_address, asset_id) VALUES (?, ?)')
    .run(macAddress, assetId);
  if (changes === 0) {
    return;
  }
  db.prepare(
    'UPDATE scan_hosts SET asset_id = ? WHERE mac_address = ? AND asset_id IS NULL AND answered = 1',
  ).run(assetId, macAddress);
  fillDeviceType(assetId, macAddress);
}

/** Adds devices that answered a scan. Returns their ids, in the same order. */
export function addScanHosts(hosts: ScanHost[], seenAt: string): number[] {
  const insert = getDb().prepare(`
    INSERT INTO assets (ipv4, hostname, mac_address, last_seen_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const now = new Date().toISOString();
  return hosts.map(({ ipv4, hostname, macAddress }) => {
    const id = insert.run(ipv4, hostname, macAddress, seenAt, now, now).lastInsertRowid;
    if (macAddress) {
      saveMac(id, macAddress);
    }
    return id;
  });
}

/**
 * Updates a device that answered a scan. It has several hosts when it is on LAN and Wi-Fi at the
 * same time. It then keeps the IP address it had, if that one still answers.
 */
export function recordSeen(assetId: number, hosts: ScanHost[], seenAt: string): void {
  const asset = getAssetById(assetId);
  if (!asset) {
    return;
  }
  hosts.forEach(({ macAddress }) => macAddress && saveMac(assetId, macAddress));
  if (asset.lastSeenAt && asset.lastSeenAt > seenAt) {
    return;
  }
  const { ipv4, hostname, macAddress } =
    hosts.find((host) => host.ipv4 === asset.ipv4) ?? hosts[0];
  // Keep the saved name when it is the same computer, because Check accessibility uses it.
  const renamed = hostname && !isSameName(hostname, asset.hostname ?? '');
  getDb()
    .prepare(
      `UPDATE assets SET ipv4 = ?, hostname = ?, mac_address = COALESCE(?, mac_address),
              last_seen_at = ?, updated_at = ?
        WHERE id = ?`,
    )
    .run(ipv4, renamed ? hostname : asset.hostname, macAddress, seenAt, seenAt, assetId);
}

export function updateAsset(
  id: number,
  input: { categoryId?: number | null; name?: string | null; inDomain?: boolean | null },
): Asset | null {
  const now = new Date().toISOString();
  if (input.categoryId !== undefined) {
    getDb()
      .prepare('UPDATE assets SET category_id = ?, category_from_mac = 0, updated_at = ? WHERE id = ?')
      .run(input.categoryId, now, id);
  }
  if (input.name !== undefined) {
    getDb()
      .prepare('UPDATE assets SET name = ?, updated_at = ? WHERE id = ?')
      .run(input.name?.trim() || null, now, id);
  }
  if (input.inDomain !== undefined) {
    getDb()
      .prepare('UPDATE assets SET in_domain = ?, updated_at = ? WHERE id = ?')
      .run(input.inDomain === null ? null : Number(input.inDomain), now, id);
  }
  return getAssetById(id);
}

/** Saves what Check accessibility read. Anything it could not read keeps its last value. */
export function updateWinrm(
  id: number,
  winrmOk: boolean,
  { osVersion, hostname, hardwareId, macAddresses = [] }: Partial<WinrmDetails> = {},
): void {
  const existing = getAssetById(id);
  if (!existing) {
    return;
  }
  // A private MAC can change, so only a person can link one to a device.
  const lasting = macAddresses.filter((mac) => !isPrivateMac(mac));
  const savedName = existing.hostname?.trim();
  const hasName = savedName && savedName !== existing.ipv4;
  getDb()
    .prepare(
      `UPDATE assets SET winrm_ok = ?, os_version = ?, mac_address = ?, hardware_id = ?,
              hostname = ?, updated_at = ?
        WHERE id = ?`,
    )
    .run(
      winrmOk ? 1 : 0,
      osVersion ?? existing.osVersion,
      lasting[0] ?? existing.macAddress,
      hardwareId ?? existing.hardwareId,
      hasName ? savedName : hostname?.trim() || null,
      new Date().toISOString(),
      id,
    );
  lasting.forEach((mac) => saveMac(id, mac));
}

/** Forgets a wrong MAC address or hardware ID, so the device is no longer recognised by it. */
export function removeIdentifier(id: number, value: string): void {
  const db = getDb();
  const remove = db.transaction(() => {
    db.prepare('DELETE FROM asset_macs WHERE asset_id = ? AND mac_address = ?').run(id, value);
    db.prepare(
      'UPDATE scan_hosts SET asset_id = NULL WHERE asset_id = ? AND mac_address = ? AND answered = 1',
    ).run(id, value);
    db.prepare(
      `UPDATE assets
          SET mac_address = (SELECT MIN(mac_address) FROM asset_macs WHERE asset_id = assets.id)
        WHERE id = ? AND mac_address = ?`,
    ).run(id, value);
    db.prepare('UPDATE assets SET hardware_id = NULL WHERE id = ? AND hardware_id = ?').run(
      id,
      value,
    );
  });
  remove(undefined);
}

export function deleteAsset(id: number): boolean {
  requireAssetNotInProgress(id);
  const result = getDb().prepare('DELETE FROM assets WHERE id = ?').run(id);
  return result.changes > 0;
}

export function deleteAssets(ids: number[]): number {
  ids.forEach(requireAssetNotInProgress);
  const del = getDb().prepare('DELETE FROM assets WHERE id = ?');
  const run = getDb().transaction((values: number[]) => {
    let count = 0;
    for (const id of values) {
      count += del.run(id).changes;
    }
    return count;
  });
  return run(ids);
}

export function listCategories(): Category[] {
  const rows = getDb()
    .prepare('SELECT id, name, icon, builtin FROM categories ORDER BY name')
    .all() as Array<{ id: number; name: string; icon: string; builtin: number }>;
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    icon: row.icon,
    builtin: Boolean(row.builtin),
  }));
}

export function addCategory(name: string, icon: string): Category | { error: string } {
  const trimmed = name.trim();
  if (!trimmed) {
    return { error: 'Device name is required.' };
  }
  const iconName = CATEGORY_ICON_ALLOWLIST.includes(
    icon as (typeof CATEGORY_ICON_ALLOWLIST)[number],
  )
    ? icon
    : 'Tag';

  try {
    const result = getDb()
      .prepare('INSERT INTO categories (name, icon, builtin) VALUES (?, ?, 0)')
      .run(trimmed, iconName);
    const created = listCategories().find((item) => item.id === Number(result.lastInsertRowid));
    if (!created) {
      return { error: 'Could not create device type.' };
    }
    return created;
  } catch {
    return { error: 'A device with that name already exists.' };
  }
}

function resolveIcon(icon: string): string {
  return CATEGORY_ICON_ALLOWLIST.includes(icon as (typeof CATEGORY_ICON_ALLOWLIST)[number])
    ? icon
    : 'Tag';
}

export function updateCategory(
  id: number,
  name: string,
  icon: string,
): Category | { error: string } {
  const trimmed = name.trim();
  if (!trimmed) {
    return { error: 'Device name is required.' };
  }
  const existing = listCategories().find((item) => item.id === id);
  if (!existing) {
    return { error: 'Device type not found.' };
  }
  try {
    getDb()
      .prepare('UPDATE categories SET name = ?, icon = ? WHERE id = ?')
      .run(trimmed, resolveIcon(icon), id);
  } catch {
    return { error: 'A device with that name already exists.' };
  }
  const updated = listCategories().find((item) => item.id === id);
  return updated ?? { error: 'Could not update device type.' };
}

export function deleteCategory(id: number): { error: string } | { ok: true } {
  const existing = listCategories().find((item) => item.id === id);
  if (!existing) {
    return { error: 'Device type not found.' };
  }
  if (existing.builtin) {
    return { error: 'Built-in device types cannot be deleted.' };
  }
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare('UPDATE assets SET category_id = NULL, category_from_mac = 0, updated_at = ? WHERE category_id = ?').run(
    now,
    id,
  );
  db.prepare('DELETE FROM categories WHERE id = ?').run(id);
  return { ok: true };
}
