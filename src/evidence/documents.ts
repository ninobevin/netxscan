import path from 'node:path';
import { getDb } from '../db/client';
import type { ControlDocument, DocumentType, DocumentVersion } from '../shared/evidence-types';
import { DOCUMENT_TYPE_LABELS } from '../shared/evidence-types';
import { deleteStoredFile, storedFilePath, storeFile, type StoredFile } from './file-store';

type Row = Record<string, unknown>;

export function mapVersion(row: Row): DocumentVersion {
  return {
    id: Number(row.version_id),
    fileName: String(row.file_name),
    sizeBytes: Number(row.size_bytes),
    addedBy: String(row.added_by),
    addedAt: String(row.added_at),
  };
}

/** A control's documents with every version. Removed documents are left out. */
export function listDocuments(controlId: number): ControlDocument[] {
  const documents = new Map<number, ControlDocument>();
  const rows = getDb()
    .prepare(
      `SELECT d.id, d.title, d.type, v.id AS version_id, v.file_name, v.size_bytes, v.added_by,
              v.added_at
         FROM control_documents d
         JOIN document_versions v ON v.document_id = d.id
        WHERE d.control_id = ? AND d.removed_at IS NULL
        ORDER BY d.title, d.id, v.id DESC`,
    )
    .all(controlId);
  for (const row of rows) {
    const id = Number(row.id);
    const document = documents.get(id) ?? {
      id,
      title: String(row.title),
      type: row.type as DocumentType,
      versions: [],
    };
    document.versions.push(mapVersion(row));
    documents.set(id, document);
  }
  return [...documents.values()];
}

function insertVersion(documentId: number, file: StoredFile, username: string): void {
  getDb()
    .prepare(
      `INSERT INTO document_versions
         (document_id, file_name, stored_name, size_bytes, added_by, added_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(
      documentId,
      file.fileName,
      file.storedName,
      file.sizeBytes,
      username,
      new Date().toISOString(),
    );
}

/** Stores the file, then saves its details. The file is deleted again if saving fails. */
function saveWithFile(sourcePath: string, save: (file: StoredFile) => void): void {
  const file = storeFile(sourcePath);
  try {
    getDb().transaction(save)(file);
  } catch (error) {
    deleteStoredFile(file.storedName);
    throw error;
  }
}

/** Adds a document to a control. Without a title, the file name is used. */
export function addDocument(
  input: { controlId: number; title: string; type: DocumentType; sourcePath: string },
  username: string,
): ControlDocument[] {
  if (!(input.type in DOCUMENT_TYPE_LABELS)) {
    throw new Error('Choose what kind of document this is.');
  }
  if (!getDb().prepare('SELECT 1 FROM adhics_controls WHERE id = ?').get(input.controlId)) {
    throw new Error('Control not found.');
  }
  const title = input.title.trim() || path.parse(input.sourcePath).name;
  saveWithFile(input.sourcePath, (file) => {
    const { lastInsertRowid } = getDb()
      .prepare('INSERT INTO control_documents (control_id, title, type) VALUES (?, ?, ?)')
      .run(input.controlId, title, input.type);
    insertVersion(lastInsertRowid, file, username);
  });
  return listDocuments(input.controlId);
}

function requireDocument(documentId: number): { controlId: number } {
  const row = getDb()
    .prepare('SELECT control_id FROM control_documents WHERE id = ? AND removed_at IS NULL')
    .get(documentId);
  if (!row) {
    throw new Error('Document not found.');
  }
  return { controlId: Number(row.control_id) };
}

/** Adds a new version of a document. Earlier versions are kept. */
export function replaceDocument(
  documentId: number,
  sourcePath: string,
  username: string,
): ControlDocument[] {
  const { controlId } = requireDocument(documentId);
  saveWithFile(sourcePath, (file) => insertVersion(documentId, file, username));
  return listDocuments(controlId);
}

/**
 * Removes a document from its control. Its files are deleted too, unless an assessment used one
 * of them. In that case it is only hidden, so the assessment can still open it.
 */
export function removeDocument(documentId: number): ControlDocument[] {
  const { controlId } = requireDocument(documentId);
  const db = getDb();
  const usedInAssessment = db
    .prepare(
      `SELECT 1 FROM assessment_documents a
         JOIN document_versions v ON v.id = a.version_id
        WHERE v.document_id = ? LIMIT 1`,
    )
    .get(documentId);
  if (usedInAssessment) {
    db.prepare('UPDATE control_documents SET removed_at = ? WHERE id = ?').run(
      new Date().toISOString(),
      documentId,
    );
  } else {
    const storedNames = db
      .prepare('SELECT stored_name FROM document_versions WHERE document_id = ?')
      .all(documentId)
      .map((row) => String(row.stored_name));
    storedNames.forEach(deleteStoredFile);
    db.prepare('DELETE FROM control_documents WHERE id = ?').run(documentId);
  }
  return listDocuments(controlId);
}

/** Full path of an uploaded file, for opening it. */
export function documentFilePath(versionId: number): string {
  const row = getDb()
    .prepare('SELECT stored_name FROM document_versions WHERE id = ?')
    .get(versionId);
  if (!row) {
    throw new Error('Document not found.');
  }
  return storedFilePath(String(row.stored_name));
}

/** Call before deleting a control, so its documents are not lost. */
export function requireNoDocuments(controlId: number): void {
  const row = getDb()
    .prepare('SELECT 1 FROM control_documents WHERE control_id = ? LIMIT 1')
    .get(controlId);
  if (row) {
    throw new Error('Cannot delete this control, because documents were uploaded for it.');
  }
}
