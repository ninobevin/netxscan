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

export type ResultCounts = {
  pass: number;
  fail: number;
  error: number;
  notAssessed: number;
};

export type AssessmentSummary = {
  id: number;
  seriesNumber: string;
  type: AssessmentType;
  scope: RecheckScope;
  startedBy: string;
  startedAt: string;
  finishedAt: string | null;
  deviceCount: number;
  /** Name or IP of the only device in a recheck. Null for a full assessment. */
  deviceLabel: string | null;
  counts: ResultCounts;
};

export type AssessmentCheck = {
  id: number;
  controlCode: string;
  controlTitle: string;
  checkName: string;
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

export type AssessmentDetail = AssessmentSummary & { devices: AssessmentDevice[] };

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

export type StartAssessmentInput =
  | { type: 'full' }
  | { type: 'device'; assetId: number; scope: RecheckScope };

type Failure = { ok: false; error: string };

export type AssessmentListResult = { ok: true; assessments: AssessmentSummary[] } | Failure;
export type AssessmentDetailResult = { ok: true; assessment: AssessmentDetail } | Failure;
export type CurrentResultListResult = { ok: true; results: CurrentResult[] } | Failure;
export type ResultHistoryResult = { ok: true; history: ResultHistoryEntry[] } | Failure;
