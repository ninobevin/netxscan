import { listFindings } from '../adhics/repository';
import { listAssessments } from '../assessment/repository';
import { getAssessmentState, getCurrentState, scoresOf } from '../compliance/state';
import type { FindingSeverity } from '../shared/adhics-types';
import type { AssessmentSummary } from '../shared/assessment-types';
import { NOT_CHECKED_REASON_LABELS } from '../shared/assessment-types';
import type { ComplianceState, ControlStatus, Score } from '../shared/compliance-types';
import { CONTROL_STATUS_LABELS, formatScore, scorePercent } from '../shared/compliance-types';
import type { ReportPreview, ReportPreviewSection } from '../shared/report-types';
import { coverageLabels, formatUtc, notApplicableSections, preparedBy } from './report-parts';

const STATUSES = Object.keys(CONTROL_STATUS_LABELS) as ControlStatus[];

const SEVERITY_LABELS: Record<FindingSeverity, string> = {
  critical: 'Critical',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};
const SEVERITIES = Object.keys(SEVERITY_LABELS) as FindingSeverity[];

/** The full assessment that finished before this one, or the latest for the current state. */
function findPrevious(assessment: AssessmentSummary | null): AssessmentSummary | undefined {
  return listAssessments()
    .filter(
      (item) =>
        item.type === 'full' &&
        item.finishedAt !== null &&
        (assessment === null || item.finishedAt < (assessment.finishedAt ?? '')),
    )
    .sort((a, b) => (b.finishedAt ?? '').localeCompare(a.finishedAt ?? ''))[0];
}

/** Scores can be compared only when both cover the same control categories and check types. */
function isComparable(state: ComplianceState, previous: ComplianceState): boolean {
  return state.level === previous.level && state.methods.join(',') === previous.methods.join(',');
}

function change(now: Score, before: Score): string {
  if (now.total === 0 || before.total === 0) {
    return '—';
  }
  const points = scorePercent(now) - scorePercent(before);
  return points === 0 ? 'No change' : `${points > 0 ? '+' : ''}${points} points`;
}

function scoreSection(
  state: ComplianceState,
  previous: { seriesNumber: string; state: ComplianceState } | null,
): ReportPreviewSection {
  const now = scoresOf(state);
  const before = previous ? scoresOf(previous.state) : null;
  const row = (name: string, score: Score, basis: string, earlier: Score | undefined) => ({
    name,
    score: formatScore(score),
    basis: `${score.achieved} of ${score.total} ${basis}`,
    ...(earlier ? { previous: formatScore(earlier), change: change(score, earlier) } : {}),
  });
  return {
    heading: 'Scores',
    columns: [
      { key: 'name', label: 'Score', width: 1.5 },
      { key: 'score', label: 'Result' },
      { key: 'basis', label: 'Based on', width: 2.5 },
      ...(previous
        ? [
            { key: 'previous', label: previous.seriesNumber, width: 1.2 },
            { key: 'change', label: 'Change', width: 1.2 },
          ]
        : []),
    ],
    rows: [
      row('Technical', now.technical, 'checks passed', before?.technical),
      row(
        'Non-technical',
        now.nonTechnical,
        'reviewed controls are Compliant',
        before?.nonTechnical,
      ),
    ],
  };
}

function controlCountSection({ controls }: ComplianceState): ReportPreviewSection {
  const row = (kind: string, technical: boolean) => {
    const ofKind = controls.filter((control) => control.technical === technical);
    const counts = STATUSES.map((status) => [
      status,
      String(ofKind.filter((control) => control.status === status).length),
    ]);
    return { kind, ...Object.fromEntries(counts), total: String(ofKind.length) };
  };
  return {
    heading: 'Controls that apply',
    columns: [
      { key: 'kind', label: 'Kind' },
      ...STATUSES.map((status) => ({ key: status, label: CONTROL_STATUS_LABELS[status] })),
      { key: 'total', label: 'Total' },
    ],
    rows: [row('Technical', true), row('Non-technical', false)],
  };
}

function deviceSection({ devices }: ComplianceState): ReportPreviewSection {
  return {
    heading: 'Results per device',
    columns: [
      { key: 'device', label: 'Device', width: 2 },
      { key: 'type', label: 'Type', width: 1.6 },
      { key: 'pass', label: 'Passed' },
      { key: 'fail', label: 'Failed' },
      { key: 'error', label: 'Error' },
      { key: 'open', label: 'Not assessed', width: 1.2 },
      { key: 'reason', label: 'Reason', width: 1.4 },
    ],
    rows: devices.map((device) => {
      const count = (result: string | null) =>
        String(device.checks.filter((check) => check.result === result).length);
      return {
        device: device.hostname?.trim() || device.ipv4,
        type: device.categoryName ?? 'Not set',
        pass: count('pass'),
        fail: count('fail'),
        error: count('error'),
        open: count(null),
        reason: device.notCheckedReason ? NOT_CHECKED_REASON_LABELS[device.notCheckedReason] : '',
      };
    }),
  };
}

function openFindingSection(): ReportPreviewSection {
  const findings = listFindings();
  const count = (severity: FindingSeverity, status: string) =>
    String(findings.filter((item) => item.severity === severity && item.status === status).length);
  return {
    heading: 'Findings by severity',
    columns: [
      { key: 'severity', label: 'Severity' },
      { key: 'open', label: 'Open' },
      { key: 'acknowledged', label: 'Acknowledged' },
    ],
    rows: SEVERITIES.map((severity) => ({
      severity: SEVERITY_LABELS[severity],
      open: count(severity, 'open'),
      acknowledged: count(severity, 'acknowledged'),
    })),
  };
}

/** A past assessment lists its failed checks, because findings change after it. */
function failedCheckSection({ devices }: ComplianceState): ReportPreviewSection {
  const failed = devices.flatMap((device) =>
    device.checks.filter((check) => check.result === 'fail'),
  );
  const count = (severity: FindingSeverity | null) =>
    failed.filter((check) => check.severity === severity).length;
  const unknown = count(null);
  return {
    heading: 'Failed checks by severity',
    columns: [
      { key: 'severity', label: 'Severity' },
      { key: 'failed', label: 'Failed checks' },
    ],
    rows: [
      ...SEVERITIES.map((severity) => ({
        severity: SEVERITY_LABELS[severity],
        failed: String(count(severity)),
      })),
      ...(unknown > 0 ? [{ severity: 'Not recorded', failed: String(unknown) }] : []),
    ],
  };
}

function controlSections({ controls }: ComplianceState): ReportPreviewSection[] {
  return STATUSES.map((status) => {
    const rated = controls.filter((control) => control.status === status);
    return {
      heading: `${CONTROL_STATUS_LABELS[status]} controls`,
      columns: [
        { key: 'control', label: 'Control', width: 2.5 },
        { key: 'kind', label: 'Kind' },
        ...(rated.some((control) => control.reason)
          ? [{ key: 'reason', label: 'Why', width: 2 }]
          : []),
      ],
      rows: rated.map((control) => ({
        control: `${control.code} ${control.title}`,
        kind: control.technical ? 'Technical' : 'Non-technical',
        reason: control.reason,
      })),
    };
  }).filter((section) => section.rows.length > 0);
}

/** The whole facility, now or as a finished full assessment recorded it. */
export function buildOverallReport(assessmentId: number | null): ReportPreview {
  const assessment = assessmentId
    ? (listAssessments().find((item) => item.id === assessmentId) ?? null)
    : null;
  if (assessmentId && assessment?.type !== 'full') {
    throw new Error('Choose a full assessment.');
  }
  const state = assessment ? getAssessmentState(assessment.id) : getCurrentState();
  const earlier = findPrevious(assessment);
  const previous = earlier
    ? { seriesNumber: earlier.seriesNumber, state: getAssessmentState(earlier.id) }
    : null;
  const comparable = previous !== null && isComparable(state, previous.state);

  const subtitle = [
    [
      assessment
        ? `Finished ${formatUtc(assessment.finishedAt ?? '')}`
        : `Current state on ${formatUtc(new Date().toISOString())}`,
      ...coverageLabels(state),
    ].join(' · '),
    ...(previous && !comparable
      ? [
          `Not compared with ${previous.seriesNumber}, because it covered different control categories or check types.`,
        ]
      : []),
  ].join('\n');

  return {
    kind: 'overall',
    title: `Compliance report: ${assessment?.seriesNumber ?? 'current state'}`,
    subtitle,
    showSignature: true,
    preparedBy: preparedBy(),
    sections: [
      scoreSection(state, comparable ? previous : null),
      controlCountSection(state),
      assessment ? failedCheckSection(state) : openFindingSection(),
      deviceSection(state),
      ...controlSections(state),
      ...notApplicableSections(state.notApplicable),
    ],
  };
}
