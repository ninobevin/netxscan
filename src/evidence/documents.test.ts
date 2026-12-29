import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { deleteControl } from '../adhics/repository';
import { getDb } from '../db/client';
import { openTestDatabase } from '../db/test-database';
import { saveControlReview } from './control-reviews';
import {
  addDocument,
  documentFilePath,
  listDocuments,
  removeDocument,
  replaceDocument,
  setDocumentControls,
} from './documents';

let cleanUp: () => void;
let controlId: number;

/** Writes a file to upload. The default content starts like a real PDF. */
function sourceFile(name: string, content: string | Buffer = '%PDF-1.7 policy'): string {
  const filePath = path.join(path.dirname(getDb().filePath), name);
  fs.writeFileSync(filePath, content);
  return filePath;
}

function idOf(code: string): number {
  return Number(getDb().prepare('SELECT id FROM adhics_controls WHERE code = ?').get(code)?.id);
}

function upload(name = 'leave policy.pdf', title = '') {
  addDocument({ controlId, title, type: 'policy', sourcePath: sourceFile(name) }, 'support');
  return listDocuments(controlId);
}

function storedFiles(): string[] {
  const folder = path.join(path.dirname(getDb().filePath), 'documents');
  return fs.existsSync(folder) ? fs.readdirSync(folder) : [];
}

beforeEach(async () => {
  ({ cleanUp } = await openTestDatabase());
  controlId = idOf('HR 1.1');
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
    replaceDocument(document.id, sourceFile('v2.pdf', '%PDF second'), 'admin');
    const [replaced] = listDocuments(controlId);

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

describe('one document for several controls', () => {
  it('shows it, and each new version, on every control', () => {
    const [document] = upload();
    const other = idOf('HR 2.1');
    setDocumentControls(document.id, [controlId, other], false);
    replaceDocument(document.id, sourceFile('v2.pdf'), 'admin');

    const [shared] = listDocuments(other);
    expect(shared.controls.map((control) => control.code)).toEqual(['HR 1.1', 'HR 2.1']);
    expect(shared.versions[0].fileName).toBe('v2.pdf');
    expect(listDocuments(controlId)).toEqual([shared]);
  });

  it('lets only administrators take a control away', () => {
    const [document] = upload();
    const other = idOf('HR 2.1');
    expect(() => setDocumentControls(document.id, [other], false)).toThrow(/administrator/);
    expect(listDocuments(other)).toEqual([]);
    setDocumentControls(document.id, [other], true);
    expect(listDocuments(controlId)).toEqual([]);
    expect(() => setDocumentControls(document.id, [], true)).toThrow(/at least one/);
  });

  it('stays on the other controls when removed from one', () => {
    const [document] = upload();
    const other = idOf('HR 2.1');
    setDocumentControls(document.id, [controlId, other], false);
    removeDocument(document.id, controlId);
    expect(listDocuments(controlId)).toEqual([]);
    expect(listDocuments(other)).toHaveLength(1);
    expect(storedFiles()).toHaveLength(1);
  });
});

describe('removing', () => {
  it('deletes the files of a document no review used', () => {
    const [document] = upload();
    replaceDocument(document.id, sourceFile('v2.pdf'), 'admin');
    expect(storedFiles()).toHaveLength(2);
    removeDocument(document.id, controlId);
    expect(listDocuments(controlId)).toEqual([]);
    expect(storedFiles()).toEqual([]);
  });

  it('keeps the files of a document a review used', () => {
    const [document] = upload();
    saveControlReview(controlId, { result: 'compliant', note: '' }, 'admin');
    removeDocument(document.id, controlId);
    expect(listDocuments(controlId)).toEqual([]);
    expect(fs.existsSync(documentFilePath(document.versions[0].id))).toBe(true);
    expect(() => replaceDocument(document.id, sourceFile('v2.pdf'), 'admin')).toThrow(/not found/);
  });

  it('refuses to delete a control that has documents or a result', () => {
    upload();
    expect(() => deleteControl(controlId)).toThrow(/documents or a result/);
    const other = idOf('HR 2.1');
    saveControlReview(other, { result: 'not_compliant', note: '' }, 'admin');
    expect(() => deleteControl(other)).toThrow(/documents or a result/);
  });
});
