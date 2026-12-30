import { getAssessment } from '../assessment/repository';
import { getAssessmentState, getCurrentState } from '../compliance/state';
import type { CheckResult } from '../shared/assessment-types';
import { NOT_CHECKED_REASON_LABELS, SOURCE_LABELS } from '../shared/assessment-types';
import type { ReportPreview } from '../shared/report-types';
import { coverageLabels, formatUtc, preparedBy } from './report-parts';

const RESULT_LABELS: Record<CheckResult, string> = { pass: 'Pass', fail: 'Fail', error: 'Error' };

/** One device's checks, now or as a finished assessment recorded them. */
export function buildDeviceReport(
  assessmentId: number | null,
  deviceId: number | null,
): ReportPreview {
  const state = assessmentId ? getAssessmentState(assessmentId) : getCurrentState();
  const source = assessmentId ? getAssessment(assessmentId).seriesNumber : 'current state';
  const device = state.devices.find((item) => item.id === deviceId);
  if (!device) {
    throw new Error('Choose a device.');
  }
  const count = (result: CheckResult | null) =>
    String(device.checks.filter((check) => check.result === result).length);

  return {
    kind: 'device',
    title: `Device report: ${device.hostname?.trim() || device.ipv4}, ${source}`,
    subtitle: [
      [device.ipv4, device.categoryName, device.locationName].filter(Boolean).join(' · '),
      coverageLabels(state).join(' · '),
      ...(device.notCheckedReason
        ? [`Could not check everything: ${NOT_CHECKED_REASON_LABELS[device.notCheckedReason]}`]
        : []),
    ].join('\n'),
    showSignature: true,
    preparedBy: preparedBy(),
    sections: [
      {
        heading: 'Results',
        columns: [
          { key: 'pass', label: 'Passed' },
          { key: 'fail', label: 'Failed' },
          { key: 'error', label: 'Error' },
          { key: 'open', label: 'Not assessed' },
        ],
        rows: [
          { pass: count('pass'), fail: count('fail'), error: count('error'), open: count(null) },
        ],
      },
      {
        heading: 'Checks',
        columns: [
          { key: 'control', label: 'Control', width: 2 },
          { key: 'check', label: 'Check', width: 2 },
          { key: 'severity', label: 'Severity' },
          { key: 'result', label: 'Result', width: 1.1 },
          { key: 'source', label: 'How', width: 1.1 },
          { key: 'date', label: 'Date', width: 1.5 },
        ],
        rows: device.checks.map((check) => ({
          control: `${check.controlCode} ${check.controlTitle}`,
          check: check.checkName,
          severity: check.severity ?? '',
          result: check.result ? RESULT_LABELS[check.result] : 'Not assessed',
          source: check.result && check.source ? SOURCE_LABELS[check.source] : '',
          date: check.recordedAt ? formatUtc(check.recordedAt) : '',
        })),
      },
    ],
  };
}
