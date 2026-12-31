import { getFacilityLevel } from '../adhics/control-settings';
import { getAssessment, listCurrentNotApplicable } from '../assessment/repository';
import { getDb } from '../db/client';
import type { FindingSeverity } from '../shared/adhics-types';
import type { CheckResult, ResultSource } from '../shared/assessment-types';
import { ALL_METHODS } from '../shared/assessment-types';
import type {
  CheckedDevice,
  ComplianceScores,
  ComplianceState,
  ComplianceSummary,
  DeviceCheck,
  RatedControl,
} from '../shared/compliance-types';
import type { ReviewResult } from '../shared/evidence-types';
import { rateControl } from './rate-control';

type Row = Record<string, unknown>;

function text(value: unknown): string | null {
  return value === null || value === undefined ? null : String(value);
}

/** Every device, with each check that applies to it and its newest Pass or Fail. */
function listCurrentDevices(): CheckedDevice[] {
  const checks = new Map<number, DeviceCheck[]>();
  const rows = getDb()
    .prepare(
      `SELECT ac.asset_id, c.code, c.title, s.name, s.severity, cur.result, cur.recorded_at, r.source
         FROM applicable_checks ac
         JOIN assessment_scripts s ON s.id = ac.script_id AND s.enabled = 1
         JOIN adhics_controls c ON c.id = s.control_id
         LEFT JOIN current_results cur
           ON cur.script_id = ac.script_id AND cur.asset_id = ac.asset_id
         LEFT JOIN assessment_results r ON r.id = cur.id
        ORDER BY c.id, s.name`,
    )
    .all();
  for (const row of rows) {
    const assetId = Number(row.asset_id);
    const check: DeviceCheck = {
      controlCode: String(row.code),
      controlTitle: String(row.title),
      checkName: String(row.name),
      severity: row.severity as FindingSeverity,
      result: row.result as CheckResult | null,
      recordedAt: text(row.recorded_at),
      source: row.source as ResultSource | null,
    };
    checks.set(assetId, [...(checks.get(assetId) ?? []), check]);
  }
  return getDb()
    .prepare(
      `SELECT a.id, COALESCE(a.name, a.hostname) AS hostname, a.ipv4, t.name AS category_name, l.full_name AS location_name
         FROM assets a
         LEFT JOIN categories t ON t.id = a.category_id
         LEFT JOIN location_names l ON l.id = a.location_id
        ORDER BY hostname, a.ipv4`,
    )
    .all()
    .map((row) => ({
      id: Number(row.id),
      hostname: text(row.hostname),
      ipv4: String(row.ipv4),
      categoryName: text(row.category_name),
      locationName: text(row.location_name),
      notCheckedReason: null,
      checks: checks.get(Number(row.id)) ?? [],
    }));
}

/** Rates controls from rows with their settings and `review_result`. */
function rateControls(rows: Row[], devices: CheckedDevice[]): RatedControl[] {
  const results = new Map<string, (CheckResult | null)[]>();
  for (const check of devices.flatMap((device) => device.checks)) {
    const list = results.get(check.controlCode) ?? [];
    list.push(check.result);
    results.set(check.controlCode, list);
  }
  return rows.map((row) => {
    const code = String(row.code);
    const technical = Number(row.technical) === 1;
    const outcome = rateControl({
      technical,
      needsEvidence: Number(row.needs_evidence) === 1,
      checks: results.get(code) ?? [],
      checksLeftOut: Number(row.checks_left_out) > 0,
      review: row.review_result as ReviewResult | null,
      reviewByAi: Number(row.review_by_ai) === 1,
    });
    return { code, title: String(row.title), technical, ...outcome };
  });
}

export function getCurrentState(): ComplianceState {
  const devices = listCurrentDevices();
  const controls = getDb()
    .prepare(
      `SELECT c.code, c.title, c.technical, c.needs_evidence, 0 AS checks_left_out,
              r.result AS review_result, r.by_ai AS review_by_ai
         FROM applicable_controls c
         LEFT JOIN current_reviews r ON r.control_id = c.id
        ORDER BY c.id`,
    )
    .all();
  return {
    level: getFacilityLevel(),
    methods: ALL_METHODS,
    devices,
    controls: rateControls(controls, devices),
    notApplicable: listCurrentNotApplicable(),
  };
}

/** The state a finished assessment recorded. Later changes do not affect it. */
export function getAssessmentState(assessmentId: number): ComplianceState {
  const { finishedAt, level, methods, devices, notApplicable } = getAssessment(assessmentId);
  if (!finishedAt) {
    throw new Error('Finish this assessment first.');
  }
  const controls = getDb()
    .prepare(
      `SELECT c.code, c.title, c.technical, c.needs_evidence, r.result AS review_result, r.by_ai AS review_by_ai,
              COALESCE(c.checks_left_out, ?) AS checks_left_out
         FROM assessment_controls c
         LEFT JOIN control_reviews r ON r.id = c.review_id
        WHERE c.assessment_id = ? AND c.not_applicable_reason IS NULL
        ORDER BY c.id`,
    )
    .all(methods.length < ALL_METHODS.length ? 1 : 0, assessmentId);
  return { level, methods, devices, controls: rateControls(controls, devices), notApplicable };
}

export function scoresOf({ devices, controls }: ComplianceState): ComplianceScores {
  const results = devices.flatMap((device) => device.checks.map((check) => check.result));
  const passed = results.filter((result) => result === 'pass').length;
  const failed = results.filter((result) => result === 'fail').length;
  const reviewed = controls.filter(
    (control) => !control.technical && control.status !== 'incomplete',
  );
  return {
    technical: { achieved: passed, total: passed + failed },
    nonTechnical: {
      achieved: reviewed.filter((control) => control.status === 'compliant').length,
      total: reviewed.length,
    },
  };
}

export function getCurrentSummary(): ComplianceSummary {
  const state = getCurrentState();
  const controls = { compliant: 0, partial: 0, not_compliant: 0, incomplete: 0 };
  for (const { status } of state.controls) {
    controls[status] += 1;
  }
  return { scores: scoresOf(state), controls };
}
