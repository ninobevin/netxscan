import type { AppDatabase } from './client';
import { addMissingColumns } from './add-missing-columns';

/** SQLite can't drop a rule such as UNIQUE or CHECK, so the table is copied without it. Ids stay the same. */
export function dropTableRule(db: AppDatabase, table: string, rule: RegExp): void {
  const sql = String(
    db.prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?`).get(table)?.sql,
  );
  if (!rule.test(sql)) {
    return;
  }
  const copy = `${table}_new`;
  const rebuild = db.transaction(
    () => {
      db.exec(sql.replace(rule, '').replace(/^CREATE TABLE\s+"?\w+"?/i, `CREATE TABLE ${copy}`));
      db.exec(`
        INSERT INTO ${copy} SELECT * FROM ${table};
        DROP TABLE ${table};
        ALTER TABLE ${copy} RENAME TO ${table};
      `);
    },
    { foreignKeys: false },
  );
  rebuild(undefined);
}

function hasColumn(db: AppDatabase, table: string, column: string): boolean {
  return db
    .prepare(`PRAGMA table_info(${table})`)
    .all()
    .some((row) => row.name === column);
}

/**
 * Lets a device be recognised by its hardware ID and MAC addresses instead of its IP address,
 * which becomes the last one it used:
 * - Two devices can have the same last IP address, and a merged device can be in one assessment
 *   twice, so those UNIQUE rules go.
 * - Earlier versions saved one MAC address per device. It becomes the first of its list.
 * - Saved scans remember which device each address was, by the rule the earlier version used.
 */
export function migrateDeviceIdentity(db: AppDatabase): void {
  dropTableRule(db, 'assets', /(?<=\bipv4 TEXT NOT NULL)\s+UNIQUE/i);
  dropTableRule(db, 'assessment_devices', /,\s*UNIQUE\s*\(assessment_id, asset_id\)/i);
  dropTableRule(db, 'scan_hosts', /,\s*UNIQUE\s*\(scan_id, ipv4\)/i);
  addMissingColumns(db, 'assets', { name: 'TEXT', hardware_id: 'TEXT' });

  const upgrade = db.transaction(() => {
    if (!hasColumn(db, 'asset_macs', 'asset_id')) {
      db.exec(`
        CREATE TABLE asset_macs (
          mac_address TEXT NOT NULL,
          asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
          PRIMARY KEY (mac_address, asset_id)
        );
        UPDATE assets SET mac_address = NULL WHERE TRIM(mac_address) = '';
        UPDATE assets SET mac_address = UPPER(REPLACE(TRIM(mac_address), '-', ':'));
        INSERT INTO asset_macs (mac_address, asset_id)
          SELECT mac_address, id FROM assets WHERE mac_address IS NOT NULL;
      `);
    }
    if (!hasColumn(db, 'scan_hosts', 'asset_id')) {
      db.exec(`
        ALTER TABLE scan_hosts
          ADD COLUMN asset_id INTEGER REFERENCES assets(id) ON DELETE SET NULL;
        UPDATE scan_hosts
           SET asset_id = (
             SELECT a.id FROM assets a
              WHERE a.ipv4 = scan_hosts.ipv4
                AND (a.mac_address IS NULL OR scan_hosts.mac_address IS NULL
                     OR a.mac_address = scan_hosts.mac_address)
           );
      `);
    }
  });
  upgrade(undefined);
}
