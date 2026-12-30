import { BASIC_CHECKS } from '../adhics/basic-checks';
import type { AppDatabase } from './client';

const TIMEOUT_SEC = 60;
const VERSION = 2;

/** Version 1 did not have these device types yet. */
const NEW_DEVICE_TYPES = ['NAS', 'Other device'];

/** Version 1 also gave this check to devices that never have those services. */
const REMOTE_ACCESS_CHECK = 'No insecure remote access ports';
const NOT_FOR_REMOTE_ACCESS = ['CCTV Camera', 'Firewall', 'Biometric device'];

function addedVersion(db: AppDatabase): number {
  const row = db.prepare(`SELECT value FROM app_meta WHERE key = 'basic_checks_added'`).get();
  return Number(row?.value ?? 0);
}

/** Gives the version 1 checks that are still there the device types they have in version 2. */
function updateDeviceTypes(db: AppDatabase): void {
  const addDeviceType = db.prepare(
    `INSERT OR IGNORE INTO script_device_types (script_id, category_id)
     SELECT s.id, t.id
       FROM assessment_scripts s
       JOIN adhics_controls c ON c.id = s.control_id
       JOIN categories t ON t.name = ?
      WHERE c.code = ? AND s.name = ?`,
  );
  for (const check of BASIC_CHECKS.filter((item) => !item.addedIn)) {
    check.deviceTypes
      .filter((type) => NEW_DEVICE_TYPES.includes(type))
      .forEach((type) => addDeviceType.run(type, check.controlCode, check.name));
  }
  const removeDeviceType = db.prepare(
    `DELETE FROM script_device_types
      WHERE script_id IN (SELECT id FROM assessment_scripts WHERE name = ? AND runner = 'nmap')
        AND category_id = (SELECT id FROM categories WHERE name = ?)`,
  );
  NOT_FOR_REMOTE_ACCESS.forEach((type) => removeDeviceType.run(REMOTE_ACCESS_CHECK, type));
}

/**
 * Adds each version of the basic checks once, so a check that someone deletes or edits stays that
 * way. A check is skipped when its control is missing or non-technical, or already has a check
 * with the same name.
 */
export function addBasicChecks(db: AppDatabase): void {
  const version = addedVersion(db);
  if (version >= VERSION) {
    return;
  }
  const insertCheck = db.prepare(
    `INSERT INTO assessment_scripts
       (control_id, name, description, runner, severity, enabled, timeout_sec, body)
     SELECT c.id, ?, ?, ?, ?, 1, ?, ?
       FROM adhics_controls c
      WHERE c.code = ? AND c.technical = 1
        AND NOT EXISTS (SELECT 1 FROM assessment_scripts s
                         WHERE s.control_id = c.id AND LOWER(s.name) = LOWER(?))`,
  );
  const insertDeviceType = db.prepare(
    `INSERT INTO script_device_types (script_id, category_id)
     SELECT ?, id FROM categories WHERE name = ?`,
  );
  const add = db.transaction(() => {
    if (version === 1) {
      updateDeviceTypes(db);
    }
    for (const check of BASIC_CHECKS.filter((item) => (item.addedIn ?? 1) > version)) {
      const { changes, lastInsertRowid } = insertCheck.run(
        check.name,
        check.description,
        check.runner,
        check.severity,
        TIMEOUT_SEC,
        check.body,
        check.controlCode,
        check.name,
      );
      if (changes > 0) {
        check.deviceTypes.forEach((type) => insertDeviceType.run(lastInsertRowid, type));
      }
    }
    db.prepare(
      `INSERT OR REPLACE INTO app_meta (key, value) VALUES ('basic_checks_added', ?)`,
    ).run(String(VERSION));
  });
  add(undefined);
}
