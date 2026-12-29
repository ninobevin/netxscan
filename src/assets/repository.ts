import { requireAssetNotInProgress } from '../assessment/repository';
import { getDb } from '../db/client';
import { deviceTypeFromMac } from './device-type-from-mac';
import { CATEGORY_ICON_ALLOWLIST } from '../shared/asset-types';
import type { Asset, Category, Location, ScanHost } from '../shared/asset-types';

type AssetRow = {
  id: number;
  ipv4: string;
  hostname: string | null;
  category_id: number | null;
  category_name: string | null;
  category_icon: string | null;
  category_from_mac: number;
  location_id: number | null;
  location_name: string | null;
  winrm_ok: number;
  os_version: string | null;
  mac_address: string | null;
  created_at: string;
  updated_at: string;
};

function mapAsset(row: AssetRow): Asset {
  return {
    id: row.id,
    ipv4: row.ipv4,
    hostname: row.hostname,
    categoryId: row.category_id,
    categoryName: row.category_name,
    categoryIcon: row.category_icon,
    categoryFromMac: Boolean(row.category_from_mac),
    locationId: row.location_id,
    locationName: row.location_name,
    winrmOk: Boolean(row.winrm_ok),
    osVersion: row.os_version,
    macAddress: row.mac_address,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const ASSET_SELECT = `
  SELECT a.id, a.ipv4, a.hostname, a.category_id, c.name AS category_name,
         c.icon AS category_icon, a.category_from_mac,
         a.location_id, l.name AS location_name,
         a.winrm_ok, a.os_version, a.mac_address, a.created_at, a.updated_at
  FROM assets a
  LEFT JOIN categories c ON c.id = a.category_id
  LEFT JOIN locations l ON l.id = a.location_id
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

export function addScanHosts(
  hosts: ScanHost[],
  macAddresses: Map<string, string>,
): { added: number; skipped: number } {
  const db = getDb();
  const exists = db.prepare('SELECT 1 FROM assets WHERE ipv4 = ?');
  const insert = db.prepare(`
    INSERT INTO assets (ipv4, hostname, category_id, location_id, winrm_ok, os_version, mac_address, created_at, updated_at)
    VALUES (?, ?, NULL, NULL, 0, NULL, ?, ?, ?)
  `);
  const now = new Date().toISOString();
  let added = 0;
  let skipped = 0;

  for (const host of hosts) {
    if (exists.get(host.ipv4)) {
      skipped += 1;
      continue;
    }
    const macAddress = macAddresses.get(host.ipv4) ?? null;
    const { lastInsertRowid } = insert.run(host.ipv4, host.hostname, macAddress, now, now);
    if (macAddress) {
      fillDeviceType(lastInsertRowid, macAddress);
    }
    added += 1;
  }

  return { added, skipped };
}

export function updateAsset(
  id: number,
  input: { categoryId?: number | null; locationId?: number | null },
): Asset | null {
  const now = new Date().toISOString();
  if ('categoryId' in input) {
    getDb()
      .prepare('UPDATE assets SET category_id = ?, category_from_mac = 0, updated_at = ? WHERE id = ?')
      .run(input.categoryId ?? null, now, id);
  }
  if ('locationId' in input) {
    getDb()
      .prepare('UPDATE assets SET location_id = ?, updated_at = ? WHERE id = ?')
      .run(input.locationId ?? null, now, id);
  }
  return getAssetById(id);
}

export function updateWinrm(
  id: number,
  winrmOk: boolean,
  osVersion: string | null,
  macAddress: string | null,
  hostname: string | null = null,
): void {
  const existing = getAssetById(id);
  const nextOs = winrmOk
    ? (osVersion ?? existing?.osVersion ?? null)
    : (existing?.osVersion ?? null);
  const nextMac = macAddress ?? existing?.macAddress ?? null;
  const storedHostname = existing?.hostname?.trim() || '';
  const storedIsIp =
    storedHostname.length > 0 &&
    storedHostname.toLowerCase() === (existing?.ipv4.trim().toLowerCase() ?? '');
  const existingHostname = !storedHostname || storedIsIp ? null : storedHostname;
  const nextHostname = existingHostname ?? (hostname?.trim() || null);
  const now = new Date().toISOString();
  getDb()
    .prepare(
      'UPDATE assets SET winrm_ok = ?, os_version = ?, mac_address = ?, hostname = ?, updated_at = ? WHERE id = ?',
    )
    .run(winrmOk ? 1 : 0, nextOs, nextMac, nextHostname, now, id);
  if (nextMac && nextMac !== existing?.macAddress) {
    fillDeviceType(id, nextMac);
  }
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

export function listLocations(): Location[] {
  const rows = getDb()
    .prepare('SELECT id, name FROM locations ORDER BY name')
    .all() as Array<{ id: number; name: string }>;
  return rows.map((row) => ({ id: row.id, name: row.name }));
}

export function addLocation(name: string): Location | { error: string } {
  const trimmed = name.trim();
  if (!trimmed) {
    return { error: 'Location name is required.' };
  }
  try {
    const result = getDb()
      .prepare('INSERT INTO locations (name) VALUES (?)')
      .run(trimmed);
    const created = listLocations().find((item) => item.id === Number(result.lastInsertRowid));
    if (!created) {
      return { error: 'Could not create location.' };
    }
    return created;
  } catch {
    return { error: 'A location with that name already exists.' };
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

export function updateLocation(id: number, name: string): Location | { error: string } {
  const trimmed = name.trim();
  if (!trimmed) {
    return { error: 'Location name is required.' };
  }
  const existing = listLocations().find((item) => item.id === id);
  if (!existing) {
    return { error: 'Location not found.' };
  }
  try {
    getDb().prepare('UPDATE locations SET name = ? WHERE id = ?').run(trimmed, id);
  } catch {
    return { error: 'A location with that name already exists.' };
  }
  const updated = listLocations().find((item) => item.id === id);
  return updated ?? { error: 'Could not update location.' };
}

export function deleteLocation(id: number): { error: string } | { ok: true } {
  const existing = listLocations().find((item) => item.id === id);
  if (!existing) {
    return { error: 'Location not found.' };
  }
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare('UPDATE assets SET location_id = NULL, updated_at = ? WHERE location_id = ?').run(
    now,
    id,
  );
  db.prepare('DELETE FROM locations WHERE id = ?').run(id);
  return { ok: true };
}
