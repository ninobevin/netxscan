import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setNotApplicable } from '../adhics/control-settings';
import { getDb } from '../db/client';
import { openTestDatabase } from '../db/test-database';
import { addDocument, removeDocument, replaceDocument } from '../evidence/documents';
import { buildReportPreview } from '../report/queries';
import type { ControlReview } from '../shared/assessment-types';
import {
  finishAssessment,
  getAssessment,
  listAssessments,
  reviewControl,
  startAssessment,
} from './repository';

let cleanUp: () => void;
let controlId: number;

function sourceFile(name: string): string {
  const filePath = path.join(path.dirname(getDb().filePath), name);
  fs.writeFileSync(filePath, '%PDF');
  return filePath;
}

function upload(name: string) {
  const sourcePath = sourceFile(name);
  return addDocument({ controlId, title: 'HR policy', type: 'policy', sourcePath }, 'support')[0];
}

function hrReview(assessmentId: number): ControlReview {
  const review = getAssessment(assessmentId).reviews.find((item) => item.code === 'HR 1.1');
  if (!review) {
    throw new Error('HR 1.1 is not in this assessment');
  }
  return review;
}

function fileNames(review: ControlReview): string[] {
  return review.documents.map((document) => document.fileName);
}

beforeEach(async () => {
  ({ cleanUp } = await openTestDatabase());
  getDb().exec(`INSERT INTO assets (ipv4, created_at, updated_at) VALUES ('10.0.0.1', '', '')`);
  const control = getDb().prepare(`SELECT id FROM adhics_controls WHERE code = 'HR 1.1'`).get();
  controlId = Number(control?.id);
});

afterEach(() => cleanUp());

describe('reviewing a control', () => {
  it('finds the policy again in the finished assessment, even after it is replaced or removed', () => {
    const document = upload('v1.pdf');
    const { id } = startAssessment({ type: 'full' }, 'admin');
    expect(hrReview(id).result).toBeNull();

    reviewControl(hrReview(id).id, { result: 'met', note: ' Signed. ' }, 'admin');
    finishAssessment(id);
    const finished = getAssessment(id);
    expect(hrReview(id)).toMatchObject({ result: 'met', note: 'Signed.', reviewedBy: 'admin' });

    replaceDocument(document.id, sourceFile('v2.pdf'), 'support');
    expect(getAssessment(id)).toEqual(finished);
    removeDocument(document.id);
    expect(getAssessment(id)).toEqual(finished);
    expect(fileNames(hrReview(id))).toEqual(['v1.pdf']);
  });

  it('says when documents changed after the review, until it is reviewed again', () => {
    const document = upload('v1.pdf');
    const { id } = startAssessment({ type: 'full' }, 'admin');
    reviewControl(hrReview(id).id, { result: 'met', note: '' }, 'admin');
    expect(hrReview(id).documentsChanged).toBe(false);

    replaceDocument(document.id, sourceFile('v2.pdf'), 'support');
    expect(hrReview(id).documentsChanged).toBe(true);
    reviewControl(hrReview(id).id, { result: 'met', note: '' }, 'admin');
    expect(hrReview(id).documentsChanged).toBe(false);
    expect(fileNames(hrReview(id))).toEqual(['v2.pdf']);
  });

  it('needs a document or a note for Met', () => {
    const { id } = startAssessment({ type: 'full' }, 'admin');
    const review = hrReview(id);
    expect(() => reviewControl(review.id, { result: 'met', note: ' ' }, 'admin')).toThrow(/Upload/);
    expect(hrReview(id).result).toBeNull();
    reviewControl(review.id, { result: 'met', note: 'Seen on paper' }, 'admin');
    expect(hrReview(id).result).toBe('met');
  });

  it('can be cleared', () => {
    upload('v1.pdf');
    const { id } = startAssessment({ type: 'full' }, 'admin');
    reviewControl(hrReview(id).id, { result: 'not_met', note: 'Old' }, 'admin');
    reviewControl(hrReview(id).id, { result: null, note: '' }, 'admin');
    expect(hrReview(id)).toMatchObject({ result: null, note: '', reviewedBy: null, documents: [] });
  });

  it('is locked when the assessment is finished', () => {
    upload('v1.pdf');
    const { id } = startAssessment({ type: 'full' }, 'admin');
    reviewControl(hrReview(id).id, { result: 'met', note: '' }, 'admin');
    finishAssessment(id);
    expect(() =>
      reviewControl(hrReview(id).id, { result: 'not_met', note: '' }, 'admin'),
    ).toThrow(/finished/);
  });
});

describe('which controls are reviewed', () => {
  it('lists each non-technical control once, and technical ones that need evidence', () => {
    getDb().exec(`UPDATE adhics_controls SET needs_evidence = 0`);
    getDb().exec(`UPDATE adhics_controls SET needs_evidence = 1 WHERE code = 'CO 4.1'`);
    const { reviews } = startAssessment({ type: 'full' }, 'admin');
    expect(new Set(reviews.map((review) => review.code)).size).toBe(reviews.length);
    const technical = reviews.filter((review) => review.technical);
    expect(technical.map((review) => review.code)).toEqual(['CO 4.1']);
  });

  it('lists the same controls when only some check types are chosen', () => {
    getDb().exec(`UPDATE assets SET category_id = (SELECT id FROM categories ORDER BY id LIMIT 1)`);
    const { id, reviews } = startAssessment({ type: 'full', methods: ['nmap'] }, 'admin');
    expect(reviews.length).toBeGreaterThan(0);
    reviewControl(hrReview(id).id, { result: 'met', note: 'Seen on paper' }, 'admin');
    finishAssessment(id);

    const report = buildReportPreview({ kind: 'findings', outcome: 'pass', assessmentId: id });
    expect(report.subtitle).toContain('Device checks limited to: ');
    expect(report.sections.map((section) => section.heading)).toContain(
      'Policies and evidence: Met',
    );
  });

  it('counts them in the list and needs one result to finish', () => {
    const { id, reviews } = startAssessment({ type: 'full' }, 'admin');
    expect(() => finishAssessment(id)).toThrow();
    reviewControl(reviews[0].id, { result: 'not_met', note: '' }, 'admin');
    expect(listAssessments()[0].reviewCounts).toEqual({
      met: 0,
      notMet: 1,
      notReviewed: reviews.length - 1,
    });
    finishAssessment(id);
  });

  it('drops the review of a Not applicable control but keeps its supporting document', () => {
    upload('v1.pdf');
    const { id, reviews } = startAssessment({ type: 'full' }, 'admin');
    reviewControl(hrReview(id).id, { result: 'met', note: '' }, 'admin');
    const other = reviews.find((review) => review.code !== 'HR 1.1');
    reviewControl(other?.id ?? 0, { result: 'not_met', note: '' }, 'admin');
    setNotApplicable(controlId, 'No staff', 'admin');
    expect(getAssessment(id).reviews.map((review) => review.code)).not.toContain('HR 1.1');

    finishAssessment(id);
    const [control] = getAssessment(id).notApplicable;
    expect(control.code).toBe('HR 1.1');
    expect(control.documents.map((document) => document.fileName)).toEqual(['v1.pdf']);
  });
});

it('shows the review in the assessment report', () => {
  upload('v1.pdf');
  const { id } = startAssessment({ type: 'full' }, 'admin');
  reviewControl(hrReview(id).id, { result: 'met', note: 'Signed' }, 'admin');
  finishAssessment(id);
  const query = { kind: 'findings', outcome: 'pass', assessmentId: id } as const;
  const report = JSON.stringify(buildReportPreview(query));
  expect(report).toContain('Policies and evidence');
  expect(report).toContain('HR policy');
  expect(report).toContain('Signed');
});
