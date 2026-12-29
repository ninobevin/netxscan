import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BASIC_CHECKS } from '../adhics/basic-checks';
import { deleteScript, listScripts } from '../adhics/repository';
import type { AppDatabase } from './client';
import { runMigrations } from './migrate';
import { openTestDatabase } from './test-database';

const TLS_CHECK = 'TLS 1.0 disabled (Schannel)';
const ANTIVIRUS = 'Antivirus is on and up to date';

let db: AppDatabase;
let cleanUp: () => void;

/** Takes the database back to before the basic checks were added. */
function removeBasicChecks(): void {
  db.exec(`
    DELETE FROM assessment_scripts;
    DELETE FROM app_meta WHERE key = 'basic_checks_added';
  `);
}

function findCheck(name: string) {
  return listScripts().find((script) => script.name === name);
}

beforeEach(async () => {
  ({ db, cleanUp } = await openTestDatabase());
});

afterEach(() => cleanUp());

describe('adding the basic checks', () => {
  it('adds every check with its device types to a new database', () => {
    expect(listScripts().map((script) => script.name).sort()).toEqual(
      [TLS_CHECK, ...BASIC_CHECKS.map((check) => check.name)].sort(),
    );
    for (const check of BASIC_CHECKS) {
      expect(findCheck(check.name)).toMatchObject({
        controlCode: check.controlCode,
        runner: check.runner,
        severity: check.severity,
        enabled: true,
      });
      expect(findCheck(check.name)?.deviceTypeIds).toHaveLength(check.deviceTypes.length);
    }
  });

  it('adds them to a database from an earlier version, without the TLS check it no longer has', () => {
    removeBasicChecks();
    runMigrations(db);
    expect(listScripts()).toHaveLength(BASIC_CHECKS.length);
    expect(findCheck(TLS_CHECK)).toBeUndefined();
  });

  it('does not bring back a deleted check or undo an edit', () => {
    deleteScript(Number(findCheck(ANTIVIRUS)?.id));
    db.exec(`UPDATE assessment_scripts SET body = 'my script' WHERE name = 'AutoRun is off';`);
    runMigrations(db);
    expect(findCheck(ANTIVIRUS)).toBeUndefined();
    expect(findCheck('AutoRun is off')?.body).toBe('my script');
  });

  it('keeps a check that already has the same name on the same control', () => {
    removeBasicChecks();
    db.exec(`
      INSERT INTO assessment_scripts (control_id, name, runner, body)
        SELECT id, 'antivirus is ON and up to date', 'winrm', 'my script'
          FROM adhics_controls WHERE code = 'CO 4.1';
    `);
    runMigrations(db);
    expect(findCheck(ANTIVIRUS)).toBeUndefined();
    expect(findCheck('antivirus is ON and up to date')?.body).toBe('my script');
  });

  it('skips a control that an administrator made non-technical', () => {
    removeBasicChecks();
    db.exec(`UPDATE adhics_controls SET technical = 0 WHERE code = 'CO 4.1';`);
    runMigrations(db);
    expect(listScripts().some((script) => script.controlCode === 'CO 4.1')).toBe(false);
  });
});

describe('the basic checks', () => {
  it('cover every Basic and Transitional technical control except AM 4.4', () => {
    const covered = new Set(BASIC_CHECKS.map((check) => check.controlCode));
    const missing = db
      .prepare('SELECT code FROM scoped_controls WHERE technical = 1')
      .all()
      .map((row) => String(row.code))
      .filter((code) => !covered.has(code));
    expect(missing).toEqual(['AM 4.4']);
  });

  it.each(BASIC_CHECKS.filter((check) => check.runner !== 'manual'))(
    '$name can return pass, fail and error, and only reads settings',
    ({ body, controlCode }) => {
      expect(body).toContain('{{ComputerName}}');
      expect(body).toContain(`controlId = '${controlCode}'`);
      expect(body).toContain(`$result = 'pass'`);
      expect(body).toContain(`$result = 'fail'`);
      expect(body).toContain(`$result = 'error'`);
      expect(body).not.toMatch(
        /\bNew-Item|\b(Set|Remove|Clear|Enable|Disable|Start|Stop|Restart|Install|Uninstall|Out-File|Add)-/,
      );
      // Windows PowerShell 5.1 can misread other characters.
      expect(body).toMatch(/^[\x20-\x7E\n]*$/);
    },
  );
});
