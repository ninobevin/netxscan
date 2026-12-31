import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import fs from 'node:fs';
import { Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import * as tar from 'tar';

/**
 * A backup file is a compressed tar archive, encrypted with AES-256-GCM:
 * marker, salt, IV, encrypted archive, authentication tag.
 */
const MARKER = Buffer.from('NETXSCAN-BACKUP1');
const SALT_BYTES = 16;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const HEADER_BYTES = MARKER.length + SALT_BYTES + IV_BYTES;

/** Makes the key from the password. Slow on purpose, so that guessing passwords is slow too. */
function deriveKey(password: string, salt: Buffer): Buffer {
  return scryptSync(password, salt, 32, { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 });
}

/** Writes the named files and folders of `folder` to an encrypted backup file. */
export async function writeBackupFile(
  target: string,
  password: string,
  folder: string,
  names: string[],
  signal: AbortSignal,
): Promise<void> {
  const salt = randomBytes(SALT_BYTES);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', deriveKey(password, salt), iv);

  fs.writeFileSync(target, Buffer.concat([MARKER, salt, iv]));
  await pipeline(
    tar.create({ cwd: folder, gzip: true, strict: true }, names),
    cipher,
    fs.createWriteStream(target, { flags: 'a' }),
    { signal },
  );
  fs.appendFileSync(target, cipher.getAuthTag());
}

function readBytes(filePath: string, start: number, length: number): Buffer {
  const file = fs.openSync(filePath, 'r');
  try {
    const bytes = Buffer.alloc(length);
    fs.readSync(file, bytes, 0, length, start);
    return bytes;
  } finally {
    fs.closeSync(file);
  }
}

/** Extracts a backup file into `destination`. Nothing is written unless the whole file is intact. */
export async function readBackupFile(
  source: string,
  password: string,
  destination: string,
  signal: AbortSignal,
): Promise<void> {
  const tagStart = fs.statSync(source).size - TAG_BYTES;
  const header = readBytes(source, 0, HEADER_BYTES);
  if (tagStart <= HEADER_BYTES || !header.subarray(0, MARKER.length).equals(MARKER)) {
    throw new Error('This is not a NetXScan backup file.');
  }
  const iv = header.subarray(-IV_BYTES);
  const key = deriveKey(password, header.subarray(MARKER.length, -IV_BYTES));
  const tag = readBytes(source, tagStart, TAG_BYTES);

  const decryptInto = (output: NodeJS.WritableStream) =>
    pipeline(
      fs.createReadStream(source, { start: HEADER_BYTES, end: tagStart - 1 }),
      createDecipheriv('aes-256-gcm', key, iv).setAuthTag(tag),
      output,
      { signal },
    );

  // The tag is only checked at the end, so read the file once before trusting any of it.
  try {
    await decryptInto(new Writable({ write: (_chunk, _encoding, done) => done() }));
  } catch (error) {
    signal.throwIfAborted();
    throw new Error('The password is wrong, or the backup file is damaged.', { cause: error });
  }
  await decryptInto(tar.extract({ cwd: destination, strict: true }));
}
