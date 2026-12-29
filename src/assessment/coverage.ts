import { getDb } from '../db/client';

/**
 * Lists the checks to do: every enabled check that applies to each device in the assessment,
 * if it is one of the check types chosen for that assessment.
 * A recheck of failed checks lists only those whose current result is Fail.
 */
export function addChecks(assessmentId: number, controlId: number | null = null): void {
  getDb()
    .prepare(
      `INSERT OR IGNORE INTO assessment_results
         (assessment_device_id, script_id, control_code, control_title, check_name, method,
          instructions, severity)
       SELECT d.id, s.id, c.code, c.title, s.name, s.runner, s.description, s.severity
         FROM assessments a
         JOIN assessment_devices d ON d.assessment_id = a.id
         JOIN applicable_checks ac ON ac.asset_id = d.asset_id
         JOIN assessment_scripts s ON s.id = ac.script_id AND s.enabled = 1
         JOIN adhics_controls c ON c.id = s.control_id
         LEFT JOIN current_results cur ON cur.script_id = s.id AND cur.asset_id = d.asset_id
        WHERE a.id = ?
          AND INSTR(a.methods, s.runner) > 0
          AND (a.scope = 'all' OR cur.result = 'fail')
          AND (? IS NULL OR c.id = ?)`,
    )
    .run(assessmentId, controlId, controlId);
}

/**
 * Copies the controls an assessment covers, so later setup changes do not alter it.
 * A one-device recheck covers only technical controls.
 */
export function recordControls(assessmentId: number): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO assessment_controls
       (assessment_id, control_id, code, title, category, technical, needs_evidence,
        not_applicable_reason, not_applicable_by, not_applicable_at)
     SELECT a.id, c.id, c.code, c.title, c.category, c.technical, c.needs_evidence,
            c.not_applicable_reason, c.not_applicable_by, c.not_applicable_at
       FROM assessments a
       JOIN scoped_controls c ON a.type = 'full' OR c.technical = 1
      WHERE a.id = ?`,
  ).run(assessmentId);
  db.prepare(
    `UPDATE assessments SET level = (SELECT value FROM app_meta WHERE key = 'adhics_level')
      WHERE id = ?`,
  ).run(assessmentId);
}

/**
 * Counts the checks each control missed because their type was not chosen. Call when finishing,
 * so a report does not show a control as Compliant when only part of it was checked.
 */
export function recordChecksLeftOut(assessmentId: number): void {
  getDb()
    .prepare(
      `UPDATE assessment_controls AS c
          SET checks_left_out = (
            SELECT COUNT(*) FROM assessments a
              JOIN assessment_devices d ON d.assessment_id = a.id
              JOIN applicable_checks ac ON ac.asset_id = d.asset_id
              JOIN assessment_scripts s ON s.id = ac.script_id AND s.enabled = 1
             WHERE a.id = c.assessment_id AND s.control_id = c.control_id
               AND INSTR(a.methods, s.runner) = 0)
        WHERE c.assessment_id = ?`,
    )
    .run(assessmentId);
}

/** Assessments started before this copy existed, and still in progress, get one now. */
export function recordControlsForOpenAssessments(): void {
  getDb()
    .prepare('SELECT id FROM assessments WHERE finished_at IS NULL AND level IS NULL')
    .all()
    .forEach((row) => recordControls(Number(row.id)));
}

/**
 * Updates assessments in progress after a control is marked Not applicable, or unmarked.
 * Marking removes the control's checks from them, and unmarking adds the checks back empty.
 */
export function updateOpenAssessments(controlId: number, applies: boolean): void {
  const db = getDb();
  const open = db
    .prepare(
      `SELECT a.id FROM assessments a
         JOIN assessment_controls c ON c.assessment_id = a.id
        WHERE a.finished_at IS NULL AND c.control_id = ?`,
    )
    .all(controlId);
  for (const row of open) {
    const assessmentId = Number(row.id);
    db.prepare(
      `UPDATE assessment_controls
          SET (not_applicable_reason, not_applicable_by, not_applicable_at) =
              (SELECT not_applicable_reason, not_applicable_by, not_applicable_at
                 FROM adhics_controls WHERE id = control_id)
        WHERE assessment_id = ? AND control_id = ?`,
    ).run(assessmentId, controlId);
    if (applies) {
      addChecks(assessmentId, controlId);
    } else {
      db.prepare(
        `DELETE FROM assessment_results
          WHERE assessment_device_id IN (SELECT id FROM assessment_devices WHERE assessment_id = ?)
            AND script_id IN (SELECT id FROM assessment_scripts WHERE control_id = ?)`,
      ).run(assessmentId, controlId);
    }
  }
}
