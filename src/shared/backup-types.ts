export const BACKUP_PASSWORD_MIN_LENGTH = 12;

export type BackupStatusResult =
  { ok: true; lastBackupAt: string | null } | { ok: false; error: string };

/** The path is null when the person cancelled. */
export type CreateBackupResult = { ok: true; path: string | null } | { ok: false; error: string };

export type RestoredBackup = {
  /** The folder with the data from before the restore. */
  previousDataFolder: string;
  /** True when the AI key in the backup was saved by another PC or Windows account. */
  aiKeyRemoved: boolean;
};

/** Restored is null when the person cancelled. */
export type RestoreBackupResult =
  { ok: true; restored: RestoredBackup | null } | { ok: false; error: string };
