import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeDatabase, initializeDatabase, type AppDatabase } from './client';
import { runMigrations } from './migrate';

/** The result tables as they were before assessments, with one result on one device. */
const OLD_DATABASE = `
  CREATE TABLE assets (
    id INTEGER PRIMARY KEY AUTOINCREMENT, ipv4 TEXT NOT NULL UNIQUE, hostname TEXT,
    category_id INTEGER, location_id INTEGER, winrm_ok INTEGER NOT NULL DEFAULT 0,
    os_version TEXT, mac_address TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE TABLE app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE adhics_domains (
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL
  );
  CREATE TABLE adhics_families (
    id INTEGER PRIMARY KEY AUTOINCREMENT, domain_id INTEGER NOT NULL REFERENCES adhics_domains(id),
    code TEXT NOT NULL, title TEXT NOT NULL, UNIQUE (domain_id, code)
  );
  CREATE TABLE adhics_controls (
    id INTEGER PRIMARY KEY AUTOINCREMENT, family_id INTEGER NOT NULL REFERENCES adhics_families(id),
    code TEXT NOT NULL UNIQUE, title TEXT NOT NULL, tags TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '', status TEXT NOT NULL
  );
  CREATE TABLE assessment_scripts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    control_id INTEGER NOT NULL REFERENCES adhics_controls(id),
    name TEXT NOT NULL, runner TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1,
    timeout_sec INTEGER NOT NULL DEFAULT 30, body TEXT NOT NULL DEFAULT '',
    last_result TEXT CHECK (last_result IN ('pass', 'fail'))
  );
  CREATE TABLE findings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    script_id INTEGER NOT NULL UNIQUE REFERENCES assessment_scripts(id),
    asset_id INTEGER REFERENCES assets(id),
    title TEXT NOT NULL, severity TEXT NOT NULL, status TEXT NOT NULL
  );
  CREATE TABLE assessment_batches (
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL UNIQUE, started_at TEXT NOT NULL
  );
  CREATE TABLE assessment_results (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    batch_id INTEGER NOT NULL REFERENCES assessment_batches(id),
    script_id INTEGER NOT NULL REFERENCES assessment_scripts(id),
    asset_id INTEGER REFERENCES assets(id), result TEXT NOT NULL, created_at TEXT NOT NULL
  );
  INSERT INTO app_meta VALUES ('adhics_catalog_version', 'v2');
  INSERT INTO assets (ipv4, hostname, created_at, updated_at) VALUES ('10.0.0.5', 'PC-5', '', '');
  INSERT INTO adhics_domains (code, name) VALUES ('1', 'Domain');
  INSERT INTO adhics_families (domain_id, code, title) VALUES (1, 'CO 1', 'Family');
  INSERT INTO adhics_controls (family_id, code, title, status)
    VALUES (1, 'CO 1.1', 'Control', 'not_assessed');
  INSERT INTO assessment_scripts (control_id, name, runner, body, last_result)
    VALUES (1, 'My check', 'winrm', 'my script', 'fail');
  INSERT INTO assessment_batches (code, started_at) VALUES ('OLD', '');
  INSERT INTO assessment_results (batch_id, script_id, asset_id, result, created_at)
    VALUES (1, 1, 1, 'fail', '');
  INSERT INTO findings (script_id, asset_id, title, severity, status)
    VALUES (1, 1, 'Old finding', 'medium', 'open');
`;

let folder: string;
let db: AppDatabase;

function count(table: string): number {
  return Number(db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.n);
}

function backups(): string[] {
  return fs.readdirSync(folder).filter((name) => name.startsWith('netxscan-backup-'));
}

beforeEach(async () => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'netxscan-'));
  db = await initializeDatabase(path.join(folder, 'netxscan.sqlite'));
});

afterEach(() => {
  vi.restoreAllMocks();
  closeDatabase();
  fs.rmSync(folder, { recursive: true, force: true });
});

describe('clearing results saved before assessments', () => {
  it('backs up the database, then removes only old results', async () => {
    db.exec(OLD_DATABASE);
    runMigrations(db);

    expect(count('findings')).toBe(0);
    expect(count('assessment_results')).toBe(0);
    expect(count('assets')).toBe(1);
    expect(db.prepare('SELECT * FROM assessment_scripts').all()).toEqual([
      expect.objectContaining({ name: 'My check', body: 'my script' }),
    ]);

    expect(backups()).toHaveLength(1);
    closeDatabase();
    db = await initializeDatabase(path.join(folder, backups()[0]));
    expect(count('findings')).toBe(1);
    expect(count('assessment_batches')).toBe(1);
  });

  it('removes nothing when the backup fails', () => {
    db.exec(OLD_DATABASE);
    vi.spyOn(db, 'backup').mockImplementation(() => {
      throw new Error('Disk full');
    });

    expect(() => runMigrations(db)).toThrow('Disk full');
    expect(count('findings')).toBe(1);
    expect(count('assessment_results')).toBe(1);
  });

  it('runs only once', () => {
    db.exec(OLD_DATABASE);
    runMigrations(db);
    runMigrations(db);
    expect(backups()).toHaveLength(1);
  });

  it('does not back up a new database', () => {
    runMigrations(db);
    expect(backups()).toHaveLength(0);
  });
});

describe('foreign key checks', () => {
  it('stay on after the database is saved', () => {
    runMigrations(db);
    expect(db.prepare('PRAGMA foreign_keys').get()).toEqual({ foreign_keys: 1 });
    expect(() =>
      db
        .prepare(
          `INSERT INTO assessment_devices (assessment_id, asset_id, ipv4) VALUES (999, 999, '')`,
        )
        .run(),
    ).toThrow(/FOREIGN KEY/);
  });
});
