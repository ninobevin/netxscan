import { getDb } from '../db/client';
import { serviceDependency } from '../adhics/control-details';
import { getFacilityLevel, mapNotApplicable } from '../adhics/control-settings';
import type { ControlCategory, ScriptRunner } from '../shared/adhics-types';
import type {
  AssessedNotApplicable,
  AssessmentCheck,
  AssessmentDetail,
  AssessmentDevice,
  AssessmentSummary,
  AssessmentType,
  CheckResult,
  CurrentResult,
  ManualResult,
  NotApplicableControl,
  NotCheckedReason,
  RecheckScope,
  ResultHistoryEntry,
  ReviewResult,
  StartAssessmentInput,
  StartOverview,
} from '../shared/assessment-types';
import { ALL_METHODS, NOT_CHECKED_REASON_LABELS } from '../shared/assessment-types';
import {
  countReviews,
  documentsByControl,
  findReviewAssessment,
  listControlReviews,
  recordUnreviewedDocuments,
  saveReview,
} from './control-reviews';
import { addChecks, recordControls } from './coverage';
import { applyResultToFinding } from './findings';

type Row = Record<string, unknown>;

function num(value: unknown): number {
  return Number(value);
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : String(value ?? '');
}

function textOrNull(value: unknown): string | null {
  return value === null || value === undefined ? null : str(value);
}

const SUMMARY_SELECT = `
  SELECT a.id, a.series_number, a.type, a.scope, a.started_by, a.started_at, a.finished_at,
         a.level, a.methods, COUNT(DISTINCT d.id) AS device_count,
         MIN(COALESCE(NULLIF(d.hostname, ''), d.ipv4)) AS device_label,
         COUNT(CASE WHEN r.result = 'pass' THEN 1 END) AS pass_count,
         COUNT(CASE WHEN r.result = 'fail' THEN 1 END) AS fail_count,
         COUNT(CASE WHEN r.result = 'error' THEN 1 END) AS error_count,
         COUNT(CASE WHEN r.id IS NOT NULL AND r.result IS NULL THEN 1 END) AS open_count
    FROM assessments a
    LEFT JOIN assessment_devices d ON d.assessment_id = a.id
    LEFT JOIN assessment_results r ON r.assessment_device_id = d.id
`;

function mapSummary(row: Row): AssessmentSummary {
  const type = str(row.type) as AssessmentType;
  return {
    id: num(row.id),
    seriesNumber: str(row.series_number),
    type,
    scope: str(row.scope) as RecheckScope,
    methods: str(row.methods).split(',') as ScriptRunner[],
    startedBy: str(row.started_by),
    startedAt: str(row.started_at),
    finishedAt: textOrNull(row.finished_at),
    level: textOrNull(row.level) as ControlCategory | null,
    deviceCount: num(row.device_count),
    deviceLabel: type === 'device' ? textOrNull(row.device_label) : null,
    counts: {
      pass: num(row.pass_count),
      fail: num(row.fail_count),
      error: num(row.error_count),
      notAssessed: num(row.open_count),
    },
    reviewCounts: countReviews(num(row.id)),
  };
}

export function listAssessments(): AssessmentSummary[] {
  return getDb()
    .prepare(`${SUMMARY_SELECT} GROUP BY a.id ORDER BY a.id DESC`)
    .all()
    .map(mapSummary);
}

function mapCheck(row: Row): AssessmentCheck {
  return {
    id: num(row.id),
    controlId: num(row.control_id),
    dependsOn: serviceDependency(str(row.control_code)),
    controlCode: str(row.control_code),
    controlTitle: str(row.control_title),
    checkName: str(row.check_name),
    method: textOrNull(row.method) as ScriptRunner | null,
    instructions: str(row.instructions),
    result: textOrNull(row.result) as CheckResult | null,
    summary: str(row.summary),
    recordedAt: textOrNull(row.recorded_at),
  };
}

function mapNotApplicableControls(rows: Row[]): NotApplicableControl[] {
  return rows.flatMap((row) => {
    const notApplicable = mapNotApplicable(row);
    return notApplicable
      ? [{ controlId: num(row.control_id), code: str(row.code), title: str(row.title), ...notApplicable }]
      : [];
  });
}

/** The controls marked Not applicable in an assessment, as they were when it was finished. */
export function listNotApplicable(assessmentId: number): AssessedNotApplicable[] {
  const documents = documentsByControl(assessmentId);
  const rows = getDb()
    .prepare('SELECT * FROM assessment_controls WHERE assessment_id = ? ORDER BY code')
    .all(assessmentId);
  return mapNotApplicableControls(rows).map((control) => ({
    ...control,
    documents: documents.get(control.code) ?? [],
  }));
}

/** The controls marked Not applicable now. */
export function listCurrentNotApplicable(): NotApplicableControl[] {
  return mapNotApplicableControls(
    getDb().prepare('SELECT c.*, c.id AS control_id FROM scoped_controls c ORDER BY c.code').all(),
  );
}

/** What an administrator should confirm before starting a full assessment. */
export function getStartOverview(): StartOverview {
  const devices = getDb()
    .prepare('SELECT hostname, ipv4 FROM assets WHERE category_id IS NULL ORDER BY hostname, ipv4')
    .all();
  return {
    level: getFacilityLevel(),
    notApplicable: listCurrentNotApplicable(),
    devicesWithoutType: devices.map((row) => textOrNull(row.hostname)?.trim() || str(row.ipv4)),
  };
}

export function getAssessment(id: number): AssessmentDetail {
  const db = getDb();
  const summary = db.prepare(`${SUMMARY_SELECT} WHERE a.id = ? GROUP BY a.id`).get(id);
  if (!summary) {
    throw new Error('Assessment not found.');
  }

  const checksByDevice = new Map<number, AssessmentCheck[]>();
  const checkRows = db
    .prepare(
      `SELECT r.*, c.control_id FROM assessment_results r
         JOIN assessment_devices d ON d.id = r.assessment_device_id
         LEFT JOIN assessment_controls c
           ON c.assessment_id = d.assessment_id AND c.code = r.control_code
        WHERE d.assessment_id = ?
        ORDER BY r.control_code, r.check_name`,
    )
    .all(id);
  for (const row of checkRows) {
    const deviceId = num(row.assessment_device_id);
    const checks = checksByDevice.get(deviceId) ?? [];
    checks.push(mapCheck(row));
    checksByDevice.set(deviceId, checks);
  }

  const devices: AssessmentDevice[] = db
    .prepare('SELECT * FROM assessment_devices WHERE assessment_id = ? ORDER BY hostname, ipv4')
    .all(id)
    .map((row) => ({
      id: num(row.id),
      hostname: textOrNull(row.hostname),
      ipv4: str(row.ipv4),
      categoryName: textOrNull(row.category_name),
      locationName: textOrNull(row.location_name),
      notCheckedReason: textOrNull(row.not_checked_reason) as NotCheckedReason | null,
      checks: checksByDevice.get(num(row.id)) ?? [],
    }));

  return {
    ...mapSummary(summary),
    devices,
    reviews: listControlReviews(id),
    notApplicable: listNotApplicable(id),
  };
}

/** Next number for the year, such as ASM-2026-0001. */
function nextSeriesNumber(at: Date): string {
  const prefix = `ASM-${at.getFullYear()}-`;
  const row = getDb()
    .prepare(
      `SELECT MAX(CAST(SUBSTR(series_number, ?) AS INTEGER)) AS latest
         FROM assessments WHERE series_number LIKE ?`,
    )
    .get(prefix.length + 1, `${prefix}%`);
  const next = num(row?.latest ?? 0) + 1;
  return `${prefix}${String(next).padStart(4, '0')}`;
}

function requireNoneInProgress(input: StartAssessmentInput): void {
  const db = getDb();
  const existing =
    input.type === 'full'
      ? db
          .prepare(
            `SELECT series_number FROM assessments WHERE type = 'full' AND finished_at IS NULL`,
          )
          .get()
      : db
          .prepare(
            `SELECT a.series_number FROM assessments a
               JOIN assessment_devices d ON d.assessment_id = a.id
              WHERE a.type = 'device' AND a.finished_at IS NULL AND d.asset_id = ?`,
          )
          .get(input.assetId);
  if (existing) {
    throw new Error(`${str(existing.series_number)} is still in progress. Finish or discard it first.`);
  }
}

function assetIdsFor(input: StartAssessmentInput): number[] {
  const db = getDb();
  const rows =
    input.type === 'full'
      ? db.prepare('SELECT id FROM assets').all()
      : db.prepare('SELECT id FROM assets WHERE id = ?').all(input.assetId);
  if (rows.length === 0) {
    throw new Error(
      input.type === 'full' ? 'Add devices to the inventory first.' : 'Device not found.',
    );
  }
  return rows.map((row) => num(row.id));
}

function countChecks(assessmentId: number): number {
  const row = getDb()
    .prepare(
      `SELECT COUNT(*) AS n FROM assessment_results r
         JOIN assessment_devices d ON d.id = r.assessment_device_id
        WHERE d.assessment_id = ?`,
    )
    .get(assessmentId);
  return num(row?.n);
}

/** The chosen check types, always in the same order. */
function requireMethods(chosen: ScriptRunner[] = ALL_METHODS): ScriptRunner[] {
  const methods = ALL_METHODS.filter((method) => chosen.includes(method));
  if (methods.length === 0) {
    throw new Error('Choose at least one type of check.');
  }
  return methods;
}

function noChecksMessage(input: StartAssessmentInput, methods: ScriptRunner[]): string {
  if (methods.length < ALL_METHODS.length) {
    return 'There are no checks of the chosen types to do. Choose more types of checks.';
  }
  if (input.type === 'device' && input.scope === 'failed') {
    return 'This device has no failed checks to recheck.';
  }
  return 'No checks apply to this device. Set its device type, then add checks on the Checks page.';
}

/**
 * Creates the assessment with an empty result for each check that applies to a device. Device
 * and check details are copied, so a finished assessment stays correct after they change.
 */
export function startAssessment(input: StartAssessmentInput, startedBy: string): AssessmentDetail {
  const methods = requireMethods(input.methods);
  requireNoneInProgress(input);
  const assetIds = assetIdsFor(input);
  const db = getDb();

  const create = db.transaction(() => {
    const now = new Date();
    const assessmentId = db
      .prepare(
        `INSERT INTO assessments (series_number, type, scope, methods, started_by, started_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        nextSeriesNumber(now),
        input.type,
        input.type === 'device' ? input.scope : 'all',
        methods.join(','),
        startedBy,
        now.toISOString(),
      ).lastInsertRowid;

    const addDevice = db.prepare(
      `INSERT INTO assessment_devices
         (assessment_id, asset_id, hostname, ipv4, category_name, location_name)
       SELECT ?, a.id, a.hostname, a.ipv4, c.name, l.full_name
         FROM assets a
         LEFT JOIN categories c ON c.id = a.category_id
         LEFT JOIN location_names l ON l.id = a.location_id
        WHERE a.id = ?`,
    );
    assetIds.forEach((assetId) => addDevice.run(assessmentId, assetId));
    recordControls(assessmentId);
    addChecks(assessmentId);
    // A full assessment of every type can still review documents when no device has checks.
    const checksRequired = input.type === 'device' || methods.length < ALL_METHODS.length;
    if (checksRequired && countChecks(assessmentId) === 0) {
      throw new Error(noChecksMessage(input, methods));
    }
    return assessmentId;
  });

  return getAssessment(create(undefined));
}

function requireInProgress(row: Row | undefined, missing: string): number {
  if (!row) {
    throw new Error(missing);
  }
  if (row.finished_at !== null) {
    throw new Error('This assessment is finished and cannot be changed.');
  }
  return num(row.assessment_id);
}

/** Marks a check by hand. A null result clears an earlier mark. */
export function recordManualResult(
  resultId: number,
  result: ManualResult | null,
): AssessmentDetail {
  if (result !== null && result !== 'pass' && result !== 'fail') {
    throw new Error('Result must be Pass or Fail.');
  }
  const db = getDb();
  const row = db
    .prepare(
      `SELECT a.id AS assessment_id, a.finished_at
         FROM assessment_results r
         JOIN assessment_devices d ON d.id = r.assessment_device_id
         JOIN assessments a ON a.id = d.assessment_id
        WHERE r.id = ?`,
    )
    .get(resultId);
  const assessmentId = requireInProgress(row, 'Check not found.');
  db.prepare(
    `UPDATE assessment_results
        SET result = ?, summary = '', source = 'manual', recorded_at = ?
      WHERE id = ?`,
  ).run(result, result === null ? null : new Date().toISOString(), resultId);
  return getAssessment(assessmentId);
}

/** Records an administrator's Met or Not met decision for a control. Null clears it. */
export function reviewControl(
  reviewId: number,
  input: { result: ReviewResult | null; note: string },
  username: string,
): AssessmentDetail {
  const assessmentId = requireInProgress(findReviewAssessment(reviewId), 'Control not found.');
  saveReview(reviewId, input, username);
  return getAssessment(assessmentId);
}

/** Says why the remaining checks on a device could not be done. */
export function setNotCheckedReason(
  deviceId: number,
  reason: NotCheckedReason | null,
): AssessmentDetail {
  if (reason !== null && !(reason in NOT_CHECKED_REASON_LABELS)) {
    throw new Error('Invalid reason.');
  }
  const db = getDb();
  const row = db
    .prepare(
      `SELECT a.id AS assessment_id, a.finished_at
         FROM assessment_devices d
         JOIN assessments a ON a.id = d.assessment_id
        WHERE d.id = ?`,
    )
    .get(deviceId);
  const assessmentId = requireInProgress(row, 'Device not found.');
  db.prepare('UPDATE assessment_devices SET not_checked_reason = ? WHERE id = ?').run(
    reason,
    deviceId,
  );
  return getAssessment(assessmentId);
}

function requireAssessmentInProgress(id: number): void {
  const row = getDb()
    .prepare('SELECT id AS assessment_id, finished_at FROM assessments WHERE id = ?')
    .get(id);
  requireInProgress(row, 'Assessment not found.');
}

/** Locks the assessment, then updates the findings its results changed. */
export function finishAssessment(id: number): AssessmentDetail {
  requireAssessmentInProgress(id);
  const { counts, reviewCounts } = getAssessment(id);
  if (counts.pass + counts.fail + counts.error + reviewCounts.met + reviewCounts.notMet === 0) {
    throw new Error('Mark at least one check or control before finishing.');
  }
  const db = getDb();
  const finish = db.transaction(() => {
    const now = new Date().toISOString();
    recordUnreviewedDocuments(id);
    db.prepare('UPDATE assessments SET finished_at = ? WHERE id = ?').run(now, id);
    const changed = db
      .prepare(
        `SELECT cur.script_id, cur.asset_id, cur.result, r.check_name
           FROM current_results cur
           JOIN assessment_results r ON r.id = cur.id
           JOIN assessment_devices d ON d.id = r.assessment_device_id
          WHERE d.assessment_id = ?`,
      )
      .all(id);
    for (const row of changed) {
      applyResultToFinding({
        scriptId: num(row.script_id),
        assetId: num(row.asset_id),
        title: str(row.check_name),
        result: str(row.result) as ManualResult,
        at: now,
      });
    }
  });
  finish(undefined);
  return getAssessment(id);
}

/** Deletes an assessment that was started by mistake. Finished ones are always kept. */
export function discardAssessment(id: number): AssessmentSummary[] {
  requireAssessmentInProgress(id);
  getDb().prepare('DELETE FROM assessments WHERE id = ?').run(id);
  return listAssessments();
}

export function listCurrentResults(): CurrentResult[] {
  return getDb()
    .prepare(
      `SELECT cur.asset_id, cur.script_id, cur.result, cur.recorded_at, cur.series_number,
              assets.hostname, assets.ipv4, s.name AS check_name, c.code AS control_code
         FROM current_results cur
         JOIN applicable_checks ac
           ON ac.script_id = cur.script_id AND ac.asset_id = cur.asset_id
         JOIN assets ON assets.id = cur.asset_id
         JOIN assessment_scripts s ON s.id = cur.script_id
         JOIN adhics_controls c ON c.id = s.control_id
        ORDER BY assets.hostname, assets.ipv4, c.code, s.name`,
    )
    .all()
    .map((row) => ({
      assetId: num(row.asset_id),
      scriptId: num(row.script_id),
      hostname: textOrNull(row.hostname),
      ipv4: str(row.ipv4),
      controlCode: str(row.control_code),
      checkName: str(row.check_name),
      result: str(row.result) as ManualResult,
      recordedAt: str(row.recorded_at),
      seriesNumber: str(row.series_number),
    }));
}

export function listResultHistory(assetId: number, scriptId: number): ResultHistoryEntry[] {
  return getDb()
    .prepare(
      `SELECT r.id, r.result, r.recorded_at, a.series_number, a.type
         FROM assessment_results r
         JOIN assessment_devices d ON d.id = r.assessment_device_id
         JOIN assessments a ON a.id = d.assessment_id
        WHERE a.finished_at IS NOT NULL AND r.result IS NOT NULL
          AND d.asset_id = ? AND r.script_id = ?
        ORDER BY r.recorded_at DESC, r.id DESC`,
    )
    .all(assetId, scriptId)
    .map((row) => ({
      id: num(row.id),
      seriesNumber: str(row.series_number),
      type: str(row.type) as AssessmentType,
      result: str(row.result) as CheckResult,
      recordedAt: str(row.recorded_at),
    }));
}

function requireNotInProgress(column: 'd.asset_id' | 'r.script_id', id: number, item: string): void {
  const row = getDb()
    .prepare(
      `SELECT a.series_number FROM assessments a
         JOIN assessment_devices d ON d.assessment_id = a.id
         JOIN assessment_results r ON r.assessment_device_id = d.id
        WHERE a.finished_at IS NULL AND ${column} = ? LIMIT 1`,
    )
    .get(id);
  if (row) {
    throw new Error(
      `This ${item} is part of ${str(row.series_number)}, which is in progress. Finish or discard it first.`,
    );
  }
}

/** Call before deleting a device, so an assessment in progress does not lose it. */
export function requireAssetNotInProgress(assetId: number): void {
  requireNotInProgress('d.asset_id', assetId, 'device');
}

/** Call before deleting a script, so an assessment in progress does not lose it. */
export function requireScriptNotInProgress(scriptId: number): void {
  requireNotInProgress('r.script_id', scriptId, 'script');
}
