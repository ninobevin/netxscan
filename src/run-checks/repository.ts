import { getAssetById } from '../assets/repository';
import { getDb } from '../db/client';
import type { NotCheckedReason } from '../shared/assessment-types';
import type { Asset } from '../shared/asset-types';
import type { RunOverview } from '../shared/run-types';
import type { ScriptResult } from './run-script';

export type CheckToRun = {
  /** The row of the assessment that gets the result. */
  resultId: number;
  runner: 'winrm' | 'nmap';
  body: string;
  timeoutSec: number;
};

export type DeviceToRun = {
  /** The device's row in the assessment. */
  id: number;
  asset: Asset;
  checks: CheckToRun[];
};

function displayName({ name, hostname, ipv4 }: Asset): string {
  return name ?? (hostname || ipv4);
}

/**
 * The devices of an assessment with their scripts and nmap checks that are not done yet. A check
 * that ended in Error is run again, and a Pass or Fail is kept, also when someone marked it.
 */
export function listDevicesToRun(assessmentId: number): DeviceToRun[] {
  const db = getDb();
  const assessment = db
    .prepare('SELECT finished_at FROM assessments WHERE id = ?')
    .get(assessmentId);
  if (!assessment) {
    throw new Error('Assessment not found.');
  }
  if (assessment.finished_at !== null) {
    throw new Error('This assessment is finished and cannot be changed.');
  }

  const devices = new Map<number, DeviceToRun>();
  const rows = db
    .prepare(
      `SELECT d.id AS device_id, d.asset_id, r.id AS result_id, s.runner, s.body, s.timeout_sec
         FROM assessment_devices d
         JOIN assessment_results r ON r.assessment_device_id = d.id
         JOIN assessment_scripts s ON s.id = r.script_id AND s.runner IN ('winrm', 'nmap')
        WHERE d.assessment_id = ? AND (r.result IS NULL OR r.result = 'error')
        ORDER BY d.id, r.id`,
    )
    .all(assessmentId);
  for (const row of rows) {
    const id = Number(row.device_id);
    const asset = devices.get(id)?.asset ?? getAssetById(Number(row.asset_id));
    if (!asset) {
      continue;
    }
    const device = devices.get(id) ?? { id, asset, checks: [] };
    device.checks.push({
      resultId: Number(row.result_id),
      runner: row.runner as CheckToRun['runner'],
      body: String(row.body),
      timeoutSec: Number(row.timeout_sec),
    });
    devices.set(id, device);
  }
  return [...devices.values()];
}

export function getRunOverview(assessmentId: number): RunOverview {
  const overview: RunOverview = {
    scripts: 0,
    nmapChecks: 0,
    notInDomain: [],
    domainNotKnown: [],
  };
  for (const { asset, checks } of listDevicesToRun(assessmentId)) {
    const scripts = checks.filter((check) => check.runner === 'winrm').length;
    overview.nmapChecks += checks.length - scripts;
    if (scripts === 0) {
      continue;
    }
    if (asset.inDomain) {
      overview.scripts += scripts;
    } else {
      const list = asset.inDomain === null ? overview.domainNotKnown : overview.notInDomain;
      list.push(displayName(asset));
    }
  }
  return overview;
}

/** Saves a result, unless someone marked the check by hand while it was running. */
export function saveScriptResult(resultId: number, { result, summary }: ScriptResult): void {
  getDb()
    .prepare(
      `UPDATE assessment_results
          SET result = ?, summary = ?, source = 'script', recorded_at = ?
        WHERE id = ? AND (result IS NULL OR result = 'error')`,
    )
    .run(result, summary, new Date().toISOString(), resultId);
}

/** Says why some checks of a device were skipped. Null when none were. */
export function saveNotCheckedReason(deviceId: number, reason: NotCheckedReason | null): void {
  getDb()
    .prepare('UPDATE assessment_devices SET not_checked_reason = ? WHERE id = ?')
    .run(reason, deviceId);
}
