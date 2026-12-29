import type { AppDatabase } from './client';
import { addMissingColumns } from './add-missing-columns';

/**
 * Adds what a report of a past assessment needs: the severity of each check, and how many checks
 * of each control were left out because of the chosen check types.
 */
export function migrateReportColumns(db: AppDatabase): void {
  addMissingColumns(db, 'assessment_results', {
    severity: `TEXT CHECK (severity IN ('critical', 'high', 'medium', 'low'))`,
  });
  addMissingColumns(db, 'assessment_controls', { checks_left_out: 'INTEGER' });
  // Earlier assessments did not record it, so use the severity the check has now.
  db.exec(`
    UPDATE assessment_results
       SET severity = (SELECT severity FROM assessment_scripts WHERE id = script_id)
     WHERE severity IS NULL AND script_id IS NOT NULL;
  `);
}
