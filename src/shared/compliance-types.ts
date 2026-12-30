import type { ControlCategory, FindingSeverity, ScriptRunner } from './adhics-types';
import type {
  AssessmentType,
  CheckResult,
  NotApplicableControl,
  NotCheckedReason,
  ResultCounts,
  ResultSource,
} from './assessment-types';

/** The overall result of a control, from its checks, its documents or both. */
export type ControlStatus = 'not_compliant' | 'partial' | 'incomplete' | 'compliant';

export const CONTROL_STATUS_LABELS: Record<ControlStatus, string> = {
  not_compliant: 'Not compliant',
  partial: 'Partially compliant',
  incomplete: 'Not fully assessed',
  compliant: 'Compliant',
};

/** `reason` says why it is not Compliant. It is empty when it is. */
export type ControlOutcome = { status: ControlStatus; reason: string };

export type RatedControl = ControlOutcome & { code: string; title: string; technical: boolean };

export type DeviceCheck = {
  controlCode: string;
  controlTitle: string;
  checkName: string;
  /** Null in assessments from before severity was recorded, if the check was deleted. */
  severity: FindingSeverity | null;
  result: CheckResult | null;
  recordedAt: string | null;
  /** Null when there is no result. */
  source: ResultSource | null;
};

export type CheckedDevice = {
  /** The asset for the current state, or the device's row in a past assessment. */
  id: number;
  hostname: string | null;
  ipv4: string;
  categoryName: string | null;
  locationName: string | null;
  notCheckedReason: NotCheckedReason | null;
  checks: DeviceCheck[];
};

/** Everything a report needs, either as it is now or as a finished assessment recorded it. */
export type ComplianceState = {
  level: ControlCategory | null;
  methods: ScriptRunner[];
  devices: CheckedDevice[];
  controls: RatedControl[];
  notApplicable: NotApplicableControl[];
};

/** `achieved` out of `total`. There is no score when the total is 0. */
export type Score = { achieved: number; total: number };

export type ComplianceScores = {
  /** Passed checks, out of checks with Pass or Fail. */
  technical: Score;
  /** Compliant non-technical controls, out of those with a result. */
  nonTechnical: Score;
};

export type ComplianceSummary = {
  scores: ComplianceScores;
  /** How many controls have each status. */
  controls: Record<ControlStatus, number>;
};

export type ComplianceSummaryResult =
  | { ok: true; summary: ComplianceSummary }
  | { ok: false; error: string };

/** Rounded down, so 100% always means that nothing failed. */
export function scorePercent({ achieved, total }: Score): number {
  return Math.floor((achieved / total) * 100);
}

export function formatScore(score: Score): string {
  return score.total === 0 ? '—' : `${scorePercent(score)}%`;
}

/** A finished assessment that covered a device, with only that device's results. */
export type DeviceAssessment = {
  id: number;
  /** The device's row in the assessment, which its PDF report needs. */
  deviceId: number;
  seriesNumber: string;
  type: AssessmentType;
  finishedAt: string;
  notCheckedReason: NotCheckedReason | null;
  counts: ResultCounts;
};

export type DeviceCompliance = {
  /** The newest result of each check that applies to the device. */
  current: ResultCounts;
  /** Newest first. */
  assessments: DeviceAssessment[];
};

export type DeviceComplianceResult =
  | { ok: true; device: DeviceCompliance }
  | { ok: false; error: string };
