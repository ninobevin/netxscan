import { BASIC_CHECKS } from '../adhics/basic-checks';
import type { AppDatabase } from './client';

const TIMEOUT_SEC = 60;

/**
 * Adds the basic checks once, so a check that someone deletes or edits stays that way.
 * A check is skipped when its control is missing or non-technical, or already has a check with
 * the same name.
 */
export function addBasicChecks(db: AppDatabase): void {
  if (db.prepare(`SELECT 1 FROM app_meta WHERE key = 'basic_checks_added'`).get()) {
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
    for (const check of BASIC_CHECKS) {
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
    db.exec(`INSERT INTO app_meta (key, value) VALUES ('basic_checks_added', '1');`);
  });
  add(undefined);
}
