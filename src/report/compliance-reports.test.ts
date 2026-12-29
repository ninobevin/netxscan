import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setFacilityLevel, setNotApplicable } from '../adhics/control-settings';
import { deleteScript, listAdhicsTree, saveScript } from '../adhics/repository';
import { deleteAssets } from '../assets/repository';
import {
  finishAssessment,
  getAssessment,
  recordManualResult,
  startAssessment,
} from '../assessment/repository';
import { getDeviceCompliance } from '../compliance/device';
import { getCurrentSummary } from '../compliance/state';
import { getDb } from '../db/client';
import { openTestDatabase } from '../db/test-database';
import { saveControlReview } from '../evidence/control-reviews';
import type { FindingSeverity, ScriptRunner } from '../shared/adhics-types';
import type { ManualResult, StartAssessmentInput } from '../shared/assessment-types';
import type { ReportPreview, ReportQuery } from '../shared/report-types';
import { buildReportPdf } from './build-pdf';
import { buildReportPreview } from './queries';

let cleanUp: () => void;
let pc1: number;
let pc2: number;

function idOf(code: string): number {
  return Number(getDb().prepare('SELECT id FROM adhics_controls WHERE code = ?').get(code)?.id);
}

function pcType(): number {
  return Number(getDb().prepare(`SELECT id FROM categories WHERE name = 'Workstation (PC)'`).get()?.id);
}

function addPc(ipv4: string, hostname: string): number {
  return getDb()
    .prepare(
      `INSERT INTO assets (ipv4, hostname, category_id, created_at, updated_at)
       VALUES (?, ?, ?, '', '')`,
    )
    .run(ipv4, hostname, pcType()).lastInsertRowid;
}

function addCheck(name: string, severity: FindingSeverity, runner: ScriptRunner = 'winrm'): void {
  saveScript({
    controlId: idOf('CO 4.1'),
    name,
    description: '',
    runner,
    severity,
    deviceTypeIds: [pcType()],
    enabled: true,
    timeoutSec: 30,
    body: '',
  });
}

/** Runs an assessment. Results are given as `device/check`, and the others stay empty. */
function assess(
  results: Record<string, ManualResult>,
  input: StartAssessmentInput = { type: 'full' },
): number {
  vi.advanceTimersByTime(3_600_000);
  const { id, devices } = startAssessment(input, 'admin');
  for (const device of devices) {
    for (const check of device.checks) {
      const result = results[`${device.hostname}/${check.checkName}`];
      if (result) {
        recordManualResult(check.id, result);
      }
    }
  }
  finishAssessment(id);
  return id;
}

function rows(query: ReportQuery, heading: string): Record<string, string>[] {
  return buildReportPreview(query).sections.find((item) => item.heading === heading)?.rows ?? [];
}

function outcomeOf(code: string) {
  return listAdhicsTree()
    .flatMap((domain) => domain.families.flatMap((family) => family.controls))
    .find((control) => control.code === code)?.outcome;
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-06-15T08:00:00Z') });
  ({ cleanUp } = await openTestDatabase());
  getDb().exec(`
    DELETE FROM assessment_scripts;
    UPDATE adhics_controls SET needs_evidence = 0 WHERE code = 'CO 4.1';
  `);
  pc1 = addPc('10.0.0.1', 'PC-1');
  pc2 = addPc('10.0.0.2', 'PC-2');
  addCheck('Antivirus', 'critical');
  addCheck('Screen lock', 'low', 'manual');
});

afterEach(() => {
  cleanUp();
  vi.useRealTimers();
});

const ALL_PASS = {
  'PC-1/Antivirus': 'pass',
  'PC-1/Screen lock': 'pass',
  'PC-2/Antivirus': 'pass',
  'PC-2/Screen lock': 'pass',
} as const;

describe('the current state', () => {
  it('makes a control Not compliant for one failed check, until a recheck passes', () => {
    assess({ ...ALL_PASS, 'PC-2/Antivirus': 'fail' });
    expect(outcomeOf('CO 4.1')).toEqual({ status: 'not_compliant', reason: '1 failed check' });
    expect(getCurrentSummary().scores.technical).toEqual({ achieved: 3, total: 4 });

    assess(ALL_PASS, { type: 'device', assetId: pc2, scope: 'failed' });
    expect(outcomeOf('CO 4.1')?.status).toBe('compliant');
    expect(getCurrentSummary().scores.technical).toEqual({ achieved: 4, total: 4 });
  });

  it('gives one device its own newest results and history', () => {
    assess({ ...ALL_PASS, 'PC-2/Antivirus': 'fail' });
    assess(ALL_PASS, { type: 'device', assetId: pc2, scope: 'failed' });
    startAssessment({ type: 'full' }, 'admin');

    const passed = { pass: 2, fail: 0, error: 0, notAssessed: 0 };
    expect(getDeviceCompliance(pc2)).toMatchObject({
      current: passed,
      assessments: [
        { type: 'device', counts: { ...passed, pass: 1 } },
        { type: 'full', counts: { ...passed, pass: 1, fail: 1 } },
      ],
    });
    expect(getDeviceCompliance(pc1).assessments).toHaveLength(1);

    const { assessments } = getDeviceCompliance(pc2);
    const report = buildReportPreview({
      kind: 'device',
      assessmentId: assessments[1].id,
      deviceId: assessments[1].deviceId,
    });
    expect(report.title).toContain('PC-2');
  });

  it('scores only non-technical controls that have a result', () => {
    expect(getCurrentSummary().scores.nonTechnical).toEqual({ achieved: 0, total: 0 });
    saveControlReview(idOf('HR 1.1'), { result: 'compliant', note: 'Seen' }, 'admin');
    saveControlReview(idOf('HR 2.1'), { result: 'partial', note: 'Seen' }, 'admin');
    saveControlReview(idOf('CO 4.1'), { result: 'compliant', note: 'Technical' }, 'admin');
    expect(getCurrentSummary().scores.nonTechnical).toEqual({ achieved: 1, total: 2 });
  });

  it('has no result for a Not applicable control', () => {
    setNotApplicable(idOf('CO 4.1'), 'Not used', 'admin');
    expect(outcomeOf('CO 4.1')).toBeNull();
  });
});

describe('the overall report', () => {
  it('compares the scores with the full assessment before it', () => {
    const first = assess({ ...ALL_PASS, 'PC-1/Antivirus': 'fail' });
    const second = assess(ALL_PASS);
    expect(rows({ kind: 'overall', assessmentId: second }, 'Scores')[0]).toMatchObject({
      score: '100%',
      previous: '75%',
      change: '+25 points',
    });
    expect(rows({ kind: 'overall', assessmentId: first }, 'Scores')[0].previous).toBeUndefined();
    expect(rows({ kind: 'overall' }, 'Scores')[0].change).toBe('No change');
  });

  it('does not compare assessments with other categories or check types', () => {
    assess(ALL_PASS);
    const limited = assess(ALL_PASS, { type: 'full', methods: ['manual'] });
    const query: ReportQuery = { kind: 'overall', assessmentId: limited };
    expect(rows(query, 'Scores')[0].change).toBeUndefined();
    expect(buildReportPreview(query).subtitle).toContain('Not compared with ASM-2026-0001');

    assess(ALL_PASS);
    setFacilityLevel('basic');
    expect(buildReportPreview({ kind: 'overall' }).subtitle).toContain('Not compared');
  });

  it('never shows a control as Compliant when check types were left out', () => {
    const id = assess(ALL_PASS, { type: 'full', methods: ['manual'] });
    const incomplete = rows({ kind: 'overall', assessmentId: id }, 'Not fully assessed controls');
    expect(incomplete.find((row) => row.control.startsWith('CO 4.1'))?.reason).toBe(
      'Some types of checks were left out',
    );
  });

  it('shows results per device and failures by severity', () => {
    const id = assess({ 'PC-1/Antivirus': 'fail', 'PC-1/Screen lock': 'pass' });
    const query: ReportQuery = { kind: 'overall', assessmentId: id };
    expect(rows(query, 'Results per device')).toMatchObject([
      { device: 'PC-1', pass: '1', fail: '1', open: '0' },
      { device: 'PC-2', pass: '0', fail: '0', open: '2' },
    ]);
    expect(rows(query, 'Failed checks by severity')[0]).toEqual({
      severity: 'Critical',
      failed: '1',
    });
    expect(rows({ kind: 'overall' }, 'Findings by severity')[0]).toMatchObject({ open: '1' });
  });

  it('keeps a past report the same after everything changes', () => {
    saveControlReview(idOf('HR 1.1'), { result: 'compliant', note: 'Seen' }, 'admin');
    const id = assess({ ...ALL_PASS, 'PC-1/Antivirus': 'fail' });
    const overall: ReportQuery = { kind: 'overall', assessmentId: id };
    const deviceId = getAssessment(id).devices[0].id;
    const device: ReportQuery = { kind: 'device', assessmentId: id, deviceId };
    const before = [buildReportPreview(overall), buildReportPreview(device)];

    assess(ALL_PASS);
    saveControlReview(idOf('HR 1.1'), { result: 'not_compliant', note: '' }, 'admin');
    setNotApplicable(idOf('CO 4.1'), 'Not used', 'admin');
    getDb().exec('DELETE FROM findings');
    getDb().prepare('SELECT id FROM assessment_scripts').all().forEach((row) => deleteScript(Number(row.id)));
    deleteAssets([pc1]);
    setFacilityLevel('basic');
    expect([buildReportPreview(overall), buildReportPreview(device)]).toEqual(before);
  });

  it('refuses a recheck', () => {
    const id = assess(ALL_PASS, { type: 'device', assetId: pc1, scope: 'all' });
    expect(() => buildReportPreview({ kind: 'overall', assessmentId: id })).toThrow(/full/);
  });

  it('works before anything was assessed', () => {
    expect(rows({ kind: 'overall' }, 'Scores')[0]).toMatchObject({ score: '—' });
  });
});

describe('the device report', () => {
  it('lists the checks of one device, now or in an assessment', () => {
    const id = assess({ 'PC-1/Antivirus': 'fail' });
    assess({ 'PC-1/Antivirus': 'pass' }, { type: 'device', assetId: pc1, scope: 'failed' });
    const deviceId = getAssessment(id).devices[0].id;
    const past = rows({ kind: 'device', assessmentId: id, deviceId }, 'Checks');
    const now = rows({ kind: 'device', deviceId: pc1 }, 'Checks');
    expect(past.map((row) => row.result)).toEqual(['Fail', 'Not assessed']);
    expect(now.map((row) => row.result)).toEqual(['Pass', 'Not assessed']);
  });

  it('refuses an unknown device', () => {
    expect(() => buildReportPreview({ kind: 'device', deviceId: 999 })).toThrow(/device/);
  });
});

it('saves a PDF even with characters its font does not have', async () => {
  setNotApplicable(idOf('HR 1.1'), 'لا ينطبق', 'admin');
  const preview: ReportPreview = buildReportPreview({ kind: 'overall' });
  const pdf = await buildReportPdf(preview, { name: 'عيادة Clinic', address: '' });
  expect(Buffer.from(pdf.slice(0, 4)).toString()).toBe('%PDF');
});
