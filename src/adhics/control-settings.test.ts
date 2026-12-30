import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  finishAssessment,
  getAssessment,
  getStartOverview,
  recordManualResult,
  startAssessment,
} from '../assessment/repository';
import { getDb } from '../db/client';
import { openTestDatabase } from '../db/test-database';
import { buildReportPreview } from '../report/queries';
import type { ReportPreview } from '../shared/report-types';
import { CONTROL_DETAILS } from './control-details';
import {
  countControlsByCategory,
  saveControlSettings,
  setFacilityLevel,
  setNotApplicable,
} from './control-settings';
import { listAdhicsTree, listFindings, listScripts, saveScript } from './repository';

let cleanUp: () => void;
let antivirus: number;

function idOf(table: 'adhics_controls' | 'categories', column: 'code' | 'name', value: string) {
  return Number(getDb().prepare(`SELECT id FROM ${table} WHERE ${column} = ?`).get(value)?.id);
}

function controlId(code: string): number {
  return idOf('adhics_controls', 'code', code);
}

function deviceTypeId(name: string): number {
  return idOf('categories', 'name', name);
}

function addAsset(hostname: string, deviceType: string | null): void {
  getDb()
    .prepare(
      `INSERT INTO assets (ipv4, hostname, category_id, created_at, updated_at)
       VALUES (?, ?, ?, '', '')`,
    )
    .run(`ip-${hostname}`, hostname, deviceType && deviceTypeId(deviceType));
}

function check(controlCode: string, name: string, ...deviceTypes: string[]) {
  return {
    controlId: controlId(controlCode),
    name,
    description: `How to check ${name}`,
    runner: 'manual' as const,
    severity: 'high' as const,
    deviceTypeIds: deviceTypes.map(deviceTypeId),
    enabled: true,
    timeoutSec: 30,
    body: '',
  };
}

function addCheck(...input: Parameters<typeof check>): number {
  const scripts = saveScript(check(...input));
  return Number(scripts.find((script) => script.name === input[1])?.id);
}

function checksByDevice(assessmentId: number): Record<string, string[]> {
  return Object.fromEntries(
    getAssessment(assessmentId).devices.map((device) => [
      device.hostname,
      device.checks.map((item) => item.checkName),
    ]),
  );
}

function failEverything(assessmentId: number): void {
  getAssessment(assessmentId).devices.forEach((device) =>
    device.checks.forEach((item) => recordManualResult(item.id, 'fail')),
  );
}

function assessmentReport(assessmentId: number): ReportPreview {
  return buildReportPreview({ kind: 'findings', assessmentId });
}

function visibleCodes(): string[] {
  return listAdhicsTree().flatMap((domain) =>
    domain.families.flatMap((family) => family.controls.map((control) => control.code)),
  );
}

beforeEach(async () => {
  ({ cleanUp } = await openTestDatabase());
  getDb().exec('DELETE FROM assessment_scripts;');
  addAsset('PC', 'Workstation (PC)');
  addAsset('PRINTER', 'Printer');
  addAsset('UNKNOWN', null);
  antivirus = addCheck('CO 4.1', 'Antivirus', 'Workstation (PC)');
  addCheck('AC 5.4', 'Open ports', 'Workstation (PC)', 'Printer');
  addCheck('AC 5.2', 'Advanced check', 'Workstation (PC)');
});

afterEach(() => cleanUp());

describe('the ADHICS controls', () => {
  it('match the categories in the standard', () => {
    expect(countControlsByCategory()).toEqual({ basic: 58, transitional: 40, advanced: 33 });
    expect(CONTROL_DETAILS.every((control) => control.requirement.length > 0)).toBe(true);
  });

  it('show Basic and Transitional by default, and hide the rest without deleting it', () => {
    expect(visibleCodes()).toHaveLength(98);
    expect(listScripts().map((script) => script.name)).not.toContain('Advanced check');
    setFacilityLevel('advanced');
    expect(visibleCodes()).toHaveLength(131);
    expect(listScripts().map((script) => script.name)).toContain('Advanced check');
    setFacilityLevel('basic');
    expect(visibleCodes()).toHaveLength(58);
  });
});

describe('a check', () => {
  it('must belong to a technical control and have a device type', () => {
    expect(() => saveScript(check('HR 1.1', 'Policy', 'Printer'))).toThrow(/non-technical/);
    expect(() => saveScript(check('CO 4.1', 'No type'))).toThrow(/device type/);
  });

  it('keeps who approved an AI script until it becomes a manual check', () => {
    const script = { ...check('CO 4.1', 'By AI', 'Printer'), runner: 'nmap' as const, body: 'x' };
    const approval = () => listScripts().find((item) => item.name === 'By AI')?.aiApproval;
    const id = saveScript(script, 'admin').find((item) => item.name === 'By AI')?.id;
    expect(approval()).toEqual({ by: 'admin', at: expect.any(String) });
    saveScript({ ...script, id, body: 'y' });
    expect(approval()?.by).toBe('admin');
    saveScript({ ...script, id, runner: 'manual' });
    expect(approval()).toBeNull();
  });

  it('gives its severity to findings, including open ones when it changes', () => {
    const { id } = startAssessment({ type: 'full' }, 'admin');
    failEverything(id);
    finishAssessment(id);
    const severity = () => listFindings().find((item) => item.scriptId === antivirus)?.severity;
    expect(severity()).toBe('high');
    saveScript({
      ...check('CO 4.1', 'Antivirus', 'Workstation (PC)'),
      id: antivirus,
      severity: 'critical',
    });
    expect(severity()).toBe('critical');
  });
});

describe('a full assessment', () => {
  it('gives each device only the checks for its type and the selected categories', () => {
    const { id, level } = startAssessment({ type: 'full' }, 'admin');
    expect(level).toBe('transitional');
    expect(checksByDevice(id)).toEqual({
      PC: expect.arrayContaining(['Antivirus', 'Open ports']),
      PRINTER: ['Open ports'],
      UNKNOWN: [],
    });
    expect(getAssessment(id).counts.notAssessed).toBe(3);
  });

  it('names the devices without a type before it starts', () => {
    expect(getStartOverview().devicesWithoutType).toEqual(['UNKNOWN']);
  });

  it('leaves out the checks of a control set to non-technical', () => {
    saveControlSettings({ id: controlId('AC 5.4'), technical: false, needsEvidence: true });
    const { id } = startAssessment({ type: 'full' }, 'admin');
    expect(checksByDevice(id)).toEqual({ PC: ['Antivirus'], PRINTER: [], UNKNOWN: [] });
  });

  it('is unchanged after it is finished and the setup changes', () => {
    const { id } = startAssessment({ type: 'full' }, 'admin');
    failEverything(id);
    finishAssessment(id);
    const before = getAssessment(id);
    const reportBefore = assessmentReport(id);

    setFacilityLevel('basic');
    setNotApplicable(controlId('AC 5.4'), 'Not used', 'admin');
    saveControlSettings({ id: controlId('CO 4.1'), technical: false, needsEvidence: true });

    expect(getAssessment(id)).toEqual(before);
    expect(assessmentReport(id)).toEqual(reportBefore);
    expect(reportBefore.subtitle).toContain('Basic and Transitional controls');
    expect(listFindings()).toEqual([]);

    setFacilityLevel('transitional');
    expect(listFindings()).toEqual([]);
    saveControlSettings({ id: controlId('CO 4.1'), technical: true, needsEvidence: true });
    expect(listFindings()).toHaveLength(1);
  });
});

describe('a Not applicable control', () => {
  it('needs a reason', () => {
    expect(() => setNotApplicable(controlId('AC 5.4'), '  ', 'admin')).toThrow(/reason/);
  });

  it('leaves new assessments but is listed in the report', () => {
    setNotApplicable(controlId('AC 5.4'), 'No network', 'admin');
    const { id } = startAssessment({ type: 'full' }, 'admin');
    expect(checksByDevice(id).PRINTER).toEqual([]);
    failEverything(id);
    finishAssessment(id);
    const section = assessmentReport(id).sections.find(
      (item) => item.heading === 'Not applicable controls',
    );
    expect(section?.rows).toEqual([
      expect.objectContaining({ reason: 'No network', markedBy: 'admin' }),
    ]);
  });

  it('updates the assessment in progress when it is marked and unmarked', () => {
    const { id } = startAssessment({ type: 'full' }, 'admin');
    failEverything(id);
    setNotApplicable(controlId('AC 5.4'), 'No network', 'admin');
    expect(checksByDevice(id)).toEqual({ PC: ['Antivirus'], PRINTER: [], UNKNOWN: [] });
    expect(getAssessment(id).notApplicable.map((item) => item.code)).toEqual(['AC 5.4']);

    setNotApplicable(controlId('AC 5.4'), null, 'admin');
    expect(checksByDevice(id).PRINTER).toEqual(['Open ports']);
    expect(getAssessment(id).notApplicable).toEqual([]);
    expect(getAssessment(id).counts).toMatchObject({ fail: 1, notAssessed: 2 });
  });
});
