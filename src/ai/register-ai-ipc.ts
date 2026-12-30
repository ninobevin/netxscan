import { requireControl } from '../adhics/control-settings';
import { requireRole } from '../auth/session';
import { handle } from '../ipc/handle';
import { asNumber, asString } from '../ipc/payload';
import type { ScriptRequest, WrittenScript } from '../shared/ai-types';
import { ipcChannels } from '../shared/ipc-channels';
import { sendTaskStatus } from '../tasks/send-task-status';
import { runTask } from '../tasks/task-runner';
import { AI_CLIENTS } from './ask-ai';
import { getAiSettings, readApiKey, removeAiKey, requireAiModel, saveAiSettings } from './settings';
import { buildScript, scriptQuestion } from './write-script';

function readScriptRequest(input: Record<string, unknown>): ScriptRequest {
  const name = asString(input.name).trim();
  const description = asString(input.description).trim();
  const runner = asString(input.runner);
  if (!name || !description) {
    throw new Error('Enter a name and a description first.');
  }
  if (runner !== 'winrm' && runner !== 'nmap') {
    throw new Error('Manual checks have no script.');
  }
  return { controlId: asNumber(input.controlId) ?? 0, name, description, runner };
}

export function registerAiIpc(): void {
  handle(ipcChannels.aiGetSettings, () => {
    requireRole('administrator');
    return { settings: getAiSettings() };
  });

  handle(ipcChannels.aiSaveSettings, async (input) => {
    requireRole('administrator');
    const model = asString(input.model);
    const provider = requireAiModel(asString(input.provider), model);
    // Without a new key, only the model changes.
    const account = { model, apiKey: asString(input.apiKey).trim() || readApiKey() };
    await AI_CLIENTS[provider].checkKey(account);
    saveAiSettings(provider, account);
    return { settings: getAiSettings() };
  });

  handle(ipcChannels.aiRemoveKey, () => {
    requireRole('administrator');
    removeAiKey();
    return { settings: getAiSettings() };
  });

  handle(ipcChannels.aiWriteScript, async (input, event) => {
    requireRole('administrator');
    const request = readScriptRequest(input);
    const control = requireControl(request.controlId);
    const { provider, model } = getAiSettings();
    const account = { model, apiKey: readApiKey() };

    let script: WrittenScript | null = null;
    await runTask(
      {
        kind: 'ai',
        label: `AI script for ${control.code}`,
        total: null,
        onStatus: sendTaskStatus(event.sender),
      },
      async ({ signal }) => {
        const question = scriptQuestion(request, control);
        const answer = await AI_CLIENTS[provider].ask(account, { ...question, signal });
        script = buildScript(answer, request.runner, control.code);
      },
    );
    return { script };
  });
}
