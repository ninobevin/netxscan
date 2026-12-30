import { afterEach, beforeEach, expect, it } from 'vitest';
import { listAssets } from '../assets/repository';
import type { AppDatabase } from './client';
import { runMigrations } from './migrate';
import { openTestDatabase } from './test-database';

const PC_MAC = '00:14:22:00:00:01';

let db: AppDatabase;
let cleanUp: () => void;

/** Puts the tables back as they were when a device was its IP address. */
const EARLIER_VERSION = `
  PRAGMA foreign_keys = OFF;
  DROP VIEW current_results;
  DROP VIEW applicable_checks;
  DROP TABLE asset_macs;
  DROP TABLE scan_hosts;
  DROP TABLE assets;
  DROP TABLE assessment_devices;
  CREATE TABLE assets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ipv4 TEXT NOT NULL UNIQUE,
    hostname TEXT,
    category_id INTEGER REFERENCES categories(id),
    location_id INTEGER REFERENCES locations(id),
    winrm_ok INTEGER NOT NULL DEFAULT 0,
    os_version TEXT,
    mac_address TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  , category_from_mac INTEGER NOT NULL DEFAULT 0, last_seen_at TEXT);
  CREATE TABLE assessment_devices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    assessment_id INTEGER NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
    asset_id INTEGER REFERENCES assets(id) ON DELETE SET NULL,
    hostname TEXT,
    ipv4 TEXT NOT NULL,
    category_name TEXT,
    location_name TEXT,
    not_checked_reason TEXT CHECK (not_checked_reason IN ('offline', 'no_remote_access')),
    UNIQUE (assessment_id, asset_id)
  );
  CREATE TABLE scan_hosts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scan_id INTEGER NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
    ipv4 TEXT NOT NULL,
    hostname TEXT,
    mac_address TEXT,
    answered INTEGER NOT NULL,
    UNIQUE (scan_id, ipv4)
  );
  INSERT INTO assets (id, ipv4, hostname, mac_address, last_seen_at, created_at, updated_at)
    VALUES (4, '10.0.0.4', 'PC-4', '${PC_MAC}', '2026-12-01', '', ''),
           (7, '10.0.0.7', NULL, NULL, NULL, '', '');
  INSERT INTO scans (id, target, scanned_range, mode, started_by, started_at, cancelled)
    VALUES (1, '10.0.0.0/28', '', 'ping', 'admin', '2026-12-01', 0);
  INSERT INTO scan_hosts (scan_id, ipv4, mac_address, answered)
    VALUES (1, '10.0.0.4', '${PC_MAC}', 1), (1, '10.0.0.7', '3C:EF:8C:00:00:01', 1),
           (1, '10.0.0.9', NULL, 1);
  INSERT INTO assessments (id, series_number, type, started_by, started_at, finished_at)
    VALUES (1, 'ASM-2026-0001', 'full', 'admin', '2026-12-01', '2026-12-02');
  INSERT INTO assessment_devices (id, assessment_id, asset_id, ipv4) VALUES (11, 1, 4, '10.0.0.4');
  INSERT INTO assessment_results
    (assessment_device_id, script_id, control_code, control_title, check_name, result, recorded_at)
    SELECT 11, MIN(id), 'CO 4.1', '', 'Antivirus', 'fail', '2026-12-01' FROM assessment_scripts;
  INSERT INTO findings (script_id, asset_id, title, severity, status, opened_at)
    SELECT MIN(id), 4, 'Antivirus', 'high', 'open', '2026-12-01' FROM assessment_scripts;
  PRAGMA foreign_keys = ON;
`;

beforeEach(async () => {
  ({ db, cleanUp } = await openTestDatabase());
  db.exec(EARLIER_VERSION);
  runMigrations(db);
});

afterEach(() => cleanUp());

it('keeps devices, and their results and findings', () => {
  expect(listAssets()).toMatchObject([
    { id: 4, ipv4: '10.0.0.4', hostname: 'PC-4', lastSeenAt: '2026-12-01', macs: [{ address: PC_MAC }] },
    { id: 7, ipv4: '10.0.0.7', macs: [] },
  ]);
  expect(db.prepare('SELECT asset_id, result FROM current_results').all()).toEqual([
    { asset_id: 4, result: 'fail' },
  ]);
  expect(db.prepare('SELECT asset_id, status FROM findings').all()).toEqual([
    { asset_id: 4, status: 'open' },
  ]);
  expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
});

it('remembers which device each address of a saved scan was', () => {
  const linked = db.prepare('SELECT ipv4, asset_id FROM scan_hosts ORDER BY id').all();
  expect(linked).toEqual([
    { ipv4: '10.0.0.4', asset_id: 4 },
    { ipv4: '10.0.0.7', asset_id: 7 },
    { ipv4: '10.0.0.9', asset_id: null },
  ]);
});

it('changes nothing the next time the app starts', () => {
  const dump = () =>
    ['assets', 'asset_macs', 'scan_hosts', 'assessment_devices'].map((table) =>
      db.prepare(`SELECT * FROM ${table}`).all(),
    );
  const before = dump();
  runMigrations(db);
  expect(dump()).toEqual(before);
});

it('accepts the newer reasons for not checking a device', () => {
  db.exec(`
    INSERT INTO assessments (id, series_number, type, started_by, started_at)
      VALUES (90, 'ASM-2020-0090', 'full', 'admin', '');
    INSERT INTO assessment_devices (assessment_id, ipv4, not_checked_reason)
      VALUES (90, '10.0.0.4', 'not_in_domain');
  `);
  expect(listAssets()[0].inDomain).toBeNull();
});
