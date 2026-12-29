import { getDb } from '../db/client';
import type { AssessmentType, NotCheckedReason, ResultCounts } from '../shared/assessment-types';
import type { DeviceAssessment, DeviceCheck, DeviceCompliance } from '../shared/compliance-types';
import { getCurrentState } from './state';

function countResults(checks: DeviceCheck[]): ResultCounts {
  const counts = { pass: 0, fail: 0, error: 0, notAssessed: 0 };
  for (const { result } of checks) {
    counts[result ?? 'notAssessed'] += 1;
  }
  return counts;
}

/** Finished assessments that covered the device, newest first. */
function listAssessments(assetId: number): DeviceAssessment[] {
  return getDb()
    .prepare(
      `SELECT a.id, d.id AS device_id, a.series_number, a.type, a.finished_at,
              d.not_checked_reason,
              COUNT(CASE WHEN r.result = 'pass' THEN 1 END) AS pass,
              COUNT(CASE WHEN r.result = 'fail' THEN 1 END) AS fail,
              COUNT(CASE WHEN r.result = 'error' THEN 1 END) AS error,
              COUNT(CASE WHEN r.id IS NOT NULL AND r.result IS NULL THEN 1 END) AS not_assessed
         FROM assessment_devices d
         JOIN assessments a ON a.id = d.assessment_id AND a.finished_at IS NOT NULL
         LEFT JOIN assessment_results r ON r.assessment_device_id = d.id
        WHERE d.asset_id = ?
        GROUP BY d.id
        ORDER BY a.finished_at DESC, a.id DESC`,
    )
    .all(assetId)
    .map((row) => ({
      id: Number(row.id),
      deviceId: Number(row.device_id),
      seriesNumber: String(row.series_number),
      type: row.type as AssessmentType,
      finishedAt: String(row.finished_at),
      notCheckedReason: row.not_checked_reason as NotCheckedReason | null,
      counts: {
        pass: Number(row.pass),
        fail: Number(row.fail),
        error: Number(row.error),
        notAssessed: Number(row.not_assessed),
      },
    }));
}

export function getDeviceCompliance(assetId: number): DeviceCompliance {
  const device = getCurrentState().devices.find((item) => item.id === assetId);
  if (!device) {
    throw new Error('Device not found.');
  }
  return { current: countResults(device.checks), assessments: listAssessments(assetId) };
}
