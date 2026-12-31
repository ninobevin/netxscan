import bcrypt from 'bcryptjs';
import { migrateAccountSecurity, SUPPORT_DEFAULT_PASSWORD } from './account-security';
import type { AppDatabase } from './client';
import { addBasicChecks } from './add-basic-checks';
import { clearOldResults } from './clear-old-results';
import { ADHICS_CATALOG_V2, ADHICS_CATALOG_VERSION } from '../adhics/catalog-v2';
import { fillMissingDeviceTypes } from '../assets/repository';
import { STARTER_SCRIPT } from '../adhics/starter-script';
import { recordControlsForOpenAssessments } from '../assessment/coverage';
import {
  correctControlCodes,
  fillControlDetails,
  migrateControlSetup,
  scriptsTableSql,
  setDefaultDeviceTypes,
} from './control-setup';
import { locationsTableSql, migrateLocationBranches } from './location-branches';
import { migrateDeviceIdentity } from './device-identity';
import { migrateEvidence } from './evidence-tables';
import { migrateReportColumns } from './report-columns';
import { removeSampleData } from './remove-sample-data';
import { migrateDomainColumn } from './domain-column';
import { migrateScans } from './scan-tables';
import { createViews, dropViews } from './views';

const SEED_CATEGORIES: Array<{ name: string; icon: string }> = [
  { name: 'Workstation (PC)', icon: 'Monitor' },
  { name: 'Workstation (Laptop)', icon: 'Laptop' },
  { name: 'CCTV Camera', icon: 'Cctv' },
  { name: 'NVR', icon: 'HardDrive' },
  { name: 'Managed Switch', icon: 'Network' },
  { name: 'Firewall', icon: 'Shield' },
  { name: 'Mobile device', icon: 'Smartphone' },
  { name: 'Printer', icon: 'Printer' },
  { name: 'Biometric device', icon: 'Fingerprint' },
  { name: 'NAS', icon: 'Server' },
  { name: 'Other device', icon: 'Tag' },
];

function columnNames(db: AppDatabase, table: string): string[] {
  return db
    .prepare(`PRAGMA table_info(${table})`)
    .all()
    .map((row) => String(row.name));
}

function rebuildAssetsTable(db: AppDatabase, columns: string[]): void {
  const ipSource = columns.includes('ipv4')
    ? 'ipv4'
    : columns.includes('ip')
      ? 'ip'
      : null;

  db.exec(`
    CREATE TABLE assets_rebuild (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ipv4 TEXT NOT NULL,
      hostname TEXT,
      category_id INTEGER REFERENCES categories(id),
      location_id INTEGER REFERENCES locations(id),
      winrm_ok INTEGER NOT NULL DEFAULT 0,
      os_version TEXT,
      mac_address TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  if (ipSource) {
    const hostname = columns.includes('hostname') ? 'hostname' : 'NULL';
    const categoryId = columns.includes('category_id') ? 'category_id' : 'NULL';
    const locationId = columns.includes('location_id') ? 'location_id' : 'NULL';
    const winrmOk = columns.includes('winrm_ok') ? 'winrm_ok' : '0';
    const osVersion = columns.includes('os_version') ? 'os_version' : 'NULL';
    const macAddress = columns.includes('mac_address') ? 'mac_address' : 'NULL';
    const createdAt = columns.includes('created_at')
      ? 'created_at'
      : `'${new Date().toISOString()}'`;
    const updatedAt = columns.includes('updated_at')
      ? 'updated_at'
      : `'${new Date().toISOString()}'`;

    db.exec(`
      INSERT OR IGNORE INTO assets_rebuild
        (id, ipv4, hostname, category_id, location_id, winrm_ok, os_version, mac_address, created_at, updated_at)
      SELECT id, ${ipSource}, ${hostname}, ${categoryId}, ${locationId}, ${winrmOk}, ${osVersion}, ${macAddress},
             ${createdAt}, ${updatedAt}
      FROM assets
      WHERE ${ipSource} IS NOT NULL AND ${ipSource} != '';
    `);
  }

  db.exec(`
    DROP TABLE assets;
    ALTER TABLE assets_rebuild RENAME TO assets;
  `);
}

function setCatalogVersion(db: AppDatabase): void {
  const existing = db.prepare(`SELECT key FROM app_meta WHERE key = 'adhics_catalog_version'`).get();
  if (existing) {
    db.prepare(`UPDATE app_meta SET value = ? WHERE key = 'adhics_catalog_version'`).run(
      ADHICS_CATALOG_VERSION,
    );
    return;
  }
  db.prepare(`INSERT INTO app_meta (key, value) VALUES ('adhics_catalog_version', ?)`).run(
    ADHICS_CATALOG_VERSION,
  );
}

function catalogVersion(db: AppDatabase): string {
  const row = db.prepare(`SELECT value FROM app_meta WHERE key = 'adhics_catalog_version'`).get();
  return row ? String(row.value) : '';
}

function isOldDomain5Sample(db: AppDatabase): boolean {
  const domains = db.prepare('SELECT COUNT(*) AS n FROM adhics_domains').get();
  const controls = db.prepare('SELECT COUNT(*) AS n FROM adhics_controls').get();
  const onlyFive = db.prepare(`SELECT COUNT(*) AS n FROM adhics_domains WHERE code = '5'`).get();
  return (
    Number(domains?.n) === 1 &&
    Number(onlyFive?.n) === 1 &&
    Number(controls?.n) <= 4
  );
}

function clearAdhicsCatalog(db: AppDatabase): void {
  db.exec(`
    DELETE FROM findings;
    DELETE FROM assessment_scripts;
    DELETE FROM adhics_controls;
    DELETE FROM adhics_families;
    DELETE FROM adhics_domains;
  `);
}

function insertAdhicsCatalog(db: AppDatabase): void {
  const insertDomain = db.prepare('INSERT INTO adhics_domains (code, name) VALUES (?, ?)');
  const insertFamily = db.prepare(
    'INSERT INTO adhics_families (domain_id, code, title) VALUES (?, ?, ?)',
  );
  const insertControl = db.prepare(
    `INSERT INTO adhics_controls (family_id, code, title, tags, description, status)
     VALUES (?, ?, ?, '', '', 'not_assessed')`,
  );

  for (const domain of ADHICS_CATALOG_V2) {
    insertDomain.run(domain.code, domain.name);
    const domainId = Number(
      db.prepare('SELECT id FROM adhics_domains WHERE code = ?').get(domain.code)?.id,
    );
    for (const family of domain.families) {
      insertFamily.run(domainId, family.code, family.title);
      const familyId = Number(
        db
          .prepare('SELECT id FROM adhics_families WHERE domain_id = ? AND code = ?')
          .get(domainId, family.code)?.id,
      );
      for (const control of family.controls) {
        insertControl.run(familyId, control.code, control.title);
      }
    }
  }
}

function insertStarterScript(db: AppDatabase): void {
  db.prepare(
    `INSERT INTO assessment_scripts (control_id, name, runner, enabled, timeout_sec, body)
     SELECT id, ?, 'winrm', 1, 30, ? FROM adhics_controls WHERE code = ?`,
  ).run(STARTER_SCRIPT.name, STARTER_SCRIPT.body, STARTER_SCRIPT.controlCode);
}

function seedAdhicsCatalog(db: AppDatabase): void {
  if (catalogVersion(db) === ADHICS_CATALOG_VERSION) {
    return;
  }
  const domainCount = Number(db.prepare('SELECT COUNT(*) AS n FROM adhics_domains').get()?.n ?? 0);
  if (domainCount === 0 || isOldDomain5Sample(db)) {
    clearAdhicsCatalog(db);
    insertAdhicsCatalog(db);
    insertStarterScript(db);
  } else {
    correctControlCodes(db);
  }
  fillControlDetails(db);
  setDefaultDeviceTypes(db);
  setCatalogVersion(db);
}

export function runMigrations(db: AppDatabase): void {
  dropViews(db);
  clearOldResults(db);
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('administrator', 'user')),
      must_change_password INTEGER NOT NULL DEFAULT 0,
      totp_secret TEXT,
      totp_enabled INTEGER NOT NULL DEFAULT 0,
      full_name TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      contact TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      position TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      icon TEXT NOT NULL,
      builtin INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS branches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE
    );

    ${locationsTableSql('locations')}
    CREATE TABLE IF NOT EXISTS assets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ipv4 TEXT NOT NULL,
      hostname TEXT,
      category_id INTEGER REFERENCES categories(id),
      location_id INTEGER REFERENCES locations(id),
      winrm_ok INTEGER NOT NULL DEFAULT 0,
      os_version TEXT,
      mac_address TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS company_profile (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      name TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      contact TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      logo_file TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS adhics_domains (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS adhics_families (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      domain_id INTEGER NOT NULL REFERENCES adhics_domains(id),
      code TEXT NOT NULL,
      title TEXT NOT NULL,
      UNIQUE (domain_id, code)
    );

    CREATE TABLE IF NOT EXISTS adhics_controls (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      family_id INTEGER NOT NULL REFERENCES adhics_families(id),
      code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      tags TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('mapped', 'gap', 'not_assessed'))
    );

    ${scriptsTableSql('assessment_scripts')}
    CREATE TABLE IF NOT EXISTS findings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      script_id INTEGER NOT NULL REFERENCES assessment_scripts(id) ON DELETE CASCADE,
      asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      severity TEXT NOT NULL CHECK (severity IN ('critical', 'high', 'medium', 'low')),
      status TEXT NOT NULL CHECK (status IN ('open', 'acknowledged', 'closed')),
      opened_at TEXT NOT NULL,
      UNIQUE (script_id, asset_id)
    );

    CREATE TABLE IF NOT EXISTS assessments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      series_number TEXT NOT NULL UNIQUE,
      type TEXT NOT NULL CHECK (type IN ('full', 'device')),
      scope TEXT NOT NULL DEFAULT 'all' CHECK (scope IN ('all', 'failed')),
      started_by TEXT NOT NULL,
      started_at TEXT NOT NULL,
      finished_at TEXT
    );

    CREATE TABLE IF NOT EXISTS assessment_devices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      assessment_id INTEGER NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
      asset_id INTEGER REFERENCES assets(id) ON DELETE SET NULL,
      hostname TEXT,
      ipv4 TEXT NOT NULL,
      category_name TEXT,
      location_name TEXT,
      not_checked_reason TEXT
    );

    CREATE TABLE IF NOT EXISTS assessment_results (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      assessment_device_id INTEGER NOT NULL REFERENCES assessment_devices(id) ON DELETE CASCADE,
      script_id INTEGER REFERENCES assessment_scripts(id) ON DELETE SET NULL,
      control_code TEXT NOT NULL,
      control_title TEXT NOT NULL,
      check_name TEXT NOT NULL,
      result TEXT CHECK (result IN ('pass', 'fail', 'error')),
      summary TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'script')),
      recorded_at TEXT,
      UNIQUE (assessment_device_id, script_id)
    );
  `);

  const assetColumns = columnNames(db, 'assets');
  const requiredAsset = [
    'ipv4',
    'hostname',
    'category_id',
    'winrm_ok',
    'os_version',
    'mac_address',
    'location_id',
    'created_at',
    'updated_at',
  ];
  if (
    assetColumns.length > 0 &&
    requiredAsset.some((name) => !assetColumns.includes(name))
  ) {
    rebuildAssetsTable(db, assetColumns);
  }

  const latestAssetColumns = columnNames(db, 'assets');
  if (latestAssetColumns.includes('id') && !latestAssetColumns.includes('mac_address')) {
    db.exec('ALTER TABLE assets ADD COLUMN mac_address TEXT;');
  }
  if (latestAssetColumns.includes('id') && !latestAssetColumns.includes('location_id')) {
    db.exec('ALTER TABLE assets ADD COLUMN location_id INTEGER REFERENCES locations(id);');
  }

  migrateLocationBranches(db);

  const categoryColumns = columnNames(db, 'categories');
  if (categoryColumns.length > 0 && !categoryColumns.includes('icon')) {
    db.exec(`ALTER TABLE categories ADD COLUMN icon TEXT NOT NULL DEFAULT 'Tag';`);
  }
  if (categoryColumns.length > 0 && !categoryColumns.includes('builtin')) {
    db.exec(`ALTER TABLE categories ADD COLUMN builtin INTEGER NOT NULL DEFAULT 0;`);
  }

  const companyColumns = columnNames(db, 'company_profile');
  if (companyColumns.includes('id') && !companyColumns.includes('logo_file')) {
    db.exec(`ALTER TABLE company_profile ADD COLUMN logo_file TEXT NOT NULL DEFAULT '';`);
  }

  const userTable = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'`)
    .get() as { sql?: string } | undefined;
  if (userTable?.sql?.includes('it_support')) {
    db.exec(`
      CREATE TABLE users_rebuild (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('administrator', 'user'))
      );
      INSERT INTO users_rebuild (id, username, password_hash, role)
      SELECT id, username, password_hash,
        CASE WHEN role = 'it_support' THEN 'user' ELSE role END
      FROM users;
      DROP TABLE users;
      ALTER TABLE users_rebuild RENAME TO users;
    `);
  }

  const userColumns = columnNames(db, 'users');
  const addedPasswordFlag =
    userColumns.includes('id') && !userColumns.includes('must_change_password');
  if (addedPasswordFlag) {
    db.exec(
      'ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0;',
    );
  }
  if (userColumns.includes('id') && !userColumns.includes('totp_secret')) {
    db.exec('ALTER TABLE users ADD COLUMN totp_secret TEXT;');
  }
  if (userColumns.includes('id') && !userColumns.includes('totp_enabled')) {
    db.exec('ALTER TABLE users ADD COLUMN totp_enabled INTEGER NOT NULL DEFAULT 0;');
  }

  const latestUserColumns = columnNames(db, 'users');
  const profileColumns: Array<[string, string]> = [
    ['full_name', "ALTER TABLE users ADD COLUMN full_name TEXT NOT NULL DEFAULT '';"],
    ['address', "ALTER TABLE users ADD COLUMN address TEXT NOT NULL DEFAULT '';"],
    ['contact', "ALTER TABLE users ADD COLUMN contact TEXT NOT NULL DEFAULT '';"],
    ['email', "ALTER TABLE users ADD COLUMN email TEXT NOT NULL DEFAULT '';"],
    ['position', "ALTER TABLE users ADD COLUMN position TEXT NOT NULL DEFAULT '';"],
  ];
  for (const [name, sql] of profileColumns) {
    if (latestUserColumns.includes('id') && !latestUserColumns.includes(name)) {
      db.exec(sql);
    }
  }

  const userCount = db.prepare('SELECT COUNT(*) AS n FROM users').get();
  if (!userCount || Number(userCount.n) === 0) {
    const insert = db.prepare(
      `INSERT INTO users (username, password_hash, role, must_change_password, totp_enabled)
       VALUES (?, ?, ?, ?, 0)`,
    );
    insert.run('admin', bcrypt.hashSync('Admin123!', 10), 'administrator', 1);
    insert.run('support', bcrypt.hashSync(SUPPORT_DEFAULT_PASSWORD, 10), 'user', 1);
  } else if (addedPasswordFlag) {
    db.prepare(
      `UPDATE users SET must_change_password = 1
       WHERE username = 'admin' AND IFNULL(totp_enabled, 0) = 0`,
    ).run();
  }
  migrateAccountSecurity(db);

  const insertCategory = db.prepare(
    'INSERT OR IGNORE INTO categories (name, icon, builtin) VALUES (?, ?, 1)',
  );
  for (const category of SEED_CATEGORIES) {
    insertCategory.run(category.name, category.icon);
  }

  migrateControlSetup(db);
  seedAdhicsCatalog(db);
  db.prepare(
    `UPDATE adhics_families
        SET title = ?
      WHERE code = 'CO 7'`,
  ).run('Security Assessment and Vulnerability Management');

  db.prepare(
    'INSERT OR IGNORE INTO company_profile (id, updated_at) VALUES (1, ?)',
  ).run(new Date().toISOString());

  if (!columnNames(db, 'assets').includes('category_from_mac')) {
    db.exec('ALTER TABLE assets ADD COLUMN category_from_mac INTEGER NOT NULL DEFAULT 0;');
    fillMissingDeviceTypes();
  }

  migrateEvidence(db);
  migrateReportColumns(db);
  migrateScans(db);
  migrateDeviceIdentity(db);
  migrateDomainColumn(db);
  createViews(db);
  recordControlsForOpenAssessments();
  removeSampleData(db);
  addBasicChecks(db);
}
