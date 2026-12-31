import { safeStorage } from 'electron';
import { getDb } from '../db/client';
import { AI_PROVIDERS, type AiProvider, type AiSettings } from '../shared/ai-types';
import type { AiAccount } from './ask-ai';

const PROVIDER = 'ai_provider';
const MODEL = 'ai_model';
/** Encrypted for the Windows account that saved it. */
const KEY = 'ai_key';

function read(name: string): string | null {
  const row = getDb().prepare('SELECT value FROM app_meta WHERE key = ?').get(name);
  return row ? String(row.value) : null;
}

function write(name: string, value: string): void {
  getDb().prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)').run(name, value);
}

export function getAiSettings(): AiSettings {
  const provider = (read(PROVIDER) ?? 'claude') as AiProvider;
  return {
    provider,
    model: read(MODEL) ?? AI_PROVIDERS[provider].models[0].id,
    hasKey: read(KEY) !== null,
  };
}

/** Decrypts the saved key. It must stay in the main process. */
export function readApiKey(): string {
  const saved = read(KEY);
  if (!saved) {
    throw new Error('Save an API key in Settings first.');
  }
  try {
    return safeStorage.decryptString(Buffer.from(saved, 'base64'));
  } catch {
    throw new Error(
      'The saved API key can only be read by the Windows account that saved it. Enter the key again in Settings.',
    );
  }
}

/** Checks a choice from the window before it is used. */
export function requireAiModel(provider: string, model: string): AiProvider {
  const known = Object.hasOwn(AI_PROVIDERS, provider) ? (provider as AiProvider) : null;
  if (!known || !AI_PROVIDERS[known].models.some((item) => item.id === model)) {
    throw new Error('Choose an AI provider and model.');
  }
  return known;
}

export function saveAiSettings(provider: AiProvider, { apiKey, model }: AiAccount): void {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('This computer cannot encrypt the API key, so it was not saved.');
  }
  const encrypted = safeStorage.encryptString(apiKey).toString('base64');
  const save = getDb().transaction(() => {
    write(PROVIDER, provider);
    write(MODEL, model);
    write(KEY, encrypted);
  });
  save(undefined);
}

export function removeAiKey(): void {
  getDb().prepare('DELETE FROM app_meta WHERE key = ?').run(KEY);
}

/** After a restore on another PC, removes the key that cannot be read there. Returns if it did. */
export function removeUnreadableAiKey(): boolean {
  if (read(KEY) === null) {
    return false;
  }
  try {
    readApiKey();
    return false;
  } catch {
    removeAiKey();
    return true;
  }
}
