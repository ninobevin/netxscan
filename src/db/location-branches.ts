import type { AppDatabase } from './client';

/** The branch that locations saved by an earlier version are placed in. */
const FIRST_BRANCH = 'Main branch';

export function locationsTableSql(name: string): string {
  return `
    CREATE TABLE IF NOT EXISTS ${name} (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      branch_id INTEGER NOT NULL REFERENCES branches(id),
      name TEXT NOT NULL,
      UNIQUE (branch_id, name)
    );
  `;
}

/**
 * Earlier versions saved locations without a branch. SQLite cannot add the new rules to an
 * existing table, so it is copied. Location ids stay the same, so devices keep their location.
 */
export function migrateLocationBranches(db: AppDatabase): void {
  const hasBranch = db
    .prepare('PRAGMA table_info(locations)')
    .all()
    .some((column) => column.name === 'branch_id');
  if (hasBranch) {
    return;
  }
  const rebuild = db.transaction(
    () => {
      db.prepare(
        `INSERT OR IGNORE INTO branches (name)
         SELECT ? WHERE EXISTS (SELECT 1 FROM locations)`,
      ).run(FIRST_BRANCH);
      db.exec(locationsTableSql('locations_new'));
      db.prepare(
        `INSERT INTO locations_new (id, branch_id, name)
         SELECT l.id, b.id, l.name FROM locations l JOIN branches b ON b.name = ?`,
      ).run(FIRST_BRANCH);
      db.exec(`
        DROP TABLE locations;
        ALTER TABLE locations_new RENAME TO locations;
      `);
    },
    { foreignKeys: false },
  );
  rebuild(undefined);
}
