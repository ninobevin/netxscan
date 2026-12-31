import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setNotApplicable } from '../adhics/control-settings';
import { getCurrentState } from '../compliance/state';
import { getDb } from '../db/client';
import { openTestDatabase } from '../db/test-database';
import { buildReportPreview } from '../report/queries';
import { assessmentQuestion, readAssessment } from './assess-evidence';
import {
  getControlReview,
  listControlReviews,
  requireAiMayReplaceResult,
  requireControlForAi,
  saveAiReview,
  saveControlReview,
} from './control-reviews';
import { addDocument, chooseFilesForAi, listDocuments, replaceDocument } from './documents';
import { getNeededEvidence, readNeededItems, saveNeededEvidence } from './needed-evidence';

let cleanUp: () => void;
let controlId: number;
let policy: number;
let salaries: number;

function idOf(code: string): number {
  return Number(getDb().prepare('SELECT id FROM adhics_controls WHERE code = ?').get(code)?.id);
}

function sourceFile(name: string): string {
  const filePath = path.join(path.dirname(getDb().filePath), name);
  fs.writeFileSync(filePath, '%PDF');
  return filePath;
}

function upload(title: string): number {
  return addDocument(
    { controlId, title, type: 'policy', sourcePath: sourceFile(`${title}.pdf`) },
    'user',
  );
}

function versionOf(documentId: number): number {
  const document = listDocuments(controlId).find((item) => item.id === documentId);
  return Number(document?.versions[0].id);
}

/** Has the AI review the policy, with the other file kept out. */
function aiReview(): void {
  const { sent, keptOut } = chooseFilesForAi(controlId, [versionOf(policy)]);
  saveAiReview(controlId, { result: 'partial', note: 'Not signed.' }, 'user', {
    sent: sent.map((file) => file.versionId),
    keptOut,
  });
}

beforeEach(async () => {
  ({ cleanUp } = await openTestDatabase());
  controlId = idOf('HR 1.1');
  policy = upload('Policy');
  salaries = upload('Salaries');
});
afterEach(() => cleanUp());

describe('choosing files for the AI', () => {
  it('sends only the chosen files, and remembers those kept out', () => {
    const { sent, keptOut } = chooseFilesForAi(controlId, [versionOf(policy)]);
    expect(sent.map((file) => file.fileName)).toEqual(['Policy.pdf']);
    expect(keptOut).toEqual([versionOf(salaries)]);
    expect(listDocuments(controlId).map((item) => [item.title, item.keepFromAi])).toEqual([
      ['Policy', false],
      ['Salaries', true],
    ]);
  });

  it('refuses no files, earlier versions and files of other controls', () => {
    const old = versionOf(policy);
    replaceDocument(policy, sourceFile('new.pdf'), 'user');
    expect(() => chooseFilesForAi(controlId, [])).toThrow('at least one file');
    expect(() => chooseFilesForAi(controlId, [old])).toThrow('documents changed');
    expect(() => chooseFilesForAi(idOf('HR 2.1'), [versionOf(policy)])).toThrow(
      'documents changed',
    );
  });
});

describe('a result by AI', () => {
  it('is labelled, and records which files the AI did not read', () => {
    aiReview();
    const review = getControlReview(controlId);
    expect(review).toMatchObject({
      result: 'partial',
      byAi: true,
      reviewedBy: 'user',
      documentsChanged: false,
    });
    expect(review?.documents.map((item) => [item.title, item.keptOut])).toEqual([
      ['Policy', false],
      ['Salaries', true],
    ]);
  });

  it('is labelled in the overall result and in reports', () => {
    aiReview();
    const control = getCurrentState().controls.find((item) => item.code === 'HR 1.1');
    expect(control?.reason).toBe('Documents are partially compliant, as per AI');
    expect(JSON.stringify(buildReportPreview({ kind: 'overall' }))).toContain('as per AI');
  });

  it('asks for a new review when a kept out file is replaced', () => {
    aiReview();
    replaceDocument(salaries, sourceFile('new.pdf'), 'user');
    expect(getControlReview(controlId)?.documentsChanged).toBe(true);
  });

  it('stays in the history when an administrator changes it', () => {
    aiReview();
    saveControlReview(controlId, { result: 'compliant', note: 'Signed copy seen.' }, 'admin');
    expect(listControlReviews(controlId).map((item) => [item.result, item.byAi])).toEqual([
      ['compliant', false],
      ['partial', true],
    ]);
  });

  it('cannot replace an administrator’s result for a user, until the documents change', () => {
    requireAiMayReplaceResult(controlId, 'user');
    saveControlReview(controlId, { result: 'not_compliant', note: '' }, 'admin');
    expect(() => requireAiMayReplaceResult(controlId, 'user')).toThrow('only an administrator');
    requireAiMayReplaceResult(controlId, 'administrator');
    replaceDocument(policy, sourceFile('new.pdf'), 'user');
    requireAiMayReplaceResult(controlId, 'user');
  });

  it('is only for non-technical controls that apply', () => {
    expect(requireControlForAi(controlId)).toMatchObject({ code: 'HR 1.1' });
    expect(() => requireControlForAi(idOf('CO 4.1'))).toThrow('Technical controls');
    setNotApplicable(controlId, 'No staff', 'admin');
    expect(() => requireControlForAi(controlId)).toThrow('Not applicable');
  });
});

describe('the AI answers', () => {
  const control = { code: 'HR 1.1', title: 'Policy', requirement: 'Have a policy.' };
  const items = [{ type: 'policy' as const, title: 'HR policy', details: 'Signed.' }];

  it('give a list that is saved and used in the assessment', () => {
    expect(getNeededEvidence(controlId)).toBeNull();
    saveNeededEvidence(controlId, readNeededItems({ items }), 'user');
    const needed = getNeededEvidence(controlId);
    expect(needed).toMatchObject({ items, askedBy: 'user' });
    const { prompt } = assessmentQuestion(control, needed, []);
    expect(prompt).toContain('Have a policy.');
    expect(prompt).toContain('- HR policy: Signed.');
  });

  it('give a result with the reasons and what is missing in the note', () => {
    expect(
      readAssessment({ result: 'partial', reasons: 'No date.', missing: ['Date', 'Signature'] }),
    ).toEqual({ result: 'partial', note: 'No date.\n\nMissing:\n- Date\n- Signature' });
  });

  it.each([null, {}, { items: [] }, { items: [{ type: 'x', title: 'a', details: 'b' }] }])(
    'are refused as a list: %j',
    (answer) => expect(() => readNeededItems(answer)).toThrow('usable list'),
  );

  it.each([null, { result: 'yes', reasons: 'a', missing: [] }, { result: 'partial', reasons: '' }])(
    'are refused as a result: %j',
    (answer) => expect(() => readAssessment(answer)).toThrow('usable result'),
  );
});
