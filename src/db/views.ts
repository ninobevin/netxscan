import type { AppDatabase } from './client';

const VIEWS = [
  'current_results',
  'applicable_checks',
  'applicable_controls',
  'scoped_controls',
  'location_names',
  'current_documents',
];

/** Drop the views before changing tables, because SQLite refuses to alter a table they use. */
export function dropViews(db: AppDatabase): void {
  db.exec(VIEWS.map((name) => `DROP VIEW IF EXISTS ${name};`).join('\n'));
}

/**
 * The rules for what counts, each written once:
 * - location_names: each location with its branch, and the full name shown to people.
 * - current_documents: the newest version of each document that has not been removed.
 * - scoped_controls: controls in the ADHICS categories the facility uses.
 * - applicable_controls: the same, without those marked Not applicable.
 * - applicable_checks: each check paired with each device whose type it applies to.
 * - current_results: the latest Pass or Fail per check and device, from finished assessments.
 *   It is ordered by when the result was recorded, because a long full assessment can finish
 *   after a recheck that has newer results.
 */
export function createViews(db: AppDatabase): void {
  db.exec(`
    CREATE VIEW location_names AS
      SELECT l.id, l.name, l.branch_id, b.name AS branch_name, b.name || ' / ' || l.name AS full_name
        FROM locations l
        JOIN branches b ON b.id = l.branch_id;

    CREATE VIEW current_documents AS
      SELECT d.id AS document_id, d.control_id, MAX(v.id) AS version_id
        FROM control_documents d
        JOIN document_versions v ON v.document_id = d.id
       WHERE d.removed_at IS NULL
       GROUP BY d.id;

    CREATE VIEW scoped_controls AS
      SELECT * FROM adhics_controls
       WHERE CASE (SELECT value FROM app_meta WHERE key = 'adhics_level')
               WHEN 'basic' THEN category = 'basic'
               WHEN 'transitional' THEN category IN ('basic', 'transitional')
               ELSE 1
             END;

    CREATE VIEW applicable_controls AS
      SELECT * FROM scoped_controls WHERE not_applicable_reason IS NULL;

    CREATE VIEW applicable_checks AS
      SELECT s.id AS script_id, a.id AS asset_id
        FROM assessment_scripts s
        JOIN applicable_controls c ON c.id = s.control_id AND c.technical = 1
        JOIN script_device_types t ON t.script_id = s.id
        JOIN assets a ON a.category_id = t.category_id;

    CREATE VIEW current_results AS
      SELECT * FROM (
        SELECT r.id, r.script_id, d.asset_id, r.result, r.recorded_at, a.series_number,
               ROW_NUMBER() OVER (
                 PARTITION BY d.asset_id, r.script_id ORDER BY r.recorded_at DESC, r.id DESC
               ) AS position
          FROM assessment_results r
          JOIN assessment_devices d ON d.id = r.assessment_device_id
          JOIN assessments a ON a.id = d.assessment_id
         WHERE a.finished_at IS NOT NULL
           AND r.result IN ('pass', 'fail')
           AND d.asset_id IS NOT NULL
           AND r.script_id IS NOT NULL
      ) WHERE position = 1;
  `);
}
