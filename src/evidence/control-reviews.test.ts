import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setNotApplicable } from '../adhics/control-settings';
import { listAdhicsTree, saveScript } from '../adhics/repository';
import {
  finishAssessment,
  getAssessment,
  listAssessments,
  recordManualResult,
  startAssessment,
} from '../assessment/repository';
import { getDb } from '../db/client';
import { openTestDatabase } from '../db/test-database';
import { buildReportPreview } from '../report/queries';
import type { ReviewResult } from '../shared/evidence-types';
import { getControlReview, saveControlReview } from './control-reviews';
import { addDocument, removeDocument, replaceDocument, setDocumentControls } from './documents';

let cleanUp: () => void;
let controlId: number;

function idOf(code: string): number {
  return Number(getDb().prepare('SELECT id FROM adhics_controls WHERE code = ?').get(code)?.id);
}

function sourceFile(name: string): string {
  const filePath = path.join(path.dirname(getDb().filePath), name);
  fs.writeFileSync(filePath, '%PDF');
  return filePath;
}

function upload(name: string): number {
  const sourcePath = sourceFile(name);
  return addDocument({ controlId, title: 'HR policy', type: 'policy', sourcePath }, 'support');
}

function review(result: ReviewResult, note = '', id = controlId): void {
  saveControlReview(id, { result, note }, 'admin');
}

function assessedControl(assessmentId: number, code = 'HR 1.1') {
  return getAssessment(assessmentId).controls.find((control) => control.code === code);
}

/** Finishing needs at least one check result. */
function finish(assessmentId: number): void {
  recordManualResult(getAssessment(assessmentId).devices[0].checks[0].id, 'pass');
  finishAssessment(assessmentId);
}

beforeEach(async () => {
  ({ cleanUp } = await openTestDatabase());
  controlId = idOf('HR 1.1');
  const type = Number(getDb().prepare('SELECT MIN(id) AS id FROM categories').get()?.id);
  getDb()
    .prepare(
      `INSERT INTO assets (ipv4, category_id, created_at, updated_at) VALUES ('10.0.0.1', ?, '', '')`,
    )
    .run(type);
  saveScript({
    controlId: idOf('CO 4.1'),
    name: 'Antivirus',
    description: '',
    runner: 'manual',
    severity: 'high',
    deviceTypeIds: [type],
    enabled: true,
    timeoutSec: 30,
    body: '',
  });
});

afterEach(() => cleanUp());

describe('the compliance result of a control', () => {
  it.each(['compliant', 'partial', 'not_compliant'] as const)('can be %s', (result) => {
    upload('v1.pdf');
    expect(getControlReview(controlId)).toBeNull();
    review(result, ' Read it. ');
    expect(getControlReview(controlId)).toMatchObject({
      result,
      note: 'Read it.',
      reviewedBy: 'admin',
      documentsChanged: false,
    });
  });

  it('is not set by uploading', () => {
    upload('v1.pdf');
    expect(getControlReview(controlId)).toBeNull();
  });

  it('needs a document or a note, except for Not compliant', () => {
    expect(() => review('compliant')).toThrow(/Upload a document/);
    expect(() => review('partial', ' ')).toThrow(/Upload a document/);
    review('not_compliant');
    review('compliant', 'Seen on paper');
    expect(getControlReview(controlId)?.result).toBe('compliant');
  });

  it('refuses an unknown result', () => {
    expect(() => review('met' as ReviewResult, 'x')).toThrow(/Choose Compliant/);
  });

  it('says when documents were replaced, added or removed, until it is set again', () => {
    const documentId = upload('v1.pdf');
    const changes = [
      () => replaceDocument(documentId, sourceFile('v2.pdf'), 'support'),
      () => void upload('extra.pdf'),
      () => removeDocument(documentId, controlId),
    ];
    for (const change of changes) {
      review('compliant');
      expect(getControlReview(controlId)?.documentsChanged).toBe(false);
      change();
      expect(getControlReview(controlId)?.documentsChanged).toBe(true);
    }
  });

  it('is separate for each control that shares a document', () => {
    const other = idOf('HR 2.1');
    setDocumentControls(upload('v1.pdf'), [controlId, other], false);
    review('compliant');
    review('not_compliant', 'Unrelated', other);
    expect(getControlReview(controlId)?.result).toBe('compliant');
    expect(getControlReview(other)?.result).toBe('not_compliant');
    expect(getControlReview(other)?.documents).toHaveLength(1);
  });

  it('is shown in the control list', () => {
    upload('v1.pdf');
    review('partial');
    const controls = listAdhicsTree().flatMap((domain) =>
      domain.families.flatMap((family) => family.controls),
    );
    expect(controls.find((control) => control.id === controlId)).toMatchObject({
      documentCount: 1,
      review: { result: 'partial', documentsChanged: false },
    });
  });
});

describe('a full assessment', () => {
  it('includes results set before and during it, without asking again', () => {
    upload('v1.pdf');
    review('partial');
    const { id } = startAssessment({ type: 'full' }, 'admin');
    expect(assessedControl(id)?.review?.result).toBe('partial');
    review('compliant');
    expect(assessedControl(id)?.review?.result).toBe('compliant');
  });

  it('keeps its results and files after later changes', () => {
    const documentId = upload('v1.pdf');
    review('compliant', 'Signed');
    const { id } = startAssessment({ type: 'full' }, 'admin');
    finish(id);
    const finished = getAssessment(id);
    const report = buildReportPreview({ kind: 'findings', outcome: 'pass', assessmentId: id });
    expect(JSON.stringify(report)).toContain('HR policy');

    replaceDocument(documentId, sourceFile('v2.pdf'), 'support');
    review('not_compliant');
    review('compliant', 'Late', idOf('HR 2.1'));
    removeDocument(documentId, controlId);
    expect(getAssessment(id)).toEqual(finished);
    expect(buildReportPreview({ kind: 'findings', outcome: 'pass', assessmentId: id })).toEqual(
      report,
    );
    expect(assessedControl(id)?.review?.documents[0].fileName).toBe('v1.pdf');
  });

  it('counts each result and those without one', () => {
    upload('v1.pdf');
    review('compliant');
    review('not_compliant', '', idOf('HR 2.1'));
    const { id, controls } = startAssessment({ type: 'full' }, 'admin');
    const counts = { compliant: 1, partial: 0, notCompliant: 1, notReviewed: controls.length - 2 };
    expect(listAssessments()[0].reviewCounts).toEqual(counts);
    finish(id);
    expect(listAssessments()[0].reviewCounts).toEqual(counts);
  });

  it('lists non-technical controls, and technical ones that need evidence', () => {
    getDb().exec(`UPDATE adhics_controls SET needs_evidence = (code = 'CO 4.1')`);
    const { controls } = startAssessment({ type: 'full', methods: ['manual'] }, 'admin');
    expect(new Set(controls.map((control) => control.code)).size).toBe(controls.length);
    const technical = controls.filter((control) => control.technical);
    expect(technical.map((control) => control.code)).toEqual(['CO 4.1']);
  });

  it('leaves out a control that becomes Not applicable', () => {
    review('not_compliant');
    const { id } = startAssessment({ type: 'full' }, 'admin');
    setNotApplicable(controlId, 'No staff', 'admin');
    expect(assessedControl(id)).toBeUndefined();
    finish(id);
    expect(getAssessment(id).reviewCounts.notCompliant).toBe(0);
  });

  it('reports partially and not compliant controls with the failed checks', () => {
    review('partial', 'No signature');
    review('not_compliant', 'Unrelated', idOf('HR 2.1'));
    const { id } = startAssessment({ type: 'full' }, 'admin');
    finish(id);
    const report = buildReportPreview({ kind: 'findings', outcome: 'fail', assessmentId: id });
    expect(report.sections.map((section) => section.heading)).toEqual([
      'Policies and evidence: Not compliant',
      'Policies and evidence: Partially compliant',
    ]);
  });
});

it('leaves policies and evidence out of a one-device recheck', () => {
  review('not_compliant');
  const assetId = Number(getDb().prepare('SELECT id FROM assets').get()?.id);
  const recheck = startAssessment({ type: 'device', assetId, scope: 'all' }, 'admin');
  expect(recheck.controls).toEqual([]);
  expect(recheck.reviewCounts.notReviewed).toBe(0);
});
