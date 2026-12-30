import { safeStorage } from 'electron';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../db/client';
import { openTestDatabase } from '../db/test-database';
import { getAiSettings, readApiKey, removeAiKey, requireAiModel, saveAiSettings } from './settings';

vi.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: vi.fn(() => true),
    encryptString: (text: string) => Buffer.from([...text].reverse().join('')),
    decryptString: (data: Buffer) => [...data.toString()].reverse().join(''),
  },
}));

let cleanUp: () => void;
beforeEach(async () => {
  ({ cleanUp } = await openTestDatabase());
});
afterEach(() => cleanUp());

describe('AI settings', () => {
  it('start with Claude and no key', () => {
    expect(getAiSettings()).toEqual({
      provider: 'claude',
      model: 'claude-opus-5-6',
      hasKey: false,
    });
    expect(() => readApiKey()).toThrow('Save an API key in Settings first.');
  });

  it('keep the key encrypted, and never return it with the settings', () => {
    saveAiSettings('claude', { apiKey: 'sk-test', model: 'claude-sonnet-5-6' });
    expect(readApiKey()).toBe('sk-test');
    expect(getAiSettings()).toEqual({
      provider: 'claude',
      model: 'claude-sonnet-5-6',
      hasKey: true,
    });
    const stored = JSON.stringify(getDb().prepare('SELECT value FROM app_meta').all());
    expect(stored).not.toContain('sk-test');
  });

  it('forget a removed key but keep the model', () => {
    saveAiSettings('claude', { apiKey: 'sk-test', model: 'claude-sonnet-5-6' });
    removeAiKey();
    expect(getAiSettings()).toMatchObject({ model: 'claude-sonnet-5-6', hasKey: false });
  });

  it('are not saved when the key cannot be encrypted', () => {
    vi.mocked(safeStorage.isEncryptionAvailable).mockReturnValueOnce(false);
    expect(() => saveAiSettings('claude', { apiKey: 'sk-test', model: 'x' })).toThrow(
      'cannot encrypt',
    );
    expect(getAiSettings().hasKey).toBe(false);
  });

  it('accept only listed providers and models', () => {
    expect(requireAiModel('claude', 'claude-opus-5-6')).toBe('claude');
    expect(() => requireAiModel('claude', 'other')).toThrow('Choose an AI provider');
    expect(() => requireAiModel('toString', 'x')).toThrow('Choose an AI provider');
  });
});
