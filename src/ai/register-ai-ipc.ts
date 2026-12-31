import { requireControl } from '../adhics/control-settings';
import { requireAppSession, requireRole } from '../auth/session';
import { handle } from '../ipc/handle';
import { asNumber, asString } from '../ipc/payload';
import type { ScriptRequest } from '../shared/ai-types';
import { ipcChannels } from '../shared/ipc-channels';
import { AI_CLIENTS } from './ask-ai';
import { askInTask } from './ask-in-task';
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
    requireAppSession();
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
    const script = await askInTask(
      event.sender,
      `AI script for ${control.code}`,
      () => scriptQuestion(request, control),
      (answer) => buildScript(answer, request.runner, control.code),
    );
    return { script };
  });
}
