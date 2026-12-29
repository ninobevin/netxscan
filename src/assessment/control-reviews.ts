import { serviceDependency } from '../adhics/control-details';
import { getDb } from '../db/client';
import { mapVersion } from '../evidence/documents';
import type { ControlReview, ReviewCounts, ReviewResult } from '../shared/assessment-types';
import { REVIEW_RESULT_LABELS } from '../shared/assessment-types';
import type { DocumentType, RecordedDocument } from '../shared/evidence-types';

/**
 * The controls an administrator reviews in a full assessment: every non-technical control, and
 * technical controls that also need evidence. `a` is assessments and `ac` is assessment_controls.
 */
const TO_REVIEW = `a.type = 'full' AND ac.not_applicable_reason IS NULL
  AND (ac.technical = 0 OR ac.needs_evidence = 1)`;

/** Not applicable controls can have a supporting document, but there is nothing to review. */
const HAS_DOCUMENTS = `((${TO_REVIEW}) OR (a.type = 'full' AND ac.not_applicable_reason IS NOT NULL))`;

/** The documents recorded for each control, by control code. */
export function documentsByControl(assessmentId: number): Map<string, RecordedDocument[]> {
  const documents = new Map<string, RecordedDocument[]>();
  const rows = getDb()
    .prepare(
      `SELECT ac.code, d.title, d.type, v.id AS version_id, v.file_name,
              v.size_bytes, v.added_by, v.added_at
         FROM assessment_documents ad
         JOIN assessment_controls ac ON ac.id = ad.assessment_control_id
         JOIN document_versions v ON v.id = ad.version_id
         JOIN control_documents d ON d.id = v.document_id
        WHERE ac.assessment_id = ?
        ORDER BY d.title, d.id`,
    )
    .all(assessmentId);
  for (const row of rows) {
    const code = String(row.code);
    const document = {
      ...mapVersion(row),
      title: String(row.title),
      type: row.type as DocumentType,
    };
    documents.set(code, [...(documents.get(code) ?? []), document]);
  }
  return documents;
}

/** The controls to review in a full assessment. A one-device recheck has none. */
export function listControlReviews(assessmentId: number): ControlReview[] {
  const documents = documentsByControl(assessmentId);
  return getDb()
    .prepare(
      `SELECT ac.*, a.finished_at, c.requirement,
              (SELECT GROUP_CONCAT(version_id) FROM
                (SELECT version_id FROM current_documents cd
                  WHERE cd.control_id = ac.control_id ORDER BY version_id)) AS current_versions
         FROM assessment_controls ac
         JOIN assessments a ON a.id = ac.assessment_id
         LEFT JOIN adhics_controls c ON c.id = ac.control_id
        WHERE ac.assessment_id = ? AND ${TO_REVIEW}
        ORDER BY ac.id`,
    )
    .all(assessmentId)
    .map((row) => {
      const recorded = documents.get(String(row.code)) ?? [];
      const recordedVersions = recorded
        .map((document) => document.id)
        .sort((a, b) => a - b)
        .join(',');
      return {
        id: Number(row.id),
        controlId: Number(row.control_id),
        code: String(row.code),
        title: String(row.title),
        dependsOn: serviceDependency(String(row.code)),
        requirement: String(row.requirement ?? ''),
        technical: Number(row.technical) === 1,
        result: row.review_result as ReviewResult | null,
        note: String(row.review_note),
        reviewedBy: row.reviewed_by as string | null,
        reviewedAt: row.reviewed_at as string | null,
        documents: recorded,
        documentsChanged:
          row.finished_at === null &&
          row.review_result !== null &&
          recordedVersions !== String(row.current_versions ?? ''),
      };
    });
}

export function countReviews(assessmentId: number): ReviewCounts {
  const row = getDb()
    .prepare(
      `SELECT COUNT(CASE WHEN ac.review_result = 'met' THEN 1 END) AS met,
              COUNT(CASE WHEN ac.review_result = 'not_met' THEN 1 END) AS not_met,
              COUNT(CASE WHEN ac.review_result IS NULL THEN 1 END) AS not_reviewed
         FROM assessment_controls ac
         JOIN assessments a ON a.id = ac.assessment_id
        WHERE ac.assessment_id = ? AND ${TO_REVIEW}`,
    )
    .get(assessmentId);
  return {
    met: Number(row?.met),
    notMet: Number(row?.not_met),
    notReviewed: Number(row?.not_reviewed),
  };
}

/** Records the current documents of controls, so later uploads do not change what was reviewed. */
function recordDocuments(condition: string, id: number): void {
  getDb()
    .prepare(
      `INSERT OR IGNORE INTO assessment_documents (assessment_control_id, version_id)
       SELECT ac.id, cd.version_id
         FROM assessment_controls ac
         JOIN assessments a ON a.id = ac.assessment_id
         JOIN current_documents cd ON cd.control_id = ac.control_id
        WHERE ${condition} AND ${HAS_DOCUMENTS}`,
    )
    .run(id);
}

/** Call when finishing. Controls that were not reviewed keep the documents they had by then. */
export function recordUnreviewedDocuments(assessmentId: number): void {
  recordDocuments('ac.assessment_id = ? AND ac.review_result IS NULL', assessmentId);
}

/** Clears a review and the documents it recorded. */
export function clearReview(reviewId: number): void {
  const db = getDb();
  db.prepare('DELETE FROM assessment_documents WHERE assessment_control_id = ?').run(reviewId);
  db.prepare(
    `UPDATE assessment_controls
        SET review_result = NULL, review_note = '', reviewed_by = NULL, reviewed_at = NULL
      WHERE id = ?`,
  ).run(reviewId);
}

/** Saves an administrator's decision with the documents it was based on. Null clears it. */
export function saveReview(
  reviewId: number,
  input: { result: ReviewResult | null; note: string },
  username: string,
): void {
  if (input.result !== null && !(input.result in REVIEW_RESULT_LABELS)) {
    throw new Error('Choose Met or Not met.');
  }
  const db = getDb();
  const save = db.transaction(() => {
    clearReview(reviewId);
    if (input.result === null) {
      return;
    }
    recordDocuments('ac.id = ?', reviewId);
    const note = input.note.trim();
    const hasDocuments = db
      .prepare('SELECT 1 FROM assessment_documents WHERE assessment_control_id = ?')
      .get(reviewId);
    if (input.result === 'met' && !hasDocuments && !note) {
      throw new Error('Upload a document first, or write a note that says how this is met.');
    }
    db.prepare(
      `UPDATE assessment_controls
          SET review_result = ?, review_note = ?, reviewed_by = ?, reviewed_at = ?
        WHERE id = ?`,
    ).run(input.result, note, username, new Date().toISOString(), reviewId);
  });
  save(undefined);
}

/** The assessment a control review belongs to, or undefined if the control has nothing to review. */
export function findReviewAssessment(reviewId: number): Record<string, unknown> | undefined {
  return getDb()
    .prepare(
      `SELECT a.id AS assessment_id, a.finished_at
         FROM assessment_controls ac
         JOIN assessments a ON a.id = ac.assessment_id
        WHERE ac.id = ? AND ${TO_REVIEW}`,
    )
    .get(reviewId);
}
