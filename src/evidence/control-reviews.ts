import { getDb } from '../db/client';
import type { AssessedControl, ReviewCounts } from '../shared/assessment-types';
import type {
  ControlReview,
  DocumentType,
  RecordedDocument,
  ReviewResult,
} from '../shared/evidence-types';
import { REVIEW_RESULT_LABELS } from '../shared/evidence-types';
import type { UserRole } from '../shared/auth-types';
import { mapVersion } from './documents';
import type { EvidenceControl } from './needed-evidence';

type Row = Record<string, unknown>;

/** The files a review was based on, even if they were replaced or removed since. */
function listReviewDocuments(reviewId: number): RecordedDocument[] {
  return getDb()
    .prepare(
      `SELECT d.title, d.type, rd.kept_out, v.id AS version_id, v.file_name, v.size_bytes, v.added_by,
              v.added_at
         FROM review_documents rd
         JOIN document_versions v ON v.id = rd.version_id
         JOIN documents d ON d.id = v.document_id
        WHERE rd.review_id = ?
        ORDER BY d.title, d.id`,
    )
    .all(reviewId)
    .map((row) => ({
      ...mapVersion(row),
      title: String(row.title),
      type: row.type as DocumentType,
      keptOut: Number(row.kept_out) === 1,
    }));
}

function mapReview(row: Row): ControlReview {
  return {
    result: row.result as ReviewResult,
    note: String(row.note),
    reviewedBy: String(row.reviewed_by),
    byAi: Number(row.by_ai) === 1,
    reviewedAt: String(row.reviewed_at),
    documents: listReviewDocuments(Number(row.review_id)),
    documentsChanged: Number(row.documents_changed) === 1,
  };
}

/** A control's newest result, or null if nobody reviewed it yet. */
export function getControlReview(controlId: number): ControlReview | null {
  const row = getDb()
    .prepare('SELECT r.*, r.id AS review_id FROM current_reviews r WHERE r.control_id = ?')
    .get(controlId);
  return row ? mapReview(row) : null;
}

/** Every result a control had, newest first. Only the first one counts. */
export function listControlReviews(controlId: number): ControlReview[] {
  return getDb()
    .prepare(
      `SELECT r.*, r.id AS review_id, cur.documents_changed
         FROM control_reviews r
         LEFT JOIN current_reviews cur ON cur.id = r.id
        WHERE r.control_id = ?
        ORDER BY r.id DESC`,
    )
    .all(controlId)
    .map(mapReview);
}

type NewReview = { result: ReviewResult; note: string };

/** Call inside a transaction, then record the documents. */
function insertReview(
  controlId: number,
  { result, note }: NewReview,
  username: string,
  byAi: boolean,
): number {
  return getDb()
    .prepare(
      `INSERT INTO control_reviews (control_id, result, note, reviewed_by, reviewed_at, by_ai)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(controlId, result, note, username, new Date().toISOString(), byAi ? 1 : 0).lastInsertRowid;
}

/** What the AI gets to know about a control. Throws if the AI does not review this kind. */
export function requireControlForAi(controlId: number): EvidenceControl {
  const row = getDb().prepare('SELECT * FROM adhics_controls WHERE id = ?').get(controlId);
  if (!row) {
    throw new Error('Control not found.');
  }
  if (Number(row.technical) === 1) {
    throw new Error('Technical controls are assessed with checks, not by AI.');
  }
  if (row.not_applicable_reason !== null) {
    throw new Error('This control is Not applicable.');
  }
  return {
    code: String(row.code),
    title: String(row.title),
    requirement: String(row.requirement || row.description),
  };
}

/** A user can't replace what an administrator decided, unless the documents changed since. */
export function requireAiMayReplaceResult(controlId: number, role: UserRole): void {
  const review = getControlReview(controlId);
  if (role !== 'administrator' && review && !review.byAi && !review.documentsChanged) {
    throw new Error('An administrator set this result, so only an administrator can change it.');
  }
}

/** Saves the AI's result with the files it read, and those that were kept from it. */
export function saveAiReview(
  controlId: number,
  review: NewReview,
  username: string,
  files: { sent: number[]; keptOut: number[] },
): void {
  const db = getDb();
  const save = db.transaction(() => {
    const reviewId = insertReview(controlId, review, username, true);
    const insert = db.prepare(
      'INSERT INTO review_documents (review_id, version_id, kept_out) VALUES (?, ?, ?)',
    );
    files.sent.forEach((id) => insert.run(reviewId, id, 0));
    files.keptOut.forEach((id) => insert.run(reviewId, id, 1));
  });
  save(undefined);
}

/**
 * Saves a result for a control with the documents it is based on. Earlier results are kept,
 * because finished assessments refer to them.
 */
export function saveControlReview(controlId: number, input: NewReview, username: string): void {
  if (!(input.result in REVIEW_RESULT_LABELS)) {
    throw new Error('Choose Compliant, Partially compliant or Not compliant.');
  }
  const db = getDb();
  if (!db.prepare('SELECT 1 FROM adhics_controls WHERE id = ?').get(controlId)) {
    throw new Error('Control not found.');
  }
  const note = input.note.trim();
  const hasDocuments = db
    .prepare('SELECT 1 FROM current_documents WHERE control_id = ? LIMIT 1')
    .get(controlId);
  if (input.result !== 'not_compliant' && !hasDocuments && !note) {
    throw new Error('Upload a document first, or write a note that says how this is addressed.');
  }
  const save = db.transaction(() => {
    const reviewId = insertReview(controlId, { result: input.result, note }, username, false);
    db.prepare(
      `INSERT INTO review_documents (review_id, version_id)
       SELECT ?, version_id FROM current_documents WHERE control_id = ?`,
    ).run(reviewId, controlId);
  });
  save(undefined);
}

/**
 * The controls a full assessment includes that are proven with documents: every non-technical
 * control, and technical controls that also need evidence. A one-device recheck has none.
 */
const PROVEN_WITH_DOCUMENTS = `ac.not_applicable_reason IS NULL
  AND (ac.technical = 0 OR ac.needs_evidence = 1)
  AND (SELECT type FROM assessments WHERE id = ac.assessment_id) = 'full'`;

/** An assessment in progress shows the newest results. A finished one keeps those it had. */
const ASSESSED_CONTROLS = `
  FROM assessment_controls ac
  JOIN assessments a ON a.id = ac.assessment_id
  LEFT JOIN current_reviews cur ON cur.control_id = ac.control_id AND a.finished_at IS NULL
  LEFT JOIN control_reviews r ON r.id = COALESCE(cur.id, ac.review_id)
 WHERE ac.assessment_id = ? AND ${PROVEN_WITH_DOCUMENTS}`;

export function listAssessedControls(assessmentId: number): AssessedControl[] {
  return getDb()
    .prepare(
      `SELECT ac.control_id, ac.code, ac.title, ac.technical,
              (SELECT requirement FROM adhics_controls WHERE id = ac.control_id) AS requirement,
              r.id AS review_id, r.result, r.note, r.by_ai, r.reviewed_by, r.reviewed_at,
              cur.documents_changed
         ${ASSESSED_CONTROLS}
        ORDER BY ac.id`,
    )
    .all(assessmentId)
    .map((row) => ({
      controlId: Number(row.control_id),
      code: String(row.code),
      title: String(row.title),
      requirement: String(row.requirement ?? ''),
      technical: Number(row.technical) === 1,
      review: row.review_id === null ? null : mapReview(row),
    }));
}

export function countReviews(assessmentId: number): ReviewCounts {
  const row = getDb()
    .prepare(
      `SELECT COUNT(CASE WHEN r.result = 'compliant' THEN 1 END) AS compliant,
              COUNT(CASE WHEN r.result = 'partial' THEN 1 END) AS partial,
              COUNT(CASE WHEN r.result = 'not_compliant' THEN 1 END) AS not_compliant,
              COUNT(CASE WHEN r.result IS NULL THEN 1 END) AS not_reviewed
         ${ASSESSED_CONTROLS}`,
    )
    .get(assessmentId);
  return {
    compliant: Number(row?.compliant),
    partial: Number(row?.partial),
    notCompliant: Number(row?.not_compliant),
    notReviewed: Number(row?.not_reviewed),
  };
}

/** Call when finishing an assessment, so later reviews do not change it. */
export function recordReviews(assessmentId: number): void {
  getDb()
    .prepare(
      `UPDATE assessment_controls AS ac
          SET review_id = (SELECT id FROM current_reviews WHERE control_id = ac.control_id)
        WHERE ac.assessment_id = ? AND ${PROVEN_WITH_DOCUMENTS}`,
    )
    .run(assessmentId);
}
