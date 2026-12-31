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
  /** True when someone chose not to send it to the AI. */
  keepFromAi: boolean;
  /** Newest first. */
  versions: DocumentVersion[];
};

/** The version of a document that a review was based on. */
export type RecordedDocument = DocumentVersion & {
  title: string;
  type: DocumentType;
  /** True when it was not sent to the AI that set the result. */
  keptOut: boolean;
};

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
  /** Who set the result, or who asked the AI for it. */
  reviewedBy: string;
  byAi: boolean;
  reviewedAt: string;
  /** The files the control had, with those kept from the AI marked. */
  documents: RecordedDocument[];
  /** True when documents were added, replaced or removed after the review. */
  documentsChanged: boolean;
};

export function reviewerLabel({ byAi, reviewedBy }: ControlReview): string {
  return byAi ? `AI, asked by ${reviewedBy}` : reviewedBy;
}

/** One document the AI suggests for a control. */
export type NeededItem = { type: DocumentType; title: string; details: string };

export type NeededEvidence = { items: NeededItem[]; askedBy: string; askedAt: string };

/** Every allowed file type except the old Excel format. */
export function canAiRead(fileName: string): boolean {
  return !fileName.toLowerCase().endsWith('.xls');
}

/** `needed` is null when there is no list yet, or the person cancelled. */
export type NeededEvidenceResult =
  { ok: true; needed: NeededEvidence | null } | { ok: false; error: string };

/** `result` is null when the person cancelled. */
export type AiAssessmentResult =
  { ok: true; result: ReviewResult | null } | { ok: false; error: string };

export type ControlReviewResult =
  | { ok: true; review: ControlReview | null; earlier: ControlReview[] }
  | { ok: false; error: string };

export type DocumentListResult =
  { ok: true; documents: ControlDocument[] } | { ok: false; error: string };

/** `cancelled` means the person closed the file dialog without choosing a file. */
export type DocumentChangeResult = { ok: true; cancelled?: boolean } | { ok: false; error: string };
