import fs from 'node:fs/promises';
import path from 'node:path';
import { nativeImage } from 'electron';
import readExcelFile from 'read-excel-file/node';
import WordExtractor from 'word-extractor';
import type { AiFile } from '../ai/ask-ai';
import { canAiRead } from '../shared/evidence-types';

/** Larger pictures are made smaller, which is still sharp enough to read a page. */
const MAX_IMAGE_EDGE = 2000;
/** Limits of one request. */
const MAX_TOTAL_BYTES = 20 * 1024 * 1024;
const MAX_TOTAL_CHARACTERS = 1_000_000;

type SourceFile = { title: string; fileName: string; filePath: string };

async function wordText(filePath: string): Promise<string> {
  const document = await new WordExtractor().extract(filePath);
  const parts = {
    'Header and footer': document.getHeaders(),
    Text: document.getBody(),
    'Text boxes': document.getTextboxes(),
    Footnotes: document.getFootnotes(),
  };
  return Object.entries(parts)
    .filter(([, text]) => text.trim())
    .map(([name, text]) => `${name}:\n${text.trim()}`)
    .join('\n\n');
}

function cellText(value: unknown): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value ?? '');
}

async function excelText(filePath: string): Promise<string> {
  const sheets = await readExcelFile(filePath);
  return sheets
    .map(({ sheet, data }) =>
      [`Sheet: ${sheet}`, ...data.map((row) => row.map(cellText).join('\t'))].join('\n'),
    )
    .join('\n\n');
}

function smallerImage(filePath: string): string {
  const image = nativeImage.createFromPath(filePath);
  const { width, height } = image.getSize();
  if (image.isEmpty()) {
    throw new Error('not an image');
  }
  const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(width, height));
  const resized = scale < 1 ? image.resize({ width: Math.round(width * scale) }) : image;
  return resized.toJPEG(85).toString('base64');
}

async function readFile({ title, fileName, filePath }: SourceFile): Promise<AiFile> {
  const name = `${title} (${fileName})`;
  switch (path.extname(filePath).toLowerCase()) {
    case '.pdf':
      return { kind: 'pdf', name, data: await fs.readFile(filePath, 'base64') };
    case '.png':
    case '.jpg':
    case '.jpeg':
      return { kind: 'image', name, data: smallerImage(filePath) };
    case '.xlsx':
      return { kind: 'text', name, data: await excelText(filePath) };
    default:
      return { kind: 'text', name, data: await wordText(filePath) };
  }
}

function sizeOf(files: AiFile[], isText: boolean): number {
  return files
    .filter((file) => (file.kind === 'text') === isText)
    .reduce((total, file) => total + file.data.length, 0);
}

/** Reads uploaded files in a form the AI accepts. Word and Excel files are sent as text. */
export async function readFilesForAi(sources: SourceFile[]): Promise<AiFile[]> {
  const files: AiFile[] = [];
  for (const source of sources) {
    if (!canAiRead(source.fileName)) {
      throw new Error(`${source.fileName} is an old Excel file. Save it as .xlsx or keep it out.`);
    }
    try {
      files.push(await readFile(source));
    } catch {
      throw new Error(`${source.fileName} could not be read. Keep it out, or upload it as a PDF.`);
    }
  }
  const empty = files.find((file) => !file.data.trim());
  if (empty) {
    throw new Error(`No text was found in ${empty.name}. Upload it as a PDF, or keep it out.`);
  }
  // Base64 is a third larger than the file.
  if (
    (sizeOf(files, false) * 3) / 4 > MAX_TOTAL_BYTES ||
    sizeOf(files, true) > MAX_TOTAL_CHARACTERS
  ) {
    throw new Error('These files are too large to send together. Keep some out, or split them.');
  }
  return files;
}
