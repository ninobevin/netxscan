import type { AssessmentDetail } from './assessment-types';

/** Used for one task and never saved. */
export type WindowsLogin = { username: string; password: string };

/** What "Run checks" would do in an assessment. Checks with a Pass or Fail are left alone. */
export type RunOverview = {
  /** Windows scripts that can run, because their device is in the domain. */
  scripts: number;
  nmapChecks: number;
  /** Devices whose scripts are skipped, by the reason. */
  notInDomain: string[];
  domainNotKnown: string[];
};

export type RunCounts = {
  pass: number;
  fail: number;
  error: number;
  skipped: number;
  /** Devices that answered but did not accept the Windows login. */
  refused: string[];
};

export type RunOverviewResult = { ok: true; overview: RunOverview } | { ok: false; error: string };

export type RunChecksResult =
  | { ok: true; assessment: AssessmentDetail; cancelled: true }
  | { ok: true; assessment: AssessmentDetail; cancelled: false; counts: RunCounts }
  | { ok: false; error: string };
