import type { ControlCategory, FindingSeverity, NotApplicable, ScriptRunner } from './adhics-types';
import { METHOD_LABELS } from './adhics-types';
import type { ControlReview } from './evidence-types';

export type AssessmentType = 'full' | 'device';
export type RecheckScope = 'all' | 'failed';
export type CheckResult = 'pass' | 'fail' | 'error';
export type ResultSource = 'manual' | 'script';
/** A person can only mark Pass or Fail. Error is for scripts that could not finish. */
export type ManualResult = 'pass' | 'fail';
/**
 * Why some or all checks on a device were not done:
 * - no_remote_access: WinRM did not answer, or did not accept the login.
 * - not_in_domain, domain_not_known: Windows scripts only run on PCs in the domain.
 * - address_changed: another device now uses its name or IP address.
 */
export type NotCheckedReason =
  | 'offline'
  | 'no_remote_access'
  | 'not_in_domain'
  | 'domain_not_known'
  | 'address_changed';

export const SOURCE_LABELS: Record<ResultSource, string> = {
  manual: 'By hand',
  script: 'By NetXScan',
};

export const NOT_CHECKED_REASON_LABELS: Record<NotCheckedReason, string> = {
  offline: 'Offline',
  no_remote_access: 'No remote access',
  not_in_domain: 'Not in the domain',
  domain_not_known: 'Domain not known',
  address_changed: 'Another device at its address',
};

export const ALL_METHODS = Object.keys(METHOD_LABELS) as ScriptRunner[];

/** Says which check types an assessment was limited to. Null if it included all of them. */
export function limitedMethodsLabel(methods: ScriptRunner[]): string | null {
  if (methods.length === ALL_METHODS.length) {
    return null;
  }
  return `Device checks limited to: ${methods.map((method) => METHOD_LABELS[method]).join(', ')}`;
}

export type ResultCounts = {
  pass: number;
  fail: number;
  error: number;
  notAssessed: number;
};

export type ReviewCounts = {
  compliant: number;
  partial: number;
  notCompliant: number;
  notReviewed: number;
};

/** How many controls have a result, whatever it is. */
export function reviewedCount(counts: ReviewCounts): number {
  return counts.compliant + counts.partial + counts.notCompliant;
}

export type AssessmentSummary = {
  id: number;
  seriesNumber: string;
  type: AssessmentType;
  scope: RecheckScope;
  /** The check types chosen when it was started. */
  methods: ScriptRunner[];
  startedBy: string;
  startedAt: string;
  finishedAt: string | null;
  /** ADHICS categories covered. Null if it was finished before this was recorded. */
  level: ControlCategory | null;
  deviceCount: number;
  /** Name or IP of the only device in a recheck. Null for a full assessment. */
  deviceLabel: string | null;
  counts: ResultCounts;
  /** Controls proven with documents. All zero for a one-device recheck. */
  reviewCounts: ReviewCounts;
};

export type AssessmentCheck = {
  id: number;
  controlId: number;
  /** A service the control depends on, such as Telehealth. */
  dependsOn: string | null;
  controlCode: string;
  controlTitle: string;
  checkName: string;
  method: ScriptRunner | null;
  /** How to do the check, copied from it when the assessment started. */
  instructions: string;
  /** Null in old assessments whose check was deleted. */
  severity: FindingSeverity | null;
  result: CheckResult | null;
  summary: string;
  /** Whether a person marked the result or a script returned it. */
  source: ResultSource;
  recordedAt: string | null;
};

export type AssessmentDevice = {
  id: number;
  hostname: string | null;
  ipv4: string;
  categoryName: string | null;
  locationName: string | null;
  notCheckedReason: NotCheckedReason | null;
  checks: AssessmentCheck[];
};

export type NotApplicableControl = NotApplicable & {
  controlId: number;
  code: string;
  title: string;
};

/** A control that is proven with documents, with its result on the ADHICS page. */
export type AssessedControl = {
  controlId: number;
  code: string;
  title: string;
  requirement: string;
  /** A technical control has checks too. Its review covers only the documents. */
  technical: boolean;
  /** Null when it was not reviewed. */
  review: ControlReview | null;
};

export type AssessmentDetail = AssessmentSummary & {
  devices: AssessmentDevice[];
  /** Empty for a one-device recheck. */
  controls: AssessedControl[];
  notApplicable: NotApplicableControl[];
};

export type StartOverview = {
  level: ControlCategory;
  notApplicable: NotApplicableControl[];
  /** Names of devices that get no checks, because their device type is not set. */
  devicesWithoutType: string[];
};

export type CurrentResult = {
  assetId: number;
  scriptId: number;
  hostname: string | null;
  ipv4: string;
  controlCode: string;
  checkName: string;
  result: ManualResult;
  recordedAt: string;
  seriesNumber: string;
};

export type ResultHistoryEntry = {
  id: number;
  seriesNumber: string;
  type: AssessmentType;
  result: CheckResult;
  recordedAt: string;
};

export type StartAssessmentInput = (
  | { type: 'full' }
  | { type: 'device'; assetId: number; scope: RecheckScope }
) & {
  /** The check types to include. All of them if not given. */
  methods?: ScriptRunner[];
};

type Failure = { ok: false; error: string };

export type AssessmentListResult = { ok: true; assessments: AssessmentSummary[] } | Failure;
export type StartOverviewResult = { ok: true; overview: StartOverview } | Failure;
export type AssessmentDetailResult = { ok: true; assessment: AssessmentDetail } | Failure;
export type CurrentResultListResult = { ok: true; results: CurrentResult[] } | Failure;
export type ResultHistoryResult = { ok: true; history: ResultHistoryEntry[] } | Failure;
