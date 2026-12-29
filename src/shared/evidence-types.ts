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
  /** The controls this document is evidence for. */
  controls: { id: number; code: string }[];
  /** Newest first. */
  versions: DocumentVersion[];
};

/** The version of a document that a review was based on. */
export type RecordedDocument = DocumentVersion & { title: string; type: DocumentType };

export type ReviewResult = 'compliant' | 'partial' | 'not_compliant';

export const REVIEW_RESULT_LABELS: Record<ReviewResult, string> = {
  compliant: 'Compliant',
  partial: 'Partially compliant',
  not_compliant: 'Not compliant',
};

/** The compliance result of a control, based on its documents. */
export type ControlReview = {
  result: ReviewResult;
  note: string;
  reviewedBy: string;
  reviewedAt: string;
  /** The files the result is based on. */
  documents: RecordedDocument[];
  /** True when documents were added, replaced or removed after the review. */
  documentsChanged: boolean;
};

export type ControlReviewResult =
  | { ok: true; review: ControlReview | null }
  | { ok: false; error: string };

export type DocumentListResult =
  | { ok: true; documents: ControlDocument[] }
  | { ok: false; error: string };

/** `cancelled` means the person closed the file dialog without choosing a file. */
export type DocumentChangeResult = { ok: true; cancelled?: boolean } | { ok: false; error: string };
