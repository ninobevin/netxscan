import type { AppDatabase } from './client';
import { addMissingColumns } from './add-missing-columns';

/** Adds the tables for saved scans, and when each asset last answered one. */
export function migrateScans(db: AppDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS scans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      target TEXT NOT NULL,
      scanned_range TEXT NOT NULL,
      mode TEXT NOT NULL CHECK (mode IN ('ping', 'nmap')),
      started_by TEXT NOT NULL,
      started_at TEXT NOT NULL,
      cancelled INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS scan_hosts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      scan_id INTEGER NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
      ipv4 TEXT NOT NULL,
      hostname TEXT,
      mac_address TEXT,
      answered INTEGER NOT NULL,
      UNIQUE (scan_id, ipv4)
    );
  `);
  addMissingColumns(db, 'assets', { last_seen_at: 'TEXT' });
}
