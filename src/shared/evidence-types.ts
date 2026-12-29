export type DocumentType = 'policy' | 'form' | 'log' | 'other';

export const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = {
  policy: 'Policy',
  form: 'Form',
  log: 'Log',
  other: 'Other evidence',
};

/** One uploaded file. Replacing a document adds a version and keeps the earlier ones. */
export type DocumentVersion = {
  id: number;
  fileName: string;
  sizeBytes: number;
  addedBy: string;
  addedAt: string;
};

export type ControlDocument = {
  id: number;
  title: string;
  type: DocumentType;
  /** Newest first. */
  versions: DocumentVersion[];
};

/** The version of a document that a review or a finished assessment used. */
export type RecordedDocument = DocumentVersion & { title: string; type: DocumentType };

export type DocumentListResult =
  | { ok: true; documents: ControlDocument[]; cancelled?: boolean }
  | { ok: false; error: string };
