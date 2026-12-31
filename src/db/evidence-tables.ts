import type { AppDatabase } from './client';
import { addMissingColumns } from './add-missing-columns';

/** Adds the tables for uploaded documents and for the compliance results based on them. */
export function migrateEvidence(db: AppDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('policy', 'form', 'log', 'other'))
    );

    CREATE TABLE IF NOT EXISTS document_controls (
      document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      control_id INTEGER NOT NULL REFERENCES adhics_controls(id),
      PRIMARY KEY (document_id, control_id)
    );

    CREATE TABLE IF NOT EXISTS document_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      file_name TEXT NOT NULL,
      stored_name TEXT NOT NULL UNIQUE,
      size_bytes INTEGER NOT NULL,
      added_by TEXT NOT NULL,
      added_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS control_reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      control_id INTEGER NOT NULL REFERENCES adhics_controls(id),
      result TEXT NOT NULL CHECK (result IN ('compliant', 'partial', 'not_compliant')),
      note TEXT NOT NULL,
      reviewed_by TEXT NOT NULL,
      reviewed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS review_documents (
      review_id INTEGER NOT NULL REFERENCES control_reviews(id) ON DELETE CASCADE,
      version_id INTEGER NOT NULL REFERENCES document_versions(id),
      PRIMARY KEY (review_id, version_id)
    );
  `);
  addMissingColumns(db, 'control_reviews', { by_ai: 'INTEGER NOT NULL DEFAULT 0' });
  addMissingColumns(db, 'review_documents', { kept_out: 'INTEGER NOT NULL DEFAULT 0' });
  addMissingColumns(db, 'documents', { keep_from_ai: 'INTEGER NOT NULL DEFAULT 0' });
  addMissingColumns(db, 'adhics_controls', { needed_evidence: 'TEXT' });
  addMissingColumns(db, 'assessment_controls', {
    review_id: 'INTEGER REFERENCES control_reviews(id)',
  });
}
