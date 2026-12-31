import fs from 'node:fs';
import path from 'node:path';
import { removeUnreadableAiKey } from '../ai/settings';
import { fileTimestamp } from '../db/clear-old-results';
import { closeDatabase, getDb, initializeDatabase } from '../db/client';
import { runMigrations } from '../db/migrate';
import type { RestoredBackup } from '../shared/backup-types';
import { readBackupFile, writeBackupFile } from './backup-file';

/** The copy of the database in a backup. */
const DATABASE_COPY = 'backup.sqlite';
/** What a backup holds besides the database. All of it is kept beside the database. */
const OTHER_DATA = ['documents', 'company-logo.png', 'company-logo.jpg'];
const LAST_BACKUP = 'last_backup_at';

export function lastBackupAt(): string | null {
  const row = getDb().prepare('SELECT value FROM app_meta WHERE key = ?').get(LAST_BACKUP);
  return row ? String(row.value) : null;
}

/** Deletes a file or folder. Stored documents are read-only, which Windows refuses to delete. */
function remove(target: string): void {
  if (!fs.existsSync(target)) {
    return;
  }
  if (fs.statSync(target).isDirectory()) {
    for (const name of fs.readdirSync(target)) {
      remove(path.join(target, name));
    }
  } else {
    fs.chmodSync(target, 0o666);
  }
  fs.rmSync(target, { recursive: true, force: true, maxRetries: 5 });
}

export async function createBackup(
  target: string,
  password: string,
  signal: AbortSignal,
): Promise<void> {
  const db = getDb();
  const folder = path.dirname(db.filePath);
  const databaseCopy = path.join(folder, DATABASE_COPY);
  // The backup gets its real name only when it is complete.
  const unfinished = `${target}.part`;
  try {
    remove(databaseCopy);
    db.backup(databaseCopy);
    const names = OTHER_DATA.filter((name) => fs.existsSync(path.join(folder, name)));
    await writeBackupFile(unfinished, password, folder, [DATABASE_COPY, ...names], signal);
    fs.renameSync(unfinished, target);
  } finally {
    remove(databaseCopy);
    remove(unfinished);
  }
  db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)').run(
    LAST_BACKUP,
    new Date().toISOString(),
  );
}

/**
 * Puts the extracted data in place of the current data, which moves to a folder of its own.
 * If anything fails, the current data is put back. Returns that folder.
 */
async function replaceData(extracted: string): Promise<string> {
  const databasePath = getDb().filePath;
  const folder = path.dirname(databasePath);
  const previous = path.join(folder, `before-restore-${fileTimestamp(new Date())}`);
  fs.mkdirSync(previous);

  const moved: Array<{ from: string; to: string }> = [];
  const move = (from: string, to: string) => {
    fs.renameSync(from, to);
    moved.push({ from, to });
  };
  const moveOtherData = (fromFolder: string, toFolder: string) => {
    for (const name of OTHER_DATA) {
      if (fs.existsSync(path.join(fromFolder, name))) {
        move(path.join(fromFolder, name), path.join(toFolder, name));
      }
    }
  };

  closeDatabase();
  try {
    move(databasePath, path.join(previous, path.basename(databasePath)));
    moveOtherData(folder, previous);
    move(path.join(extracted, DATABASE_COPY), databasePath);
    moveOtherData(extracted, folder);
    // The backup may come from an earlier version of the app.
    runMigrations(await initializeDatabase(databasePath));
    return previous;
  } catch (error) {
    closeDatabase();
    for (const { from, to } of moved.reverse()) {
      fs.renameSync(to, from);
    }
    remove(previous);
    await initializeDatabase(databasePath);
    throw new Error(
      'The backup could not be restored, so nothing was changed. Close any open documents and try again.',
      { cause: error },
    );
  }
}

/** Replaces all data with the data in a backup file. Everyone must sign in again afterwards. */
export async function restoreBackup(
  source: string,
  password: string,
  signal: AbortSignal,
): Promise<RestoredBackup> {
  const extracted = path.join(path.dirname(getDb().filePath), 'restore-temp');
  remove(extracted);
  fs.mkdirSync(extracted);
  try {
    await readBackupFile(source, password, extracted, signal);
    signal.throwIfAborted();
    const previousDataFolder = await replaceData(extracted);
    return { previousDataFolder, aiKeyRemoved: removeUnreadableAiKey() };
  } finally {
    remove(extracted);
  }
}
