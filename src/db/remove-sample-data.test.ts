import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listFindings, listScripts } from '../adhics/repository';
import {
  finishAssessment,
  getAssessment,
  recordManualResult,
  startAssessment,
} from '../assessment/repository';
import { getCompanyProfile, updateCompanyProfile } from '../company/repository';
import type { AppDatabase } from './client';
import { runMigrations } from './migrate';
import { SAMPLE_COMPANY, SAMPLE_SCRIPTS, sampleScriptBody } from './remove-sample-data';
import { setDefaultDeviceTypes } from './control-setup';
import { openTestDatabase } from './test-database';

const STARTER = 'TLS 1.0 disabled (Schannel)';

let db: AppDatabase;
let cleanUp: () => void;

/** Adds the six sample scripts the way earlier versions did. */
function addSampleScripts(): void {
  for (const script of SAMPLE_SCRIPTS) {
    db.prepare(
      `INSERT INTO assessment_scripts (control_id, name, runner, body)
       SELECT id, ?, 'winrm', ? FROM adhics_controls WHERE code = ?`,
    ).run(script.name, sampleScriptBody(script), script.controlCode);
  }
  setDefaultDeviceTypes(db);
  db.exec(`UPDATE adhics_controls SET technical = 1 WHERE code = 'HR 3.3';`);
}

/** Starts an assessment of one device and fails every check. */
function failEveryCheck(): number {
  db.prepare(
    `INSERT INTO assets (ipv4, hostname, category_id, created_at, updated_at)
     SELECT '10.0.0.1', 'PC-1', id, '', '' FROM categories WHERE name = 'Workstation (PC)'`,
  ).run();
  const assessment = startAssessment({ type: 'full' }, 'admin');
  assessment.devices[0].checks.forEach((check) => recordManualResult(check.id, 'fail'));
  return assessment.id;
}

function scriptNames(): string[] {
  return listScripts().map((script) => script.name);
}

function backups(): string[] {
  return fs
    .readdirSync(path.dirname(db.filePath))
    .filter((name) => name.startsWith('netxscan-backup-'));
}

beforeEach(async () => {
  ({ db, cleanUp } = await openTestDatabase());
});

afterEach(() => {
  vi.restoreAllMocks();
  cleanUp();
});

describe('a new database', () => {
  it('has only the working starter script and no company details', () => {
    expect(scriptNames()).toEqual([STARTER]);
    expect(getCompanyProfile()).toMatchObject({ name: '', address: '', contact: '' });
  });

  it('does not bring back a deleted starter script', () => {
    db.exec('DELETE FROM assessment_scripts;');
    runMigrations(db);
    expect(scriptNames()).toEqual([]);
  });
});

describe('sample scripts from earlier versions', () => {
  it('are removed without a backup when they have no results', () => {
    addSampleScripts();
    expect(scriptNames()).toHaveLength(7);
    runMigrations(db);
    expect(scriptNames()).toEqual([STARTER]);
    expect(backups()).toHaveLength(0);
  });

  it('are kept when someone has edited them', () => {
    addSampleScripts();
    db.exec(`
      UPDATE assessment_scripts SET body = 'my check' WHERE name = 'Secure log-on banner';
      UPDATE assessment_scripts SET name = 'My antivirus check'
       WHERE name = 'Antivirus real-time protection';
    `);
    runMigrations(db);
    expect(scriptNames().sort()).toEqual(['My antivirus check', 'Secure log-on banner', STARTER]);
  });

  it('are backed up before removal when they have results, which stay in the assessment', () => {
    addSampleScripts();
    const assessmentId = failEveryCheck();
    finishAssessment(assessmentId);
    expect(listFindings()).toHaveLength(7);

    runMigrations(db);

    expect(backups()).toHaveLength(1);
    expect(listFindings().map((finding) => finding.title)).toEqual([STARTER]);
    expect(getAssessment(assessmentId).counts.fail).toBe(7);
  });

  it('stay when the backup fails', () => {
    addSampleScripts();
    finishAssessment(failEveryCheck());
    vi.spyOn(db, 'backup').mockImplementation(() => {
      throw new Error('Disk full');
    });
    expect(() => runMigrations(db)).toThrow('Disk full');
    expect(scriptNames()).toHaveLength(7);
  });

  it('stay until an unfinished assessment that uses them is finished', () => {
    addSampleScripts();
    const assessmentId = failEveryCheck();
    runMigrations(db);
    expect(scriptNames()).toHaveLength(7);

    finishAssessment(assessmentId);
    runMigrations(db);
    expect(scriptNames()).toEqual([STARTER]);
  });
});

describe('sample company details from earlier versions', () => {
  it('are cleared', () => {
    updateCompanyProfile({ ...SAMPLE_COMPANY, notes: '', logoDataUrl: null });
    runMigrations(db);
    expect(getCompanyProfile()).toMatchObject({ name: '', address: '', contact: '' });
  });

  it('are kept when someone has changed any of them', () => {
    const edited = { ...SAMPLE_COMPANY, name: 'My Clinic' };
    updateCompanyProfile({ ...edited, notes: '', logoDataUrl: null });
    runMigrations(db);
    expect(getCompanyProfile()).toMatchObject(edited);
  });
});
