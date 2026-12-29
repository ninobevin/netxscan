import { CONTROL_DETAILS } from '../adhics/control-details';
import type { AppDatabase } from './client';

/** Control numbers that earlier versions copied from a mistake in the ADHICS guideline. */
const CORRECTED_CODES = [
  { from: 'CO 2.6', to: 'CO 2.4' },
  { from: 'HI 3.1', to: 'DP 3.1' },
];

const WINDOWS_DEVICE_TYPES = ['Workstation (PC)', 'Workstation (Laptop)'];

function addMissingColumns(db: AppDatabase, table: string, columns: Record<string, string>): void {
  const existing = db
    .prepare(`PRAGMA table_info(${table})`)
    .all()
    .map((row) => String(row.name));
  for (const [name, definition] of Object.entries(columns)) {
    if (!existing.includes(name)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition};`);
    }
  }
}

export function scriptsTableSql(name: string): string {
  return `
    CREATE TABLE IF NOT EXISTS ${name} (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      control_id INTEGER NOT NULL REFERENCES adhics_controls(id),
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      runner TEXT NOT NULL CHECK (runner IN ('winrm', 'nmap', 'manual')),
      severity TEXT NOT NULL DEFAULT 'medium'
        CHECK (severity IN ('critical', 'high', 'medium', 'low')),
      enabled INTEGER NOT NULL DEFAULT 1,
      timeout_sec INTEGER NOT NULL DEFAULT 30,
      body TEXT NOT NULL DEFAULT ''
    );
  `;
}

/**
 * SQLite cannot change a CHECK, so allowing the manual method means copying the table.
 * Foreign keys are off while it is replaced, otherwise dropping it would delete its findings.
 */
function rebuildScriptsTable(db: AppDatabase): void {
  const rebuild = db.transaction(
    () => {
      db.exec(`
        ${scriptsTableSql('assessment_scripts_new')}
        INSERT INTO assessment_scripts_new
          (id, control_id, name, runner, enabled, timeout_sec, body)
        SELECT id, control_id, name, runner, enabled, timeout_sec, body FROM assessment_scripts;
        DROP TABLE assessment_scripts;
        ALTER TABLE assessment_scripts_new RENAME TO assessment_scripts;
      `);
    },
    { foreignKeys: false },
  );
  rebuild(undefined);
}

/** Adds the tables and columns for control and check setup. Existing data is kept. */
export function migrateControlSetup(db: AppDatabase): void {
  addMissingColumns(db, 'adhics_controls', {
    category: `TEXT NOT NULL DEFAULT 'basic'
      CHECK (category IN ('basic', 'transitional', 'advanced'))`,
    technical: 'INTEGER NOT NULL DEFAULT 0',
    needs_evidence: 'INTEGER NOT NULL DEFAULT 1',
    requirement: `TEXT NOT NULL DEFAULT ''`,
    not_applicable_reason: 'TEXT',
    not_applicable_by: 'TEXT',
    not_applicable_at: 'TEXT',
  });
  addMissingColumns(db, 'assessments', {
    level: `TEXT CHECK (level IN ('basic', 'transitional', 'advanced'))`,
    methods: `TEXT NOT NULL DEFAULT 'winrm,nmap,manual'`,
  });
  addMissingColumns(db, 'assessment_results', {
    method: `TEXT CHECK (method IN ('winrm', 'nmap', 'manual'))`,
    instructions: `TEXT NOT NULL DEFAULT ''`,
  });

  const hasSeverity = db
    .prepare('PRAGMA table_info(assessment_scripts)')
    .all()
    .some((column) => column.name === 'severity');
  if (!hasSeverity) {
    rebuildScriptsTable(db);
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS script_device_types (
      script_id INTEGER NOT NULL REFERENCES assessment_scripts(id) ON DELETE CASCADE,
      category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
      PRIMARY KEY (script_id, category_id)
    );

    CREATE TABLE IF NOT EXISTS assessment_controls (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      assessment_id INTEGER NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
      control_id INTEGER REFERENCES adhics_controls(id) ON DELETE SET NULL,
      code TEXT NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      technical INTEGER NOT NULL,
      needs_evidence INTEGER NOT NULL,
      not_applicable_reason TEXT,
      not_applicable_by TEXT,
      not_applicable_at TEXT,
      UNIQUE (assessment_id, control_id)
    );

    INSERT OR IGNORE INTO app_meta (key, value) VALUES ('adhics_level', 'transitional');
  `);
}

/** Gives checks without device types a starting set: Windows PCs for WinRM, every type for nmap. */
export function setDefaultDeviceTypes(db: AppDatabase): void {
  const windowsTypes = WINDOWS_DEVICE_TYPES.map(() => '?').join(', ');
  db.prepare(
    `INSERT INTO script_device_types (script_id, category_id)
     SELECT s.id, t.id
       FROM assessment_scripts s
       JOIN categories t ON s.runner = 'nmap' OR t.name IN (${windowsTypes})
      WHERE NOT EXISTS (SELECT 1 FROM script_device_types x WHERE x.script_id = s.id)`,
  ).run(...WINDOWS_DEVICE_TYPES);
}

export function correctControlCodes(db: AppDatabase): void {
  const rename = db.prepare(
    `UPDATE adhics_controls SET code = ?
      WHERE code = ? AND NOT EXISTS (SELECT 1 FROM adhics_controls WHERE code = ?)`,
  );
  for (const { from, to } of CORRECTED_CODES) {
    rename.run(to, from, to);
  }
}

/**
 * Fills in the category, requirement text and starting settings of the ADHICS controls.
 * A control that the facility added itself becomes technical if it already has scripts.
 */
export function fillControlDetails(db: AppDatabase): void {
  const fill = db.transaction(() => {
    db.exec(`
      UPDATE adhics_controls SET technical = 1
       WHERE id IN (SELECT control_id FROM assessment_scripts);
    `);
    const update = db.prepare(
      `UPDATE adhics_controls
          SET category = ?, technical = ?, needs_evidence = ?, requirement = ?
        WHERE code = ?`,
    );
    for (const control of CONTROL_DETAILS) {
      update.run(
        control.category,
        control.technical ? 1 : 0,
        control.needsEvidence ? 1 : 0,
        control.requirement,
        control.code,
      );
    }
  });
  fill(undefined);
}
