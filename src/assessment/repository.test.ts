import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteScript, listFindings, saveScript, updateFindingStatus } from '../adhics/repository';
import { setNotApplicable } from '../adhics/control-settings';
import { deleteAssets } from '../assets/repository';
import { getDb } from '../db/client';
import { openTestDatabase } from '../db/test-database';
import { buildReportPreview } from '../report/queries';
import type { ScriptRunner } from '../shared/adhics-types';
import type { AssessmentDetail, ManualResult } from '../shared/assessment-types';
import {
  discardAssessment,
  finishAssessment,
  getAssessment,
  listAssessments,
  listCurrentResults,
  listResultHistory,
  recordManualResult,
  setNotCheckedReason,
  startAssessment,
} from './repository';

let cleanUp: () => void;
let pc1: number;
let pc2: number;
let antivirus: number;
let backup: number;

function deviceTypeId(name: string): number {
  return Number(getDb().prepare('SELECT id FROM categories WHERE name = ?').get(name)?.id);
}

function addAsset(ipv4: string, hostname: string): number {
  return getDb()
    .prepare(
      `INSERT INTO assets (ipv4, hostname, category_id, created_at, updated_at)
       VALUES (?, ?, ?, '', '')`,
    )
    .run(ipv4, hostname, deviceTypeId('Workstation (PC)')).lastInsertRowid;
}

function addScript(name: string, runner: ScriptRunner = 'winrm'): number {
  const control = getDb().prepare(`SELECT id FROM adhics_controls WHERE code = 'CO 4.1'`).get();
  const scripts = saveScript({
    controlId: Number(control?.id),
    name,
    description: '',
    runner,
    severity: 'high',
    deviceTypeIds: [deviceTypeId('Workstation (PC)')],
    enabled: true,
    timeoutSec: 30,
    body: '',
  });
  return Number(scripts.find((script) => script.name === name)?.id);
}

/** Time moves forward one minute per result, so the newest result is never a tie. */
function record(
  assessment: AssessmentDetail,
  hostname: string,
  checkName: string,
  result: ManualResult,
): void {
  vi.advanceTimersByTime(60_000);
  const device = assessment.devices.find((item) => item.hostname === hostname);
  const check = device?.checks.find((item) => item.checkName === checkName);
  if (!check) {
    throw new Error(`${checkName} is not in this assessment for ${hostname}`);
  }
  recordManualResult(check.id, result);
}

function currentResult(assetId: number, scriptId: number): string | undefined {
  return listCurrentResults().find(
    (item) => item.assetId === assetId && item.scriptId === scriptId,
  )?.result;
}

function findingStatus(assetId: number): string | undefined {
  return listFindings().find((item) => item.assetId === assetId)?.status;
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-06-15T08:00:00Z') });
  ({ cleanUp } = await openTestDatabase());
  getDb().exec('DELETE FROM assessment_scripts;');
  pc1 = addAsset('10.0.0.1', 'PC-1');
  pc2 = addAsset('10.0.0.2', 'PC-2');
  antivirus = addScript('Antivirus');
  backup = addScript('Backup');
});

afterEach(() => {
  cleanUp();
  vi.useRealTimers();
});

describe('starting an assessment', () => {
  it('lists every enabled check for each device of its type', () => {
    const full = startAssessment({ type: 'full' }, 'admin');
    expect(full.devices.map((device) => device.hostname)).toEqual(['PC-1', 'PC-2']);
    expect(full.counts).toEqual({ pass: 0, fail: 0, error: 0, notAssessed: 4 });
    expect(full.startedBy).toBe('admin');
  });

  it('numbers assessments in order and restarts each year', () => {
    expect(startAssessment({ type: 'full' }, 'admin').seriesNumber).toBe('ASM-2026-0001');
    const recheck = startAssessment({ type: 'device', assetId: pc1, scope: 'all' }, 'admin');
    expect(recheck.seriesNumber).toBe('ASM-2026-0002');

    vi.setSystemTime(new Date('2027-06-15T08:00:00Z'));
    const nextYear = startAssessment({ type: 'device', assetId: pc2, scope: 'all' }, 'admin');
    expect(nextYear.seriesNumber).toBe('ASM-2027-0001');
  });

  it('allows one full assessment in progress at a time', () => {
    startAssessment({ type: 'full' }, 'admin');
    expect(() => startAssessment({ type: 'full' }, 'admin')).toThrow(/ASM-2026-0001/);
  });

  it('refuses a failed-only recheck when nothing failed', () => {
    expect(() =>
      startAssessment({ type: 'device', assetId: pc1, scope: 'failed' }, 'admin'),
    ).toThrow(/no failed checks/);
  });
});

describe('choosing the types of checks', () => {
  beforeEach(() => addScript('Screen lock', 'manual'));

  it('includes only the chosen types and says so in the report', () => {
    const { id } = startAssessment({ type: 'full', methods: ['manual'] }, 'admin');
    const full = getAssessment(id);
    expect(full.methods).toEqual(['manual']);
    expect(full.counts.notAssessed).toBe(2);
    record(full, 'PC-1', 'Screen lock', 'fail');
    finishAssessment(id);

    const report = buildReportPreview({ kind: 'findings', outcome: 'fail', assessmentId: id });
    expect(report.subtitle).toContain('Device checks limited to: Manual check');
  });

  it('leaves the current results of other types unchanged', () => {
    const first = startAssessment({ type: 'full' }, 'admin');
    record(first, 'PC-1', 'Antivirus', 'fail');
    finishAssessment(first.id);
    const manual = startAssessment({ type: 'full', methods: ['manual'] }, 'admin');
    record(manual, 'PC-1', 'Screen lock', 'pass');
    finishAssessment(manual.id);
    expect(currentResult(pc1, antivirus)).toBe('fail');
    expect(findingStatus(pc1)).toBe('open');
  });

  it('keeps the choice when a control applies again', () => {
    const { id } = startAssessment({ type: 'full', methods: ['manual'] }, 'admin');
    const control = getDb().prepare(`SELECT id FROM adhics_controls WHERE code = 'CO 4.1'`).get();
    setNotApplicable(Number(control?.id), 'Not used', 'admin');
    expect(getAssessment(id).counts.notAssessed).toBe(0);
    setNotApplicable(Number(control?.id), null, 'admin');
    expect(getAssessment(id).counts.notAssessed).toBe(2);
  });

  it('refuses no types, or types without any checks', () => {
    expect(() => startAssessment({ type: 'full', methods: [] }, 'admin')).toThrow(/at least one/);
    expect(() => startAssessment({ type: 'full', methods: ['nmap'] }, 'admin')).toThrow(
      /chosen types/,
    );
    expect(listAssessments()).toEqual([]);
  });
});

describe('a full assessment followed by a recheck', () => {
  let full: AssessmentDetail;

  beforeEach(() => {
    full = startAssessment({ type: 'full' }, 'admin');
    record(full, 'PC-1', 'Antivirus', 'fail');
    record(full, 'PC-1', 'Backup', 'pass');
    record(full, 'PC-2', 'Antivirus', 'fail');
    finishAssessment(full.id);
  });

  it('opens one finding per device that failed', () => {
    expect(listFindings().map((item) => [item.assetId, item.status])).toEqual([
      [pc1, 'open'],
      [pc2, 'open'],
    ]);
  });

  it('shows Pass as current and keeps Fail in the full assessment', () => {
    const recheck = startAssessment({ type: 'device', assetId: pc1, scope: 'failed' }, 'admin');
    expect(recheck.devices[0].checks.map((check) => check.checkName)).toEqual(['Antivirus']);
    record(recheck, 'PC-1', 'Antivirus', 'pass');
    expect(currentResult(pc1, antivirus)).toBe('fail');
    finishAssessment(recheck.id);

    expect(currentResult(pc1, antivirus)).toBe('pass');
    expect(currentResult(pc2, antivirus)).toBe('fail');
    expect(findingStatus(pc1)).toBe('closed');
    expect(findingStatus(pc2)).toBe('open');
    expect(getAssessment(full.id).counts).toEqual({ pass: 1, fail: 2, error: 0, notAssessed: 1 });
    expect(listResultHistory(pc1, antivirus).map((entry) => entry.result)).toEqual([
      'pass',
      'fail',
    ]);
  });

  it('reopens a closed finding but leaves an acknowledged one', () => {
    for (const finding of listFindings()) {
      updateFindingStatus(finding.id, finding.assetId === pc1 ? 'closed' : 'acknowledged');
    }
    const again = startAssessment({ type: 'full' }, 'admin');
    record(again, 'PC-1', 'Antivirus', 'fail');
    record(again, 'PC-2', 'Antivirus', 'fail');
    finishAssessment(again.id);
    expect(findingStatus(pc1)).toBe('open');
    expect(findingStatus(pc2)).toBe('acknowledged');
  });

  it('locks the finished assessment', () => {
    const checkId = full.devices[0].checks[0].id;
    expect(() => recordManualResult(checkId, 'pass')).toThrow(/finished/);
    expect(() => setNotCheckedReason(full.devices[0].id, 'offline')).toThrow(/finished/);
    expect(() => finishAssessment(full.id)).toThrow(/finished/);
    expect(() => discardAssessment(full.id)).toThrow(/finished/);
  });

  it('keeps the finished assessment and its report after a device and script are deleted', () => {
    const query = { kind: 'findings', outcome: 'fail', assessmentId: full.id } as const;
    const report = buildReportPreview(query);
    expect(report.subtitle).toContain('ASM-2026-0001');
    expect(report.sections[0].rows.map((row) => row.hostname)).toEqual(['PC-1', 'PC-2']);

    const before = getAssessment(full.id);
    deleteAssets([pc1]);
    deleteScript(backup);
    expect(getAssessment(full.id)).toEqual(before);
    expect(buildReportPreview(query)).toEqual(report);
    expect(listFindings().map((item) => item.assetId)).toEqual([pc2]);
  });

  it('ignores an Error when choosing the current result', () => {
    const recheck = startAssessment({ type: 'device', assetId: pc1, scope: 'failed' }, 'admin');
    getDb()
      .prepare(`UPDATE assessment_results SET result = 'error', recorded_at = ? WHERE id = ?`)
      .run('2026-06-16T08:00:00.000Z', recheck.devices[0].checks[0].id);
    finishAssessment(recheck.id);
    expect(currentResult(pc1, antivirus)).toBe('fail');
    expect(findingStatus(pc1)).toBe('open');
  });
});

describe('an assessment in progress', () => {
  it('does not replace newer recheck results when it finishes later', () => {
    const full = startAssessment({ type: 'full' }, 'admin');
    record(full, 'PC-1', 'Antivirus', 'fail');
    const recheck = startAssessment({ type: 'device', assetId: pc1, scope: 'all' }, 'admin');
    record(recheck, 'PC-1', 'Antivirus', 'pass');
    finishAssessment(recheck.id);
    finishAssessment(full.id);

    expect(currentResult(pc1, antivirus)).toBe('pass');
    expect(listFindings()).toEqual([]);
  });

  it('protects its devices and scripts from being deleted', () => {
    startAssessment({ type: 'full' }, 'admin');
    expect(() => deleteAssets([pc1])).toThrow(/in progress/);
    expect(() => deleteScript(antivirus)).toThrow(/in progress/);
  });

  it('can clear a mark, keep a reason, and be discarded', () => {
    const full = startAssessment({ type: 'full' }, 'admin');
    const checkId = full.devices[0].checks[0].id;
    recordManualResult(checkId, 'fail');
    expect(recordManualResult(checkId, null).counts.notAssessed).toBe(4);
    expect(setNotCheckedReason(full.devices[1].id, 'offline').devices[1].notCheckedReason).toBe(
      'offline',
    );
    expect(() => finishAssessment(full.id)).toThrow(/at least one/);
    discardAssessment(full.id);
    expect(listAssessments()).toEqual([]);
    expect(getDb().prepare('SELECT COUNT(*) AS n FROM assessment_results').get()).toEqual({ n: 0 });
  });
});
