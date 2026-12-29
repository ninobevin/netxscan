import type { AppDatabase } from './client';
import { addMissingColumns } from './add-missing-columns';

/** Adds the tables for uploaded documents, and the review of each control in an assessment. */
export function migrateEvidence(db: AppDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS control_documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      control_id INTEGER NOT NULL REFERENCES adhics_controls(id),
      title TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('policy', 'form', 'log', 'other')),
      removed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS document_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      document_id INTEGER NOT NULL REFERENCES control_documents(id) ON DELETE CASCADE,
      file_name TEXT NOT NULL,
      stored_name TEXT NOT NULL UNIQUE,
      size_bytes INTEGER NOT NULL,
      added_by TEXT NOT NULL,
      added_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS assessment_documents (
      assessment_control_id INTEGER NOT NULL
        REFERENCES assessment_controls(id) ON DELETE CASCADE,
      version_id INTEGER NOT NULL REFERENCES document_versions(id),
      PRIMARY KEY (assessment_control_id, version_id)
    );
  `);
  addMissingColumns(db, 'assessment_controls', {
    review_result: `TEXT CHECK (review_result IN ('met', 'not_met'))`,
    review_note: `TEXT NOT NULL DEFAULT ''`,
    reviewed_by: 'TEXT',
    reviewed_at: 'TEXT',
  });
}
