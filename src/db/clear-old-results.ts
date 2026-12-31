import path from 'node:path';
import type { AppDatabase } from './client';

function tableExists(db: AppDatabase, name: string): boolean {
  return Boolean(
    db.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?`).get(name),
  );
}

function hasLastResult(db: AppDatabase): boolean {
  return db
    .prepare('PRAGMA table_info(assessment_scripts)')
    .all()
    .some((column) => column.name === 'last_result');
}

/** A date and time for in a file name, as YYYYMMDD-HHMMSS in UTC. */
export function fileTimestamp(at: Date): string {
  return at.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
}

/** Path for a copy of the database, beside the original. */
export function backupPath(dbPath: string, at: Date): string {
  return path.join(path.dirname(dbPath), `netxscan-backup-${fileTimestamp(at)}.sqlite`);
}

/**
 * Results saved before assessments existed may belong to the wrong device, so they are removed
 * once. Devices, controls and scripts are kept. The database is backed up first, and a failed
 * backup throws before anything is removed.
 */
export function clearOldResults(db: AppDatabase, at = new Date()): void {
  if (tableExists(db, 'assessments') || !tableExists(db, 'findings')) {
    return;
  }
  db.backup(backupPath(db.filePath, at));
  const clear = db.transaction(() => {
    db.exec(`
      DROP TABLE findings;
      DROP TABLE IF EXISTS assessment_results;
      DROP TABLE IF EXISTS assessment_batches;
    `);
    if (hasLastResult(db)) {
      db.exec('ALTER TABLE assessment_scripts DROP COLUMN last_result;');
    }
  });
  clear(undefined);
}
