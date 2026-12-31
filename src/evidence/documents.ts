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

function controlsByDocument(): Map<number, ControlDocument['controls']> {
  const controls = new Map<number, ControlDocument['controls']>();
  const rows = getDb()
    .prepare(
      `SELECT dc.document_id, c.id, c.code FROM document_controls dc
         JOIN adhics_controls c ON c.id = dc.control_id
        ORDER BY c.id`,
    )
    .all();
  for (const row of rows) {
    const id = Number(row.document_id);
    const control = { id: Number(row.id), code: String(row.code) };
    controls.set(id, [...(controls.get(id) ?? []), control]);
  }
  return controls;
}

/** Every document that belongs to a control, with every version. */
export function listAllDocuments(): ControlDocument[] {
  const controls = controlsByDocument();
  const documents = new Map<number, ControlDocument>();
  const rows = getDb()
    .prepare(
      `SELECT d.id, d.title, d.type, d.keep_from_ai, v.id AS version_id, v.file_name, v.size_bytes, v.added_by,
              v.added_at
         FROM documents d
         JOIN document_versions v ON v.document_id = d.id
        ORDER BY d.title, d.id, v.id DESC`,
    )
    .all();
  for (const row of rows) {
    const id = Number(row.id);
    const document = documents.get(id) ?? {
      id,
      title: String(row.title),
      type: row.type as DocumentType,
      controls: controls.get(id) ?? [],
      keepFromAi: Number(row.keep_from_ai) === 1,
      versions: [],
    };
    document.versions.push(mapVersion(row));
    documents.set(id, document);
  }
  return [...documents.values()].filter((document) => document.controls.length > 0);
}

export function listDocuments(controlId: number): ControlDocument[] {
  return listAllDocuments().filter((document) =>
    document.controls.some((control) => control.id === controlId),
  );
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

/** Adds a document to a control and returns its id. Without a title, the file name is used. */
export function addDocument(
  input: { controlId: number; title: string; type: DocumentType; sourcePath: string },
  username: string,
): number {
  if (!(input.type in DOCUMENT_TYPE_LABELS)) {
    throw new Error('Choose what kind of document this is.');
  }
  if (!getDb().prepare('SELECT 1 FROM adhics_controls WHERE id = ?').get(input.controlId)) {
    throw new Error('Control not found.');
  }
  const title = input.title.trim() || path.parse(input.sourcePath).name;
  let documentId = 0;
  saveWithFile(input.sourcePath, (file) => {
    documentId = getDb()
      .prepare('INSERT INTO documents (title, type) VALUES (?, ?)')
      .run(title, input.type).lastInsertRowid;
    linkControl(documentId, input.controlId);
    insertVersion(documentId, file, username);
  });
  return documentId;
}

function linkControl(documentId: number, controlId: number): void {
  getDb()
    .prepare('INSERT OR IGNORE INTO document_controls (document_id, control_id) VALUES (?, ?)')
    .run(documentId, controlId);
}

function unlinkControl(documentId: number, controlId: number): void {
  getDb()
    .prepare('DELETE FROM document_controls WHERE document_id = ? AND control_id = ?')
    .run(documentId, controlId);
}

/** The controls a document belongs to. Throws if there are none, because it was removed. */
function requireControlIds(documentId: number): number[] {
  const rows = getDb()
    .prepare('SELECT control_id FROM document_controls WHERE document_id = ?')
    .all(documentId);
  if (rows.length === 0) {
    throw new Error('Document not found.');
  }
  return rows.map((row) => Number(row.control_id));
}

/** Adds a new version of a document, for every control it belongs to. */
export function replaceDocument(documentId: number, sourcePath: string, username: string): void {
  requireControlIds(documentId);
  saveWithFile(sourcePath, (file) => insertVersion(documentId, file, username));
}

/** Sets which controls a document is evidence for. Users can add controls but not take them away. */
export function setDocumentControls(
  documentId: number,
  controlIds: number[],
  canRemove: boolean,
): void {
  if (controlIds.length === 0) {
    throw new Error('Choose at least one control.');
  }
  const removed = requireControlIds(documentId).filter((id) => !controlIds.includes(id));
  if (removed.length > 0 && !canRemove) {
    throw new Error('Only an administrator can remove a document from a control.');
  }
  const save = getDb().transaction(() => {
    controlIds.forEach((id) => linkControl(documentId, id));
    removed.forEach((id) => unlinkControl(documentId, id));
  });
  save(undefined);
}

/**
 * Removes a document from one control. After the last control, its files are deleted too, unless
 * a review used one of them. Then they are kept, so assessments can still open them.
 */
export function removeDocument(documentId: number, controlId: number): void {
  const isLast = requireControlIds(documentId).every((id) => id === controlId);
  unlinkControl(documentId, controlId);
  if (isLast && !isUsedInReview(documentId)) {
    deleteWithFiles(documentId);
  }
}

function isUsedInReview(documentId: number): boolean {
  const row = getDb()
    .prepare(
      `SELECT 1 FROM review_documents r
         JOIN document_versions v ON v.id = r.version_id
        WHERE v.document_id = ? LIMIT 1`,
    )
    .get(documentId);
  return row !== undefined;
}

function deleteWithFiles(documentId: number): void {
  const db = getDb();
  db.prepare('SELECT stored_name FROM document_versions WHERE document_id = ?')
    .all(documentId)
    .forEach((row) => deleteStoredFile(String(row.stored_name)));
  db.prepare('DELETE FROM documents WHERE id = ?').run(documentId);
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

export type FileForAi = { versionId: number; title: string; fileName: string; filePath: string };

/**
 * Splits a control's documents into the files to send to the AI and those kept out, and remembers
 * the choice. Only the newest version of a document can be sent.
 */
export function chooseFilesForAi(
  controlId: number,
  versionIds: number[],
): { sent: FileForAi[]; keptOut: number[] } {
  const documents = listDocuments(controlId);
  const latest = documents.map((document) => document.versions[0].id);
  if (versionIds.length === 0) {
    throw new Error('Choose at least one file.');
  }
  if (!versionIds.every((id) => latest.includes(id))) {
    throw new Error('The documents changed. Close this and choose the files again.');
  }
  const isSent = (document: ControlDocument) => versionIds.includes(document.versions[0].id);
  const save = getDb().transaction(() => {
    const update = getDb().prepare('UPDATE documents SET keep_from_ai = ? WHERE id = ?');
    documents.forEach((document) => update.run(isSent(document) ? 0 : 1, document.id));
  });
  save(undefined);
  return {
    sent: documents.filter(isSent).map(({ title, versions: [version] }) => ({
      versionId: version.id,
      title,
      fileName: version.fileName,
      filePath: documentFilePath(version.id),
    })),
    keptOut: latest.filter((id) => !versionIds.includes(id)),
  };
}

/** Call before deleting a control, so its documents and results are not lost. */
export function requireNoEvidence(controlId: number): void {
  const row = getDb()
    .prepare(
      `SELECT 1 FROM document_controls WHERE control_id = ?
        UNION ALL SELECT 1 FROM control_reviews WHERE control_id = ? LIMIT 1`,
    )
    .get(controlId, controlId);
  if (row) {
    throw new Error('Cannot delete this control, because it has documents or a result.');
  }
}
