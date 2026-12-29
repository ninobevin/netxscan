import type { RecordedDocument } from './evidence-types';
import type { ControlCategory, NotApplicable, ScriptRunner } from './adhics-types';
import { METHOD_LABELS } from './adhics-types';

export type AssessmentType = 'full' | 'device';
export type RecheckScope = 'all' | 'failed';
export type CheckResult = 'pass' | 'fail' | 'error';
/** A person can only mark Pass or Fail. Error is for scripts that could not finish. */
export type ManualResult = 'pass' | 'fail';
export type NotCheckedReason = 'offline' | 'no_remote_access';

export const NOT_CHECKED_REASON_LABELS: Record<NotCheckedReason, string> = {
  offline: 'Offline',
  no_remote_access: 'No remote access',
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

/** An administrator's decision after reading a control's documents. */
export type ReviewResult = 'met' | 'not_met';

export const REVIEW_RESULT_LABELS: Record<ReviewResult, string> = {
  met: 'Met',
  not_met: 'Not met',
};

export type ReviewCounts = {
  met: number;
  notMet: number;
  notReviewed: number;
};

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
  result: CheckResult | null;
  summary: string;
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

/** The supporting documents are recorded when the assessment finishes. */
export type AssessedNotApplicable = NotApplicableControl & { documents: RecordedDocument[] };

export type ControlReview = {
  id: number;
  controlId: number;
  code: string;
  title: string;
  requirement: string;
  /** A service the control depends on, such as Telehealth. */
  dependsOn: string | null;
  /** A technical control has checks too. Its review covers only the documents. */
  technical: boolean;
  result: ReviewResult | null;
  note: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  /** The documents as they were when the control was reviewed, or the assessment finished. */
  documents: RecordedDocument[];
  /** True when documents were added, replaced or removed after the review. */
  documentsChanged: boolean;
};

export type AssessmentDetail = AssessmentSummary & {
  devices: AssessmentDevice[];
  reviews: ControlReview[];
  notApplicable: AssessedNotApplicable[];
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
