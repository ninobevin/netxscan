import type { AiProvider } from '../shared/ai-types';
import { askClaude, checkClaudeKey } from './claude';

export type AiAccount = { apiKey: string; model: string };

/** A file the AI reads. `data` is base64, or plain text for the kind `text`. Images are JPEG. */
export type AiFile = { kind: 'pdf' | 'image' | 'text'; name: string; data: string };

export type AiQuestion = {
  /** How the AI should work. */
  instructions: string;
  prompt: string;
  /** JSON Schema the answer must match. */
  schema: Record<string, unknown>;
  /** Files to read before the prompt. */
  files?: AiFile[];
  signal: AbortSignal;
};

type AiClient = {
  /** Throws a message for the user when the key or model can't be used. */
  checkKey: (account: AiAccount) => Promise<void>;
  /** Returns the answer as parsed JSON. */
  ask: (account: AiAccount, question: AiQuestion) => Promise<unknown>;
};

/** To support another provider, add it here and to AI_PROVIDERS. */
export const AI_CLIENTS: Record<AiProvider, AiClient> = {
  claude: { checkKey: checkClaudeKey, ask: askClaude },
};
