import { getDb } from '../db/client';
import type { ManualResult } from '../shared/assessment-types';

type FindingChange = {
  scriptId: number;
  assetId: number;
  title: string;
  result: ManualResult;
  at: string;
};

/**
 * A Fail opens a finding for the check and device, or reopens a closed one.
 * A finding that is already open or acknowledged stays as it is. A Pass closes it.
 */
export function applyResultToFinding({ scriptId, assetId, title, result, at }: FindingChange): void {
  const db = getDb();
  if (result === 'pass') {
    db.prepare(
      `UPDATE findings SET status = 'closed' WHERE script_id = ? AND asset_id = ?`,
    ).run(scriptId, assetId);
    return;
  }
  db.prepare(
    `INSERT INTO findings (script_id, asset_id, title, severity, status, opened_at)
     SELECT id, ?, ?, severity, 'open', ? FROM assessment_scripts WHERE id = ?
     ON CONFLICT (script_id, asset_id)
     DO UPDATE SET status = 'open', title = excluded.title,
                   severity = excluded.severity, opened_at = excluded.opened_at
      WHERE findings.status = 'closed'`,
  ).run(assetId, title, at, scriptId);
}
