import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAiSettings, readApiKey, saveAiSettings } from '../ai/settings';
import { getDb, initializeDatabase } from '../db/client';
import { runMigrations } from '../db/migrate';
import { openTestDatabase } from '../db/test-database';
import { createBackup, lastBackupAt, restoreBackup } from './backup';
import { writeBackupFile } from './backup-file';

const pc = vi.hoisted(() => ({ name: 'PC-1' }));
// Like Windows, only the PC that encrypted a text can decrypt it.
vi.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (text: string) => Buffer.from(`${pc.name}:${text}`),
    decryptString: (data: Buffer) => {
      const [name, text] = data.toString().split(':');
      if (name !== pc.name) {
        throw new Error('Cannot decrypt.');
      }
      return text;
    },
  },
}));

const PASSWORD = 'a long password';
const { signal } = new AbortController();

let cleanUp: () => void;
let outside: string;
let backupFile: string;

const dataFolder = () => path.dirname(getDb().filePath);
const inData = (...names: string[]) => path.join(dataFolder(), ...names);

function setClinic(name: string): void {
  getDb().prepare('UPDATE company_profile SET name = ?').run(name);
}

function clinic(): unknown {
  return getDb().prepare('SELECT name FROM company_profile').get()?.name;
}

/** Saves a read-only document, as the app does. */
function addDocumentFile(name: string, content: string): void {
  fs.mkdirSync(inData('documents'), { recursive: true });
  fs.writeFileSync(inData('documents', name), content, { mode: 0o444 });
}

beforeEach(async () => {
  pc.name = 'PC-1';
  ({ cleanUp } = await openTestDatabase());
  outside = fs.mkdtempSync(path.join(os.tmpdir(), 'netxscan-backups-'));
  backupFile = path.join(outside, 'test.nxbackup');
  setClinic('Before');
  addDocumentFile('policy.pdf', 'first policy');
  fs.writeFileSync(inData('company-logo.png'), 'logo');
});

afterEach(() => {
  cleanUp();
  fs.rmSync(outside, { recursive: true, force: true });
});

/** The names in the data folder, to show that nothing temporary stays behind. */
const dataNames = () => fs.readdirSync(dataFolder()).sort();
const USUAL_NAMES = ['company-logo.png', 'documents', 'netxscan.sqlite'];

describe('a backup', () => {
  it('brings back the database, documents and logo, and keeps the replaced data', async () => {
    await createBackup(backupFile, PASSWORD, signal);
    expect(lastBackupAt()).not.toBeNull();
    expect(dataNames()).toEqual(USUAL_NAMES);
    expect(fs.readdirSync(outside)).toEqual(['test.nxbackup']);

    setClinic('After');
    addDocumentFile('later.pdf', 'added later');
    fs.rmSync(inData('company-logo.png'));
    const { previousDataFolder } = await restoreBackup(backupFile, PASSWORD, signal);

    expect(clinic()).toBe('Before');
    expect(fs.readdirSync(inData('documents'))).toEqual(['policy.pdf']);
    expect(fs.readFileSync(inData('documents', 'policy.pdf'), 'utf8')).toBe('first policy');
    expect(fs.statSync(inData('documents', 'policy.pdf')).mode & 0o222).toBe(0);
    expect(fs.readFileSync(inData('company-logo.png'), 'utf8')).toBe('logo');
    expect(dataNames()).toEqual([path.basename(previousDataFolder), ...USUAL_NAMES]);

    expect(fs.readdirSync(path.join(previousDataFolder, 'documents'))).toContain('later.pdf');
    await initializeDatabase(path.join(previousDataFolder, 'netxscan.sqlite'));
    expect(clinic()).toBe('After');
  });

  it('does not contain readable data', async () => {
    await createBackup(backupFile, PASSWORD, signal);
    const content = fs.readFileSync(backupFile, 'latin1');
    expect(content).not.toContain('first policy');
    expect(content).not.toContain('SQLite');
  });

  it('is not saved when it is cancelled', async () => {
    const cancelled = AbortSignal.abort();
    await expect(createBackup(backupFile, PASSWORD, cancelled)).rejects.toThrow();
    expect(fs.readdirSync(outside)).toEqual([]);
    expect(dataNames()).toEqual(USUAL_NAMES);
    expect(lastBackupAt()).toBeNull();
  });
});

describe('the AI key', () => {
  it('still works after a restore on the same PC', async () => {
    saveAiSettings('claude', { apiKey: 'sk-test', model: 'claude-sonnet-5-6' });
    await createBackup(backupFile, PASSWORD, signal);
    expect((await restoreBackup(backupFile, PASSWORD, signal)).aiKeyRemoved).toBe(false);
    expect(readApiKey()).toBe('sk-test');
  });

  it('is removed on another PC, where it cannot be decrypted', async () => {
    saveAiSettings('claude', { apiKey: 'sk-test', model: 'claude-sonnet-5-6' });
    await createBackup(backupFile, PASSWORD, signal);
    pc.name = 'PC-2';
    expect((await restoreBackup(backupFile, PASSWORD, signal)).aiKeyRemoved).toBe(true);
    expect(getAiSettings()).toMatchObject({ model: 'claude-sonnet-5-6', hasKey: false });
  });
});

describe('a restore changes nothing', () => {
  const expectUnchanged = () => {
    expect(clinic()).toBe('After');
    expect(dataNames()).toEqual(USUAL_NAMES);
    expect(fs.readdirSync(inData('documents'))).toEqual(['policy.pdf']);
  };

  beforeEach(async () => {
    await createBackup(backupFile, PASSWORD, signal);
    setClinic('After');
  });

  it('with a wrong password', async () => {
    await expect(restoreBackup(backupFile, 'another password', signal)).rejects.toThrow(
      'The password is wrong',
    );
    expectUnchanged();
  });

  it('with a damaged file', async () => {
    const bytes = fs.readFileSync(backupFile);
    bytes[bytes.length - 100] ^= 1;
    fs.writeFileSync(backupFile, bytes);
    await expect(restoreBackup(backupFile, PASSWORD, signal)).rejects.toThrow('damaged');
    expectUnchanged();
  });

  it.each(['', 'some other file that is long enough to have a header'])(
    'with a file that is not a backup',
    async (content) => {
      fs.writeFileSync(backupFile, content);
      await expect(restoreBackup(backupFile, PASSWORD, signal)).rejects.toThrow(
        'not a NetXScan backup',
      );
      expectUnchanged();
    },
  );

  it('when it is cancelled', async () => {
    await expect(restoreBackup(backupFile, PASSWORD, AbortSignal.abort())).rejects.toThrow();
    expectUnchanged();
  });

  it('when the database in the backup cannot be opened', async () => {
    const broken = fs.mkdtempSync(path.join(outside, 'broken-'));
    fs.writeFileSync(path.join(broken, 'backup.sqlite'), 'not a database'.repeat(500));
    await writeBackupFile(backupFile, PASSWORD, broken, ['backup.sqlite'], signal);
    await expect(restoreBackup(backupFile, PASSWORD, signal)).rejects.toThrow(
      'nothing was changed',
    );
    expectUnchanged();
    runMigrations(getDb());
  });
});
