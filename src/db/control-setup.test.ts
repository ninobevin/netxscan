import { afterEach, beforeEach, expect, it } from 'vitest';
import { listAdhicsTree, listFindings, listScripts } from '../adhics/repository';
import { getAssessment } from '../assessment/repository';
import type { AppDatabase } from './client';
import { runMigrations } from './migrate';
import { openTestDatabase } from './test-database';
import { dropViews } from './views';

let db: AppDatabase;
let cleanUp: () => void;

/** Takes a new database back to the previous version's tables and control numbers. */
function restorePreviousVersion(): void {
  dropViews(db);
  const downgrade = db.transaction(
    () =>
      db.exec(`
        DROP TABLE assessment_controls;
        DROP TABLE script_device_types;
        DROP TABLE assessment_scripts;
        CREATE TABLE assessment_scripts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          control_id INTEGER NOT NULL REFERENCES adhics_controls(id),
          name TEXT NOT NULL,
          runner TEXT NOT NULL CHECK (runner IN ('winrm', 'nmap')),
          enabled INTEGER NOT NULL DEFAULT 1,
          timeout_sec INTEGER NOT NULL DEFAULT 30,
          body TEXT NOT NULL DEFAULT ''
        );
        ALTER TABLE adhics_controls DROP COLUMN category;
        ALTER TABLE adhics_controls DROP COLUMN technical;
        ALTER TABLE adhics_controls DROP COLUMN needs_evidence;
        ALTER TABLE adhics_controls DROP COLUMN requirement;
        ALTER TABLE adhics_controls DROP COLUMN not_applicable_reason;
        ALTER TABLE adhics_controls DROP COLUMN not_applicable_by;
        ALTER TABLE adhics_controls DROP COLUMN not_applicable_at;
        ALTER TABLE assessments DROP COLUMN level;
        ALTER TABLE assessments DROP COLUMN methods;
        ALTER TABLE assessment_results DROP COLUMN method;
        ALTER TABLE assessment_results DROP COLUMN instructions;
        UPDATE adhics_controls SET code = 'CO 2.6' WHERE code = 'CO 2.4';
        UPDATE adhics_controls SET code = 'HI 3.1' WHERE code = 'DP 3.1';
        DELETE FROM app_meta WHERE key = 'adhics_level';
        UPDATE app_meta SET value = 'v2' WHERE value = 'v2.1';
      `),
    { foreignKeys: false },
  );
  downgrade(undefined);
}

function addPreviousData(): void {
  db.exec(`
    INSERT INTO assessment_scripts (id, control_id, name, runner)
      SELECT 1, id, 'Separate test network', 'nmap' FROM adhics_controls WHERE code = 'CO 2.6';
    INSERT INTO assessment_scripts (id, control_id, name, runner, body)
      SELECT 2, id, 'Antivirus', 'winrm', 'my script' FROM adhics_controls WHERE code = 'CO 4.1';
    INSERT INTO assets (id, ipv4, hostname, category_id, created_at, updated_at)
      SELECT 1, '10.0.0.1', 'PC-1', id, '', '' FROM categories WHERE name = 'Workstation (PC)';
    INSERT INTO findings (script_id, asset_id, title, severity, status, opened_at)
      VALUES (2, 1, 'Antivirus', 'medium', 'acknowledged', '2026-12-01T08:00:00Z');
    INSERT INTO assessments (id, series_number, type, started_by, started_at)
      VALUES (1, 'ASM-2026-0001', 'full', 'admin', '2026-12-01T08:00:00Z');
    INSERT INTO assessment_devices (id, assessment_id, asset_id, ipv4) VALUES (1, 1, 1, '10.0.0.1');
    INSERT INTO assessment_results
      (assessment_device_id, script_id, control_code, control_title, check_name, result)
      VALUES (1, 2, 'CO 4.1', 'Protection', 'Antivirus', 'fail');
  `);
}

beforeEach(async () => {
  ({ db, cleanUp } = await openTestDatabase());
  restorePreviousVersion();
  addPreviousData();
  runMigrations(db);
});

afterEach(() => cleanUp());

it('corrects the two control numbers and keeps what is linked to them', () => {
  const codes = db.prepare('SELECT code FROM adhics_controls').all().map((row) => row.code);
  expect(codes).toHaveLength(131);
  expect(codes).toEqual(expect.arrayContaining(['CO 2.4', 'DP 3.1']));
  const moved = listScripts().find((script) => script.name === 'Separate test network');
  expect(moved?.controlCode).toBe('CO 2.4');
});

it('keeps scripts and findings, and gives scripts a starting setup', () => {
  const antivirus = listScripts().find((script) => script.name === 'Antivirus');
  expect(antivirus).toMatchObject({ id: 2, body: 'my script', severity: 'medium' });
  expect(antivirus?.deviceTypeIds).toHaveLength(2);
  expect(listFindings()).toEqual([
    expect.objectContaining({ title: 'Antivirus', status: 'acknowledged' }),
  ]);
  expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
});

it('records the categories and check types of an assessment in progress and keeps its results', () => {
  const assessment = getAssessment(1);
  expect(assessment.level).toBe('transitional');
  expect(assessment.methods).toEqual(['winrm', 'nmap', 'manual']);
  expect(assessment.counts.fail).toBe(1);
});

it('does not reset an administrator’s changes when the app starts again', () => {
  db.exec(`
    UPDATE adhics_controls SET technical = 0 WHERE code = 'CO 4.1';
    UPDATE app_meta SET value = 'basic' WHERE key = 'adhics_level';
  `);
  runMigrations(db);
  const controls = listAdhicsTree().flatMap((domain) =>
    domain.families.flatMap((family) => family.controls),
  );
  expect(controls).toHaveLength(58);
  expect(
    db.prepare(`SELECT technical FROM adhics_controls WHERE code = 'CO 4.1'`).get()?.technical,
  ).toBe(0);
});
