import { getDb } from '../db/client';
import type { Asset, AssetBulkUpdate, AssetSource, AssetStatus, MacSource } from '../shared/asset-types';
import type { AdComputer, WindowsDetails } from '../scan/windows-details';
import { chassisLabel, pickPrimaryMac, windowsDeviceType } from '../scan/windows-details';
import { isRandomizedMac, normalizeMac } from '../identify/mac';
import { vendorForMac } from '../identify/oui';
import { suggestDeviceType, type DeviceRuleInput } from '../identify/rules';
import { listRules, type SubnetMatcher } from './catalog';

type Row = Record<string, unknown>;

const numOrNull = (value: unknown): number | null =>
  value === null || value === undefined ? null : Number(value);
const strOrNull = (value: unknown): string | null =>
  value === null || value === undefined || value === '' ? null : String(value);

const ASSET_SELECT = `
  SELECT a.*, c.name AS category_name, c.icon AS category_icon,
         l.name AS location_name, b.name AS branch_name
    FROM assets a
    LEFT JOIN categories c ON c.id = a.category_id
    LEFT JOIN locations l ON l.id = a.location_id
    LEFT JOIN branches b ON b.id = a.branch_id
`;

function mapAsset(row: Row): Asset {
  return {
    id: Number(row.id),
    source: row.source === 'ad' ? 'ad' : 'network',
    adName: strOrNull(row.ad_name),
    adLastLogon: strOrNull(row.ad_last_logon),
    manufacturer: strOrNull(row.manufacturer),
    model: strOrNull(row.model),
    serialNumber: strOrNull(row.serial_number),
    chassis: strOrNull(row.chassis),
    macAddress: strOrNull(row.mac_address),
    macSource: strOrNull(row.mac_source) as MacSource | null,
    macRandomized: Boolean(row.mac_randomized),
    vendor: strOrNull(row.vendor),
    ipv4: strOrNull(row.ipv4),
    hostname: strOrNull(row.hostname),
    categoryId: numOrNull(row.category_id),
    categoryName: strOrNull(row.category_name),
    categoryIcon: strOrNull(row.category_icon),
    suggestedCategoryId: numOrNull(row.suggested_category_id),
    suggestionReason: strOrNull(row.suggestion_reason),
    branchId: numOrNull(row.branch_id),
    branchName: strOrNull(row.branch_name),
    locationId: numOrNull(row.location_id),
    locationName: strOrNull(row.location_name),
    status: (row.status === 'online' ? 'online' : 'offline') as AssetStatus,
    firstSeenAt: strOrNull(row.first_seen_at),
    lastSeenAt: strOrNull(row.last_seen_at),
    winrmOk: Boolean(row.winrm_ok),
    osVersion: strOrNull(row.os_version),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function listAssets(): Asset[] {
  return getDb().prepare(`${ASSET_SELECT} ORDER BY a.id`).all().map(mapAsset);
}

export function getAssetById(id: number): Asset | null {
  const row = getDb().prepare(`${ASSET_SELECT} WHERE a.id = ?`).get(id);
  return row ? mapAsset(row) : null;
}

export function getAssetsByIds(ids: Iterable<number>): Asset[] {
  const statement = getDb().prepare(`${ASSET_SELECT} WHERE a.id = ?`);
  const result: Asset[] = [];
  for (const id of new Set(ids)) {
    const row = statement.get(id);
    if (row) {
      result.push(mapAsset(row));
    }
  }
  return result;
}

// ---------- identification ----------

export type Identity = {
  vendor: string | null;
  macRandomized: boolean;
  suggestedCategoryId: number | null;
  suggestionReason: string | null;
};

let ruleCache: DeviceRuleInput[] | null = null;

export function invalidateRuleCache(): void {
  ruleCache = null;
}

const MOBILE_CATEGORY = 'Mobile Device';

export function identify(mac: string | null, hostname: string | null, ttl: number | null): Identity {
  if (!ruleCache) {
    ruleCache = listRules();
  }
  const vendor = mac ? vendorForMac(mac) : null;
  const macRandomized = mac ? isRandomizedMac(mac) : false;
  const suggestion = suggestDeviceType(ruleCache, { vendor, hostname, ttl });
  if (suggestion) {
    return { vendor, macRandomized, suggestedCategoryId: suggestion.categoryId, suggestionReason: suggestion.reason };
  }
  if (macRandomized) {
    const mobile = getDb().prepare('SELECT id FROM categories WHERE name = ?').get(MOBILE_CATEGORY);
    if (mobile) {
      return {
        vendor,
        macRandomized,
        suggestedCategoryId: Number(mobile.id),
        suggestionReason: 'randomised MAC (phone, tablet or VM)',
      };
    }
  }
  return { vendor, macRandomized, suggestedCategoryId: null, suggestionReason: null };
}

// ---------- scan reconciliation ----------

export type SeenHost = {
  ipv4: string;
  hostname: string | null;
  mac: string | null;
  macSource: MacSource | null;
  ttl: number | null;
};

function findByMac(mac: string): Row | undefined {
  return getDb().prepare('SELECT * FROM assets WHERE mac_address = ?').get(mac);
}

function findPendingByIp(ipv4: string): Row | undefined {
  return getDb()
    .prepare('SELECT * FROM assets WHERE mac_address IS NULL AND ipv4 = ? ORDER BY id LIMIT 1')
    .get(ipv4);
}

function findAnyByIp(ipv4: string): Row | undefined {
  return getDb()
    .prepare('SELECT * FROM assets WHERE ipv4 = ? ORDER BY last_seen_at DESC, id DESC LIMIT 1')
    .get(ipv4);
}

/**
 * Merge two rows that turned out to be the same device. The AD row (if any) is kept, so the
 * AD GUID identity survives. Returns the kept row's id; the other row is deleted.
 */
function mergeRows(a: Row, b: Row, removedIds: number[]): Row {
  const keep = b.source === 'ad' && a.source !== 'ad' ? b : a;
  const drop = keep === a ? b : a;
  const dropMac = strOrNull(drop.mac_address);
  mergeInto(Number(keep.id), drop);
  removedIds.push(Number(drop.id));
  if (!strOrNull(keep.mac_address) && dropMac) {
    getDb()
      .prepare('UPDATE assets SET mac_address = ?, mac_source = ? WHERE id = ?')
      .run(dropMac, drop.mac_source ?? null, Number(keep.id));
  }
  return getDb().prepare('SELECT * FROM assets WHERE id = ?').get(Number(keep.id)) ?? keep;
}

/** Copy the other row's attributes into the target where the target has none, re-point references, delete it. */
function mergeInto(targetId: number, pending: Row): void {
  const db = getDb();
  const pendingId = Number(pending.id);
  db.prepare(
    `UPDATE assets SET
        category_id = COALESCE(category_id, ?),
        branch_id = COALESCE(branch_id, ?),
        location_id = COALESCE(location_id, ?),
        hostname = COALESCE(hostname, ?),
        os_version = COALESCE(os_version, ?)
      WHERE id = ?`,
  ).run(
    pending.category_id ?? null,
    pending.branch_id ?? null,
    pending.location_id ?? null,
    pending.hostname ?? null,
    pending.os_version ?? null,
    targetId,
  );
  db.prepare('UPDATE findings SET asset_id = ? WHERE asset_id = ?').run(targetId, pendingId);
  db.prepare('UPDATE assessment_results SET asset_id = ? WHERE asset_id = ?').run(targetId, pendingId);
  db.prepare('DELETE FROM assets WHERE id = ?').run(pendingId);
}

/** Look up which inventory row a scanned host belongs to, without changing anything. */
export function matchInventory(host: { ipv4: string; mac: string | null }): { id: number; source: AssetSource } | null {
  const row = (host.mac ? findByMac(host.mac) : undefined) ?? findPendingByIp(host.ipv4) ??
    (host.mac ? undefined : findAnyByIp(host.ipv4));
  return row ? { id: Number(row.id), source: row.source === 'ad' ? 'ad' : 'network' } : null;
}

/**
 * Apply one seen host to the inventory. Existing rows go online with the new IP and last-seen time;
 * a pending row gains its MAC (merging into an existing MAC row if needed).
 * New rows are only inserted when `addNew` is true. Returns the affected asset id, or null.
 */
function applySeenHost(
  host: SeenHost,
  addNew: boolean,
  matcher: SubnetMatcher,
  now: string,
  removedIds: number[],
): number | null {
  const db = getDb();
  const mac = normalizeMac(host.mac);
  let row: Row | undefined;

  if (mac) {
    row = findByMac(mac);
    const pending = findPendingByIp(host.ipv4);
    if (row && pending && Number(pending.id) !== Number(row.id)) {
      row = mergeRows(row, pending, removedIds);
    } else if (!row && pending) {
      db.prepare('UPDATE assets SET mac_address = ?, mac_source = ? WHERE id = ?').run(
        mac,
        host.macSource,
        Number(pending.id),
      );
      row = { ...pending, mac_address: mac };
    }
  } else {
    row = findPendingByIp(host.ipv4) ?? findAnyByIp(host.ipv4);
  }

  const place = matcher(host.ipv4);
  if (!row) {
    if (!addNew) {
      return null;
    }
    const identity = identify(mac, host.hostname, host.ttl);
    return db
      .prepare(
        `INSERT INTO assets
           (mac_address, mac_source, mac_randomized, vendor, ipv4, hostname, suggested_category_id,
            suggestion_reason, branch_id, location_id, status, ttl, first_seen_at, last_seen_at,
            created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'online', ?, ?, ?, ?, ?)`,
      )
      .run(
        mac,
        mac ? host.macSource : null,
        identity.macRandomized ? 1 : 0,
        identity.vendor,
        host.ipv4,
        host.hostname,
        identity.suggestedCategoryId,
        identity.suggestionReason,
        place?.branchId ?? null,
        place?.defaultLocationId ?? null,
        host.ttl,
        now,
        now,
        now,
        now,
      ).lastInsertRowid;
  }

  const id = Number(row.id);
  const hostname = strOrNull(row.hostname) ?? host.hostname;
  const ttl = host.ttl ?? numOrNull(row.ttl);
  const rowMac = strOrNull(row.mac_address);
  const identity = identify(rowMac, hostname, ttl);
  const branchId = numOrNull(row.branch_id) ?? place?.branchId ?? null;
  const locationId =
    numOrNull(row.location_id) ??
    (numOrNull(row.branch_id) === null && place ? place.defaultLocationId : null);
  db.prepare(
    `UPDATE assets SET ipv4 = ?, hostname = ?, ttl = ?, vendor = COALESCE(?, vendor), mac_randomized = ?,
            suggested_category_id = ?, suggestion_reason = ?, branch_id = ?, location_id = ?,
            status = 'online', first_seen_at = COALESCE(first_seen_at, ?), last_seen_at = ?, updated_at = ?
      WHERE id = ?`,
  ).run(
    host.ipv4,
    hostname,
    ttl,
    identity.vendor,
    identity.macRandomized ? 1 : 0,
    identity.suggestedCategoryId,
    identity.suggestionReason,
    branchId,
    locationId,
    now,
    now,
    now,
    id,
  );
  return id;
}

export type ReconcileResult = { touchedIds: number[]; removedIds: number[]; added: number };

/**
 * Reconcile scan results with the inventory in one transaction.
 * `scannedIps` (when given) is the full set of addresses the scan covered: inventory assets on
 * those addresses that were not seen become offline. Assets outside the range are untouched.
 */
export function reconcileScan(
  hosts: SeenHost[],
  options: { addNew: boolean; scannedIps: Set<string> | null; matcher: SubnetMatcher },
): ReconcileResult {
  const db = getDb();
  const run = db.transaction(() => {
    const now = new Date().toISOString();
    const touched = new Set<number>();
    const removedIds: number[] = [];
    const before = Number(db.prepare('SELECT COUNT(*) AS n FROM assets').get()?.n ?? 0);
    for (const host of hosts) {
      const id = applySeenHost(host, options.addNew, options.matcher, now, removedIds);
      if (id !== null) {
        touched.add(id);
      }
    }
    if (options.scannedIps) {
      const online = db.prepare(`SELECT id, ipv4 FROM assets WHERE status = 'online'`).all();
      const goOffline = db.prepare(`UPDATE assets SET status = 'offline', updated_at = ? WHERE id = ?`);
      for (const row of online) {
        const id = Number(row.id);
        if (!touched.has(id) && row.ipv4 && options.scannedIps.has(String(row.ipv4))) {
          goOffline.run(now, id);
          touched.add(id);
        }
      }
    }
    const after = Number(db.prepare('SELECT COUNT(*) AS n FROM assets').get()?.n ?? 0);
    return {
      touchedIds: [...touched].filter((id) => !removedIds.includes(id)),
      removedIds,
      added: Math.max(0, after - before + removedIds.length),
    };
  });
  return run(undefined);
}

/** Set online/offline from a status refresh. Returns ids whose row changed. */
export function setStatuses(results: Array<{ id: number; online: boolean }>): number[] {
  const db = getDb();
  const run = db.transaction(() => {
    const now = new Date().toISOString();
    const online = db.prepare(
      `UPDATE assets SET status = 'online', last_seen_at = ?, first_seen_at = COALESCE(first_seen_at, ?),
              updated_at = ? WHERE id = ?`,
    );
    const offline = db.prepare(`UPDATE assets SET status = 'offline', updated_at = ? WHERE id = ?`);
    for (const result of results) {
      if (result.online) {
        online.run(now, now, now, result.id);
      } else {
        offline.run(now, result.id);
      }
    }
    return results.map((result) => result.id);
  });
  return run(undefined);
}

// ---------- MAC from other sources (WinRM, manual) ----------

/**
 * Give an asset a MAC. If another row already owns that MAC, this (pending) row is merged into it.
 * Returns the id that now holds the MAC and any removed id.
 */
export function attachMac(
  id: number,
  rawMac: string,
  source: MacSource,
): { error: string } | { id: number; removedId: number | null } {
  const mac = normalizeMac(rawMac);
  if (!mac) {
    return { error: 'Enter a valid MAC address, e.g. AA:BB:CC:DD:EE:FF.' };
  }
  const db = getDb();
  const run = db.transaction(() => {
    const row = db.prepare('SELECT * FROM assets WHERE id = ?').get(id);
    if (!row) {
      return { error: 'Asset not found.' };
    }
    if (strOrNull(row.mac_address) === mac) {
      return { id, removedId: null };
    }
    const owner = findByMac(mac);
    if (owner && Number(owner.id) !== id) {
      if (row.mac_address) {
        return { error: `That MAC already belongs to asset ${String(owner.ipv4 ?? owner.id)}.` };
      }
      const removed: number[] = [];
      const kept = mergeRows(owner, row, removed);
      return { id: Number(kept.id), removedId: removed[0] ?? null };
    }
    const identity = identify(mac, strOrNull(row.hostname), numOrNull(row.ttl));
    db.prepare(
      `UPDATE assets SET mac_address = ?, mac_source = ?, mac_randomized = ?, vendor = ?,
              suggested_category_id = ?, suggestion_reason = ?, updated_at = ? WHERE id = ?`,
    ).run(
      mac,
      source,
      identity.macRandomized ? 1 : 0,
      identity.vendor,
      identity.suggestedCategoryId,
      identity.suggestionReason,
      new Date().toISOString(),
      id,
    );
    return { id, removedId: null };
  });
  return run(undefined);
}

// ---------- edits ----------

export function bulkUpdate(input: AssetBulkUpdate): { error: string } | { ids: number[] } {
  const db = getDb();
  let locationBranch: number | null = null;
  if (input.locationId !== undefined && input.locationId !== null) {
    const location = db.prepare('SELECT branch_id FROM locations WHERE id = ?').get(input.locationId);
    if (!location) {
      return { error: 'Location not found.' };
    }
    locationBranch = Number(location.branch_id);
  }
  if (input.branchId !== undefined && input.branchId !== null) {
    if (!db.prepare('SELECT id FROM branches WHERE id = ?').get(input.branchId)) {
      return { error: 'Branch not found.' };
    }
  }
  if (input.categoryId !== undefined && input.categoryId !== null) {
    if (!db.prepare('SELECT id FROM categories WHERE id = ?').get(input.categoryId)) {
      return { error: 'Device type not found.' };
    }
  }
  const run = db.transaction(() => {
    const now = new Date().toISOString();
    for (const id of input.ids) {
      if (input.acceptSuggestion) {
        db.prepare(
          `UPDATE assets SET category_id = suggested_category_id, updated_at = ?
            WHERE id = ? AND suggested_category_id IS NOT NULL`,
        ).run(now, id);
      }
      if (input.categoryId !== undefined) {
        db.prepare('UPDATE assets SET category_id = ?, updated_at = ? WHERE id = ?').run(input.categoryId, now, id);
      }
      if (input.branchId !== undefined) {
        db.prepare(
          `UPDATE assets SET branch_id = ?,
                  location_id = CASE WHEN location_id IN (SELECT id FROM locations WHERE branch_id = ?)
                                     THEN location_id ELSE NULL END,
                  updated_at = ? WHERE id = ?`,
        ).run(input.branchId, input.branchId ?? -1, now, id);
      }
      if (input.locationId !== undefined) {
        if (input.locationId === null) {
          db.prepare('UPDATE assets SET location_id = NULL, updated_at = ? WHERE id = ?').run(now, id);
        } else {
          db.prepare('UPDATE assets SET location_id = ?, branch_id = ?, updated_at = ? WHERE id = ?').run(
            input.locationId,
            locationBranch,
            now,
            id,
          );
        }
      }
    }
    return { ids: input.ids };
  });
  return run(undefined);
}

export function deleteAssets(ids: number[]): number {
  const db = getDb();
  const run = db.transaction((values: number[]) => {
    let count = 0;
    for (const id of values) {
      db.prepare('UPDATE findings SET asset_id = NULL WHERE asset_id = ?').run(id);
      db.prepare('UPDATE assessment_results SET asset_id = NULL WHERE asset_id = ?').run(id);
      count += db.prepare('DELETE FROM assets WHERE id = ?').run(id).changes;
    }
    return count;
  });
  return run(ids);
}

/** Re-run identification rules on every asset (after rules change). Returns changed ids. */
export function reidentifyAll(): number[] {
  invalidateRuleCache();
  const db = getDb();
  const run = db.transaction(() => {
    const changed: number[] = [];
    const update = db.prepare(
      'UPDATE assets SET suggested_category_id = ?, suggestion_reason = ? WHERE id = ?',
    );
    for (const row of db
      .prepare('SELECT id, mac_address, hostname, ttl, suggested_category_id, suggestion_reason FROM assets')
      .all()) {
      const identity = identify(strOrNull(row.mac_address), strOrNull(row.hostname), numOrNull(row.ttl));
      if (
        identity.suggestedCategoryId !== numOrNull(row.suggested_category_id) ||
        identity.suggestionReason !== strOrNull(row.suggestion_reason)
      ) {
        update.run(identity.suggestedCategoryId, identity.suggestionReason, Number(row.id));
        changed.push(Number(row.id));
      }
    }
    return changed;
  });
  return run(undefined);
}

// ---------- Active Directory ----------

export type AdObservation = {
  computer: AdComputer;
  /** Invoke-Command result, or null when WinRM did not answer. */
  details: WindowsDetails | null;
  /** Ping answered (only checked when WinRM did not). */
  pingLive: boolean;
};

export type AdApplyResult = ReconcileResult & { online: number; offline: number; unassigned: number };

function categoryIdByName(name: string | null): number | null {
  if (!name) {
    return null;
  }
  const row = getDb().prepare('SELECT id FROM categories WHERE name = ?').get(name);
  return row ? Number(row.id) : null;
}

/**
 * Upsert AD computers, keyed by AD GUID. A network-scanned row with the same MAC (or, with no MAC,
 * the same IP) is merged into the AD row so a device never appears twice.
 */
export function applyAdComputers(observations: AdObservation[], matcher: SubnetMatcher): AdApplyResult {
  const db = getDb();
  const run = db.transaction(() => {
    const now = new Date().toISOString();
    const touched = new Set<number>();
    const removedIds: number[] = [];
    let added = 0;
    let online = 0;
    let unassigned = 0;

    for (const { computer, details, pingLive } of observations) {
      const primaryNic = details
        ? details.nics.find((nic) => nic.mac === pickPrimaryMac(details.nics, computer.ipv4))
        : undefined;
      const mac = normalizeMac(primaryNic?.mac ?? null);
      const ipv4 = (computer.ipv4 && primaryNic?.ips.includes(computer.ipv4) ? computer.ipv4 : null) ??
        primaryNic?.ips[0] ?? computer.ipv4;

      let row: Row | undefined = db.prepare('SELECT * FROM assets WHERE ad_guid = ?').get(computer.guid);
      if (!row) {
        const candidate =
          (mac ? findByMac(mac) : undefined) ??
          (ipv4
            ? db
                .prepare(
                  `SELECT * FROM assets WHERE source = 'network' AND mac_address IS NULL AND ipv4 = ?
                    ORDER BY id LIMIT 1`,
                )
                .get(ipv4)
            : undefined);
        if (candidate && candidate.source !== 'ad') {
          db.prepare(`UPDATE assets SET source = 'ad', ad_guid = ? WHERE id = ?`).run(computer.guid, Number(candidate.id));
          row = { ...candidate, source: 'ad', ad_guid: computer.guid };
        } else {
          const id = db
            .prepare(
              `INSERT INTO assets (source, ad_guid, ad_name, ipv4, hostname, status, created_at, updated_at)
               VALUES ('ad', ?, ?, ?, ?, 'offline', ?, ?)`,
            )
            .run(computer.guid, computer.name, ipv4, computer.name, now, now).lastInsertRowid;
          row = db.prepare('SELECT * FROM assets WHERE id = ?').get(id);
          added += 1;
        }
      }
      if (!row) {
        continue;
      }
      let id = Number(row.id);

      if (mac && strOrNull(row.mac_address) !== mac) {
        const owner = findByMac(mac);
        if (owner && Number(owner.id) !== id) {
          row = mergeRows(row, owner, removedIds);
          id = Number(row.id);
        }
        db.prepare(`UPDATE assets SET mac_address = ?, mac_source = 'winrm' WHERE id = ?`).run(mac, id);
      }

      const isOnline = details !== null || pingLive;
      if (isOnline) {
        online += 1;
      }
      const os = details?.os ?? strOrNull(row.os_version) ?? computer.operatingSystem;
      const typeName = details ? windowsDeviceType(details.chassis, details.os) : windowsDeviceType([], computer.operatingSystem);
      const suggestedId = categoryIdByName(typeName);
      const reason = details
        ? `${chassisLabel(details.chassis) ?? 'Windows'} from WinRM${details.model ? ` (${details.model})` : ''}`
        : 'Windows computer in Active Directory';
      const fallback = identify(mac ?? strOrNull(row.mac_address), computer.name, null);
      const place = ipv4 ? matcher(ipv4) : null;
      const hadBranch = numOrNull(row.branch_id) !== null;
      const branchId = numOrNull(row.branch_id) ?? place?.branchId ?? null;
      const locationId = numOrNull(row.location_id) ?? (!hadBranch && place ? place.defaultLocationId : null);
      if (branchId === null) {
        unassigned += 1;
      }

      db.prepare(
        `UPDATE assets SET
            source = 'ad', ad_name = ?, ad_last_logon = ?, ipv4 = COALESCE(?, ipv4),
            hostname = COALESCE(hostname, ?), os_version = ?,
            manufacturer = COALESCE(?, manufacturer), model = COALESCE(?, model),
            serial_number = COALESCE(?, serial_number), chassis = COALESCE(?, chassis),
            vendor = COALESCE(?, vendor), mac_randomized = ?,
            suggested_category_id = ?, suggestion_reason = ?,
            winrm_ok = ?, status = ?, branch_id = ?, location_id = ?,
            first_seen_at = CASE WHEN ? THEN COALESCE(first_seen_at, ?) ELSE first_seen_at END,
            last_seen_at = CASE WHEN ? THEN ? ELSE last_seen_at END,
            updated_at = ?
          WHERE id = ?`,
      ).run(
        computer.name,
        computer.lastLogon,
        ipv4,
        computer.name,
        os,
        details?.manufacturer ?? null,
        details?.model ?? null,
        details?.serial ?? null,
        details ? chassisLabel(details.chassis) : null,
        fallback.vendor,
        fallback.macRandomized ? 1 : 0,
        suggestedId ?? fallback.suggestedCategoryId,
        suggestedId ? reason : fallback.suggestionReason,
        details ? 1 : 0,
        isOnline ? 'online' : 'offline',
        branchId,
        locationId,
        isOnline ? 1 : 0,
        now,
        isOnline ? 1 : 0,
        now,
        now,
        id,
      );
      touched.add(id);
    }

    return {
      touchedIds: [...touched].filter((id) => !removedIds.includes(id)),
      removedIds,
      added,
      online,
      offline: observations.length - online,
      unassigned,
    };
  });
  return run(undefined);
}

/** AD assets whose computer account was not returned (inactive > 30 days or removed) go offline. */
export function markMissingAdOffline(seenGuids: Set<string>): number[] {
  const db = getDb();
  const run = db.transaction(() => {
    const now = new Date().toISOString();
    const changed: number[] = [];
    for (const row of db.prepare(`SELECT id, ad_guid FROM assets WHERE source = 'ad' AND status = 'online'`).all()) {
      if (!seenGuids.has(String(row.ad_guid))) {
        db.prepare(`UPDATE assets SET status = 'offline', updated_at = ? WHERE id = ?`).run(now, Number(row.id));
        changed.push(Number(row.id));
      }
    }
    return changed;
  });
  return run(undefined);
}

/**
 * Save a WinRM re-check for one asset. With details: online, WinRM OK, OS/hardware/MAC saved.
 * Without: WinRM marked down; other data is kept. Returns the id holding the data (after any merge).
 */
export function applyWindowsDetails(
  id: number,
  details: WindowsDetails | null,
): { id: number; removedId: number | null } {
  const db = getDb();
  const now = new Date().toISOString();
  if (!details) {
    db.prepare('UPDATE assets SET winrm_ok = 0, updated_at = ? WHERE id = ?').run(now, id);
    return { id, removedId: null };
  }
  const row = db.prepare('SELECT * FROM assets WHERE id = ?').get(id);
  if (!row) {
    return { id, removedId: null };
  }
  let holder = id;
  let removedId: number | null = null;
  const mac = normalizeMac(pickPrimaryMac(details.nics, strOrNull(row.ipv4)));
  if (mac && strOrNull(row.mac_address) !== mac) {
    const attached = attachMac(id, mac, 'winrm');
    if (!('error' in attached)) {
      holder = attached.id;
      removedId = attached.removedId;
    }
  }
  const typeId = categoryIdByName(windowsDeviceType(details.chassis, details.os));
  db.prepare(
    `UPDATE assets SET winrm_ok = 1, os_version = COALESCE(?, os_version),
            manufacturer = COALESCE(?, manufacturer), model = COALESCE(?, model),
            serial_number = COALESCE(?, serial_number), chassis = COALESCE(?, chassis),
            hostname = COALESCE(hostname, ?),
            suggested_category_id = COALESCE(?, suggested_category_id),
            suggestion_reason = CASE WHEN ? IS NULL THEN suggestion_reason ELSE ? END,
            status = 'online', first_seen_at = COALESCE(first_seen_at, ?), last_seen_at = ?, updated_at = ?
      WHERE id = ?`,
  ).run(
    details.os,
    details.manufacturer,
    details.model,
    details.serial,
    chassisLabel(details.chassis),
    details.computerName,
    typeId,
    typeId,
    `${chassisLabel(details.chassis) ?? 'Windows'} from WinRM${details.model ? ` (${details.model})` : ''}`,
    now,
    now,
    now,
    holder,
  );
  return { id: holder, removedId };
}
