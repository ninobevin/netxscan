import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { deleteControl } from '../adhics/repository';
import { finishAssessment, reviewControl, startAssessment } from '../assessment/repository';
import { getDb } from '../db/client';
import { openTestDatabase } from '../db/test-database';
import {
  addDocument,
  documentFilePath,
  listDocuments,
  removeDocument,
  replaceDocument,
} from './documents';

let cleanUp: () => void;
let controlId: number;

/** Writes a file to upload. The default content starts like a real PDF. */
function sourceFile(name: string, content: string | Buffer = '%PDF-1.7 policy'): string {
  const filePath = path.join(path.dirname(getDb().filePath), name);
  fs.writeFileSync(filePath, content);
  return filePath;
}

function upload(name = 'leave policy.pdf', title = '') {
  return addDocument({ controlId, title, type: 'policy', sourcePath: sourceFile(name) }, 'support');
}

function storedFiles(): string[] {
  const folder = path.join(path.dirname(getDb().filePath), 'documents');
  return fs.existsSync(folder) ? fs.readdirSync(folder) : [];
}

beforeEach(async () => {
  ({ cleanUp } = await openTestDatabase());
  getDb().exec(`INSERT INTO assets (ipv4, created_at, updated_at) VALUES ('10.0.0.1', '', '')`);
  const control = getDb().prepare(`SELECT id FROM adhics_controls WHERE code = 'HR 1.1'`).get();
  controlId = Number(control?.id);
});

afterEach(() => cleanUp());

describe('uploading', () => {
  it('copies the file, so the original can be deleted', () => {
    const [document] = upload();
    fs.unlinkSync(sourceFile('leave policy.pdf'));

    expect(document).toMatchObject({ title: 'leave policy', type: 'policy' });
    expect(document.versions[0]).toMatchObject({ fileName: 'leave policy.pdf', addedBy: 'support' });
    const stored = documentFilePath(document.versions[0].id);
    expect(fs.readFileSync(stored, 'utf8')).toBe('%PDF-1.7 policy');
  });

  it('keeps earlier versions when a document is replaced', () => {
    const [document] = upload('v1.pdf', 'HR policy');
    const [replaced] = replaceDocument(document.id, sourceFile('v2.pdf', '%PDF second'), 'admin');

    expect(replaced.title).toBe('HR policy');
    expect(replaced.versions.map((version) => version.fileName)).toEqual(['v2.pdf', 'v1.pdf']);
    const contents = replaced.versions.map((version) =>
      fs.readFileSync(documentFilePath(version.id), 'utf8'),
    );
    expect(contents).toEqual(['%PDF second', '%PDF-1.7 policy']);
  });

  it.each([
    ['a type that is not allowed', 'tool.exe', 'MZ', /Choose a PDF/],
    ['a renamed file', 'tool.pdf', 'MZ', /not a valid .pdf/],
    ['an empty file', 'empty.pdf', '', /not a valid .pdf/],
    ['a file that is too large', 'big.pdf', Buffer.alloc(25 * 1024 * 1024 + 1, '%PDF'), /25 MB/],
  ])('refuses %s', (_case, name, content, message) => {
    const sourcePath = sourceFile(name, content);
    expect(() =>
      addDocument({ controlId, title: '', type: 'policy', sourcePath }, 'support'),
    ).toThrow(message);
    expect(listDocuments(controlId)).toEqual([]);
    expect(storedFiles()).toEqual([]);
  });

  it('says so when a stored file is missing', () => {
    const [document] = upload();
    fs.rmSync(documentFilePath(document.versions[0].id), { force: true });
    expect(() => documentFilePath(document.versions[0].id)).toThrow(/Restore it from a backup/);
  });
});

describe('removing', () => {
  it('deletes the files of a document no assessment used', () => {
    const [document] = upload();
    replaceDocument(document.id, sourceFile('v2.pdf'), 'admin');
    expect(storedFiles()).toHaveLength(2);
    expect(removeDocument(document.id)).toEqual([]);
    expect(storedFiles()).toEqual([]);
  });

  it('keeps the files of a document an assessment used', () => {
    const [document] = upload();
    const assessment = startAssessment({ type: 'full' }, 'admin');
    const review = assessment.reviews.find((item) => item.controlId === controlId);
    reviewControl(review?.id ?? 0, { result: 'met', note: '' }, 'admin');
    finishAssessment(assessment.id);

    expect(removeDocument(document.id)).toEqual([]);
    expect(fs.existsSync(documentFilePath(document.versions[0].id))).toBe(true);
  });

  it('refuses to delete a control that has documents', () => {
    upload();
    expect(() => deleteControl(controlId)).toThrow(/documents were uploaded/);
  });
});
