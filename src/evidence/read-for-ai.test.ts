import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { nativeImage } from 'electron';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFilesForAi } from './read-for-ai';

vi.mock('electron', () => ({ nativeImage: { createFromPath: vi.fn() } }));

let folder: string;
beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'netxscan-'));
});
afterEach(() => fs.rmSync(folder, { recursive: true, force: true }));

function source(fileName: string, content?: Buffer | string) {
  const filePath =
    content === undefined
      ? path.join(__dirname, 'test-files', fileName)
      : path.join(folder, fileName);
  if (content !== undefined) {
    fs.writeFileSync(filePath, content);
  }
  return { title: 'Evidence', fileName, filePath };
}

describe('files for the AI', () => {
  it('sends a PDF as it is', async () => {
    const [file] = await readFilesForAi([source('policy.pdf', '%PDF')]);
    expect(file).toEqual({
      kind: 'pdf',
      name: 'Evidence (policy.pdf)',
      data: Buffer.from('%PDF').toString('base64'),
    });
  });

  it('sends the text of a Word file, with its header and tables', async () => {
    const [file] = await readFilesForAi([source('policy.docx')]);
    expect(file.kind).toBe('text');
    expect(file.data).toContain('HR Security Policy, version 2, approved');
    expect(file.data).toContain('Every new employee signs a confidentiality agreement.');
    expect(file.data).toContain('HR manager');
  });

  it('sends every sheet of an Excel file', async () => {
    const [file] = await readFilesForAi([source('training.xlsx')]);
    expect(file.data).toContain('Sheet: Training\nCourse\tDate\tPassed');
    expect(file.data).toContain('Security awareness\t2026-11-03\ttrue');
    expect(file.data).toContain('Sheet: Leavers\nNone');
  });

  it('makes a large picture smaller', async () => {
    const image = {
      isEmpty: () => false,
      getSize: () => ({ width: 3000, height: 4000 }),
      resize: vi.fn(() => image),
      toJPEG: () => Buffer.from('small'),
    };
    vi.mocked(nativeImage.createFromPath).mockReturnValue(image as never);
    const [file] = await readFilesForAi([source('form.png', 'x')]);
    expect(image.resize).toHaveBeenCalledWith({ width: 1500 });
    expect(file).toMatchObject({ kind: 'image', data: Buffer.from('small').toString('base64') });
  });

  it('names the file that cannot be used', async () => {
    await expect(readFilesForAi([source('old.xls', 'x')])).rejects.toThrow('old.xls is an old');
    await expect(readFilesForAi([source('bad.docx', 'x')])).rejects.toThrow(
      'bad.docx could not be read',
    );
  });

  it('refuses files that are too large together', async () => {
    const big = Buffer.alloc(11 * 1024 * 1024);
    await expect(readFilesForAi([source('a.pdf', big), source('b.pdf', big)])).rejects.toThrow(
      'too large',
    );
  });
});
