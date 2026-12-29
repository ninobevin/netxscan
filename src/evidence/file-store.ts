import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getDb } from '../db/client';

const MAX_MEGABYTES = 25;
const MAX_BYTES = MAX_MEGABYTES * 1024 * 1024;

const PDF = Buffer.from('%PDF');
const ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const OLD_OFFICE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff]);

/** The allowed file types, with the first bytes each one must have. */
const FILE_SIGNATURES: Record<string, Buffer> = {
  pdf: PDF,
  docx: ZIP,
  xlsx: ZIP,
  doc: OLD_OFFICE,
  xls: OLD_OFFICE,
  png: PNG,
  jpg: JPEG,
  jpeg: JPEG,
};

export const ALLOWED_EXTENSIONS = Object.keys(FILE_SIGNATURES);

export type StoredFile = { fileName: string; storedName: string; sizeBytes: number };

/** Uploaded files are kept beside the database, so both are found and backed up together. */
function documentsFolder(): string {
  return path.join(path.dirname(getDb().filePath), 'documents');
}

function readFirstBytes(filePath: string, length: number): Buffer {
  const file = fs.openSync(filePath, 'r');
  try {
    const bytes = Buffer.alloc(length);
    fs.readSync(file, bytes, 0, length, 0);
    return bytes;
  } finally {
    fs.closeSync(file);
  }
}

/** Copies a file into the app's folder under a new name. Throws if the file is not allowed. */
export function storeFile(sourcePath: string): StoredFile {
  const extension = path.extname(sourcePath).slice(1).toLowerCase();
  const signature = FILE_SIGNATURES[extension];
  if (!signature) {
    throw new Error('Choose a PDF, Word, Excel, PNG or JPEG file.');
  }
  const sizeBytes = fs.statSync(sourcePath).size;
  if (sizeBytes > MAX_BYTES) {
    throw new Error(`The file is larger than ${MAX_MEGABYTES} MB.`);
  }
  if (!readFirstBytes(sourcePath, signature.length).equals(signature)) {
    throw new Error(`This file is not a valid .${extension} file, or it is protected or damaged.`);
  }

  const storedName = `${randomUUID()}.${extension}`;
  const storedPath = path.join(documentsFolder(), storedName);
  fs.mkdirSync(documentsFolder(), { recursive: true });
  fs.copyFileSync(sourcePath, storedPath);
  // Read-only, so opening a document to view it cannot change the saved evidence.
  fs.chmodSync(storedPath, 0o444);
  return { fileName: path.basename(sourcePath), storedName, sizeBytes };
}

/** Full path of a stored file. Throws if it is no longer there. */
export function storedFilePath(storedName: string): string {
  const storedPath = path.join(documentsFolder(), storedName);
  if (!fs.existsSync(storedPath)) {
    throw new Error('This file is missing from the documents folder. Restore it from a backup.');
  }
  return storedPath;
}

export function deleteStoredFile(storedName: string): void {
  const storedPath = path.join(documentsFolder(), storedName);
  if (fs.existsSync(storedPath)) {
    // Windows refuses to delete a read-only file.
    fs.chmodSync(storedPath, 0o666);
    fs.unlinkSync(storedPath);
  }
}
