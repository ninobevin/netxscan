import type { AppDatabase } from './client';

/** Adds the columns that the table does not have yet. */
export function addMissingColumns(db: AppDatabase, table: string, columns: Record<string, string>): void {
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
