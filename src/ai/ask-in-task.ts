import type { WebContents } from 'electron';
import { sendTaskStatus } from '../tasks/send-task-status';
import { runTask } from '../tasks/task-runner';
import { AI_CLIENTS, type AiQuestion } from './ask-ai';
import { getAiSettings, readApiKey } from './settings';

/**
 * Asks the chosen AI as a task that can be cancelled. `prepare` makes the question, such as by
 * reading files. Returns null when the task was cancelled.
 */
export async function askInTask<T>(
  sender: WebContents,
  label: string,
  prepare: () => Promise<Omit<AiQuestion, 'signal'>> | Omit<AiQuestion, 'signal'>,
  read: (answer: unknown) => T,
): Promise<T | null> {
  const { provider, model } = getAiSettings();
  const account = { model, apiKey: readApiKey() };
  let result: T | null = null;
  const { cancelled } = await runTask(
    { kind: 'ai', label, total: null, onStatus: sendTaskStatus(sender) },
    async ({ signal }) => {
      const question = await prepare();
      signal.throwIfAborted();
      result = read(await AI_CLIENTS[provider].ask(account, { ...question, signal }));
    },
  );
  return cancelled ? null : result;
}
