import type { ScriptRunner } from './adhics-types';

export type AiProvider = 'claude';

export type AiSettings = {
  provider: AiProvider;
  model: string;
  /** The key itself is never sent to the window. */
  hasKey: boolean;
};

/** The providers and models an administrator can choose. The first model is the default. */
export const AI_PROVIDERS: Record<
  AiProvider,
  { label: string; keyPage: string; models: { id: string; label: string }[] }
> = {
  claude: {
    label: 'Claude (Anthropic)',
    keyPage: 'platform.claude.com',
    models: [
      { id: 'claude-opus-5-6', label: 'Claude Opus 5.6 (recommended)' },
      { id: 'claude-sonnet-5-6', label: 'Claude Sonnet 5.6 (lower cost)' },
    ],
  },
};

/** What the AI gets to write a script. Nothing about devices or people is in it. */
export type ScriptRequest = {
  controlId: number;
  name: string;
  description: string;
  runner: Exclude<ScriptRunner, 'manual'>;
};

export type WrittenScript = {
  body: string;
  /** What the script reads and when it passes, in plain words. */
  explanation: string;
};

export type AiSettingsResult = { ok: true; settings: AiSettings } | { ok: false; error: string };

/** The script is null when the person cancelled. */
export type WriteScriptResult =
  { ok: true; script: WrittenScript | null } | { ok: false; error: string };
