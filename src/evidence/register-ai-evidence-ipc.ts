import { askInTask } from '../ai/ask-in-task';
import { requireAppSession, requireRole } from '../auth/session';
import { handle } from '../ipc/handle';
import { asNumber } from '../ipc/payload';
import { ipcChannels } from '../shared/ipc-channels';
import { assessmentQuestion, readAssessment } from './assess-evidence';
import { requireAiMayReplaceResult, requireControlForAi, saveAiReview } from './control-reviews';
import { chooseFilesForAi } from './documents';
import {
  getNeededEvidence,
  neededEvidenceQuestion,
  readNeededItems,
  saveNeededEvidence,
} from './needed-evidence';
import { readFilesForAi } from './read-for-ai';

export function registerAiEvidenceIpc(): void {
  handle(ipcChannels.neededEvidenceGet, (input) => {
    requireAppSession();
    return { needed: getNeededEvidence(asNumber(input.controlId) ?? 0) };
  });

  handle(ipcChannels.neededEvidenceAsk, async (input, event) => {
    const { username } = requireAppSession();
    const controlId = asNumber(input.controlId) ?? 0;
    // Everyone uses the saved list. Only an administrator can replace it.
    if (getNeededEvidence(controlId)) {
      requireRole('administrator');
    }
    const control = requireControlForAi(controlId);
    const items = await askInTask(
      event.sender,
      `AI list for ${control.code}`,
      () => neededEvidenceQuestion(control),
      readNeededItems,
    );
    return { needed: items && saveNeededEvidence(controlId, items, username) };
  });

  handle(ipcChannels.evidenceAssess, async (input, event) => {
    const { username, role } = requireAppSession();
    const controlId = asNumber(input.controlId) ?? 0;
    const control = requireControlForAi(controlId);
    requireAiMayReplaceResult(controlId, role);
    const versionIds = Array.isArray(input.versionIds) ? input.versionIds.map(Number) : [];
    const { sent, keptOut } = chooseFilesForAi(controlId, versionIds);

    const answer = await askInTask(
      event.sender,
      `AI review of ${control.code}`,
      async () =>
        assessmentQuestion(control, getNeededEvidence(controlId), await readFilesForAi(sent)),
      readAssessment,
    );
    if (answer) {
      saveAiReview(controlId, answer, username, {
        sent: sent.map((file) => file.versionId),
        keptOut,
      });
    }
    return { result: answer?.result ?? null };
  });
}
