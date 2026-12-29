import { backupPath } from './clear-old-results';
import type { AppDatabase } from './client';

/** Scripts that earlier versions added. They returned a fixed result without checking anything. */
export const SAMPLE_SCRIPTS = [
  {
    controlCode: 'CO 12.3',
    name: 'Wireless encryption present',
    result: 'pass',
    summary: 'Wireless profile uses WPA2 or stronger.',
  },
  {
    controlCode: 'CO 2.1',
    name: 'OS build vs clinic baseline',
    result: 'fail',
    summary: 'OS build is older than clinic baseline.',
  },
  {
    controlCode: 'CO 4.1',
    name: 'Antivirus real-time protection',
    result: 'fail',
    summary: 'Real-time anti-malware is not enabled.',
  },
  {
    controlCode: 'AC 6.1',
    name: 'Secure log-on banner',
    result: 'pass',
    summary: 'Interactive logon banner is configured.',
  },
  {
    controlCode: 'AM 2.1',
    name: 'Hostname recorded in inventory',
    result: 'fail',
    summary: 'Hostname is empty or does not match inventory.',
  },
  {
    controlCode: 'HR 3.3',
    name: 'Security awareness training current',
    result: 'pass',
    summary: 'Awareness training completion is recorded.',
  },
];

/** The company details that earlier versions filled in. */
export const SAMPLE_COMPANY = {
  name: 'Al Noor Dental Clinic',
  address: 'Khalifa City, Abu Dhabi',
  contact: 'it@alnoordental.local',
};

/** The exact text of a sample script, so that a script someone has edited does not match. */
export function sampleScriptBody(script: (typeof SAMPLE_SCRIPTS)[number]): string {
  return [
    'Invoke-Command -ComputerName {{ComputerName}} -ScriptBlock {',
    '  $out = [ordered]@{',
    `    controlId = '${script.controlCode}'`,
    `    result    = '${script.result}'`,
    `    summary   = '${script.summary}'`,
    "    evidence  = @('hostname=' + $env:COMPUTERNAME)",
    '  }',
    '  $out | ConvertTo-Json -Compress',
    '}',
  ].join('\n');
}

/** Unedited sample scripts, except those an unfinished assessment still needs. */
function findSampleScriptIds(db: AppDatabase): number[] {
  const find = db.prepare(
    `SELECT s.id FROM assessment_scripts s
      WHERE s.name = ? AND s.body = ?
        AND NOT EXISTS (
          SELECT 1 FROM assessment_results r
            JOIN assessment_devices d ON d.id = r.assessment_device_id
            JOIN assessments a ON a.id = d.assessment_id
           WHERE r.script_id = s.id AND a.finished_at IS NULL
        )`,
  );
  return SAMPLE_SCRIPTS.flatMap((script) =>
    find.all(script.name, sampleScriptBody(script)).map((row) => Number(row.id)),
  );
}

function removeSampleScripts(db: AppDatabase, at: Date): void {
  const ids = findSampleScriptIds(db);
  if (ids.length === 0) {
    return;
  }
  const hasResults = db.prepare('SELECT 1 FROM assessment_results WHERE script_id = ?');
  if (ids.some((id) => hasResults.get(id))) {
    db.backup(backupPath(db.filePath, at));
  }
  const remove = db.transaction(() => {
    const deleteScript = db.prepare('DELETE FROM assessment_scripts WHERE id = ?');
    ids.forEach((id) => deleteScript.run(id));
  });
  remove(undefined);
}

function removeSampleCompany(db: AppDatabase): void {
  db.prepare(
    `UPDATE company_profile SET name = '', address = '', contact = ''
      WHERE name = ? AND address = ? AND contact = ?`,
  ).run(SAMPLE_COMPANY.name, SAMPLE_COMPANY.address, SAMPLE_COMPANY.contact);
}

/**
 * Removes sample data that earlier versions saved, and keeps anything a person has changed.
 * Deleting a script also deletes its findings, so the database is backed up first when a sample
 * script has results. Finished assessments keep their results.
 */
export function removeSampleData(db: AppDatabase, at = new Date()): void {
  removeSampleScripts(db, at);
  removeSampleCompany(db);
}
