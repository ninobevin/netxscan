import { getDb } from '../db/client';
import type { Asset } from '../shared/asset-types';
import { getAssetById } from './repository';

function toNumber(value: boolean | null): number | null {
  return value === null ? null : Number(value);
}

function requireAsset(id: number): Asset {
  const asset = getAssetById(id);
  if (!asset) {
    throw new Error('Device not found.');
  }
  return asset;
}

/** An assessment in progress lists its devices, so none of them can go away. */
function requireNotBeingAssessed(ids: [number, number]): void {
  const row = getDb()
    .prepare(
      `SELECT a.series_number FROM assessments a
         JOIN assessment_devices d ON d.assessment_id = a.id
        WHERE a.finished_at IS NULL AND d.asset_id IN (?, ?) LIMIT 1`,
    )
    .get(...ids);
  if (row) {
    throw new Error(`${row.series_number} is in progress. Finish or discard it, then merge.`);
  }
}

/** Where both devices have a finding for a check, keeps the one of the newest result. */
function mergeFindings(keepId: number, removeId: number): void {
  const db = getDb();
  const newestResult = db.prepare(
    `SELECT asset_id FROM current_results WHERE script_id = ? AND asset_id IN (?, ?)
      ORDER BY recorded_at DESC, id DESC LIMIT 1`,
  );
  const deleteFinding = db.prepare('DELETE FROM findings WHERE script_id = ? AND asset_id = ?');
  db.prepare(
    'SELECT script_id FROM findings WHERE asset_id IN (?, ?) GROUP BY script_id HAVING COUNT(*) = 2',
  )
    .all(keepId, removeId)
    .forEach(({ script_id: scriptId }) => {
      const newest = Number(newestResult.get(scriptId, keepId, removeId)?.asset_id ?? keepId);
      deleteFinding.run(scriptId, newest === keepId ? removeId : keepId);
    });
  db.prepare('UPDATE findings SET asset_id = ? WHERE asset_id = ?').run(keepId, removeId);
}

/** Closes findings that a newer Pass, recorded on the other device, has resolved. */
function closePassedFindings(assetId: number): void {
  getDb()
    .prepare(
      `UPDATE findings SET status = 'closed'
        WHERE asset_id = ?
          AND script_id IN (SELECT script_id FROM current_results WHERE asset_id = ? AND result = 'pass')`,
    )
    .run(assetId, assetId);
}

/**
 * Joins two inventory entries of one device. The kept one gets the other's MAC addresses, scans,
 * assessments and findings, and any details it did not have.
 */
export function mergeAssets(keepId: number, removeId: number): void {
  if (keepId === removeId) {
    throw new Error('Choose two different devices.');
  }
  const keep = requireAsset(keepId);
  const remove = requireAsset(removeId);
  if (keep.hardwareId && remove.hardwareId && keep.hardwareId !== remove.hardwareId) {
    throw new Error('These are two different PCs, because their hardware IDs are not the same.');
  }
  requireNotBeingAssessed([keepId, removeId]);

  const db = getDb();
  const lastSeen = (remove.lastSeenAt ?? '') > (keep.lastSeenAt ?? '') ? remove : keep;
  const merge = db.transaction(() => {
    mergeFindings(keepId, removeId);
    for (const table of ['assessment_devices', 'scan_hosts']) {
      db.prepare(`UPDATE ${table} SET asset_id = ? WHERE asset_id = ?`).run(keepId, removeId);
    }
    closePassedFindings(keepId);
    // It did answer these scans, at the address of the other entry.
    db.prepare(
      `DELETE FROM scan_hosts
        WHERE asset_id = ? AND answered = 0
          AND scan_id IN (SELECT scan_id FROM scan_hosts WHERE asset_id = ? AND answered = 1)`,
    ).run(keepId, keepId);
    db.prepare(
      `INSERT OR IGNORE INTO asset_macs (mac_address, asset_id)
       SELECT mac_address, ? FROM asset_macs WHERE asset_id = ?`,
    ).run(keepId, removeId);
    db.prepare(
      `UPDATE assets
          SET name = ?, hostname = ?, category_id = ?, category_from_mac = ?, location_id = ?,
              os_version = ?, hardware_id = ?, winrm_ok = ?, in_domain = ?, ipv4 = ?, mac_address = ?,
              last_seen_at = ?, updated_at = ?
        WHERE id = ?`,
    ).run(
      keep.name ?? remove.name,
      keep.hostname ?? remove.hostname,
      keep.categoryId ?? remove.categoryId,
      (keep.categoryId === null ? remove : keep).categoryFromMac ? 1 : 0,
      keep.locationId ?? remove.locationId,
      keep.osVersion ?? remove.osVersion,
      keep.hardwareId ?? remove.hardwareId,
      lastSeen.winrmOk ? 1 : 0,
      toNumber(keep.inDomain ?? remove.inDomain),
      lastSeen.ipv4,
      lastSeen.macAddress ?? keep.macAddress ?? remove.macAddress,
      lastSeen.lastSeenAt,
      new Date().toISOString(),
      keepId,
    );
    db.prepare('DELETE FROM assets WHERE id = ?').run(removeId);
  });
  merge(undefined);
}
