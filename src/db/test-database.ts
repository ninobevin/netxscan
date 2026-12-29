import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { closeDatabase, initializeDatabase, type AppDatabase } from './client';
import { runMigrations } from './migrate';

/** Test helper: a migrated database in its own temporary folder. */
export async function openTestDatabase(): Promise<{ db: AppDatabase; cleanUp: () => void }> {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'netxscan-'));
  const db = await initializeDatabase(path.join(folder, 'netxscan.sqlite'));
  runMigrations(db);
  return {
    db,
    cleanUp: () => {
      closeDatabase();
      fs.rmSync(folder, { recursive: true, force: true });
    },
  };
}
