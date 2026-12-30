import { ipcMain } from 'electron';
import { requireAppSession, requireRole } from '../auth/session';
import { errorMessage } from '../ipc/error-message';
import { asBody, asNumber, asString } from '../ipc/payload';
import type { ScriptRunner } from '../shared/adhics-types';
import { ipcChannels } from '../shared/ipc-channels';
import type {
  ManualResult,
  NotCheckedReason,
  StartAssessmentInput,
} from '../shared/assessment-types';
import { getRunningTask } from '../tasks/task-runner';
import {
  discardAssessment,
  finishAssessment,
  getAssessment,
  getStartOverview,
  listAssessments,
  listCurrentResults,
  listResultHistory,
  recordManualResult,
  setNotCheckedReason,
  startAssessment,
} from './repository';

function requireId(value: unknown): number {
  const id = asNumber(value);
  if (!id) {
    throw new Error('Id is required.');
  }
  return id;
}

/** An assessment can't end while its checks are still saving results. */
function requireNoChecksRunning(): void {
  const task = getRunningTask();
  if (task?.kind === 'checks') {
    throw new Error(`${task.label} is running. Wait for it to finish or cancel it.`);
  }
}

function parseStartInput(payload: unknown): StartAssessmentInput {
  const input = asBody(payload);
  if (!Array.isArray(input.methods)) {
    throw new Error('Choose at least one type of check.');
  }
  const methods = input.methods as ScriptRunner[];
  if (input.type === 'full') {
    return { type: 'full', methods };
  }
  if (input.type === 'device') {
    return {
      type: 'device',
      assetId: requireId(input.assetId),
      scope: input.scope === 'failed' ? 'failed' : 'all',
      methods,
    };
  }
  throw new Error('Choose a full assessment or a device recheck.');
}

/** Registers a handler that returns `{ ok: true, ... }`, or `{ ok: false, error }` if it throws. */
function handle(channel: string, action: (payload: unknown) => object): void {
  ipcMain.handle(channel, (_event, payload: unknown) => {
    try {
      return { ok: true, ...action(payload) };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });
}

export function registerAssessmentIpc(): void {
  handle(ipcChannels.assessmentList, () => {
    requireAppSession();
    return { assessments: listAssessments() };
  });

  handle(ipcChannels.assessmentGet, (payload) => {
    requireAppSession();
    return { assessment: getAssessment(requireId(asBody(payload).id)) };
  });

  handle(ipcChannels.assessmentCurrentResults, () => {
    requireAppSession();
    return { results: listCurrentResults() };
  });

  handle(ipcChannels.assessmentResultHistory, (payload) => {
    requireAppSession();
    const input = asBody(payload);
    return { history: listResultHistory(requireId(input.assetId), requireId(input.scriptId)) };
  });

  handle(ipcChannels.assessmentStartOverview, () => {
    requireRole('administrator');
    return { overview: getStartOverview() };
  });

  handle(ipcChannels.assessmentStart, (payload) => {
    const session = requireRole('administrator');
    return { assessment: startAssessment(parseStartInput(payload), session.username) };
  });

  handle(ipcChannels.assessmentRecordResult, (payload) => {
    requireRole('administrator');
    const input = asBody(payload);
    const result = input.result === null ? null : (asString(input.result) as ManualResult);
    return { assessment: recordManualResult(requireId(input.resultId), result) };
  });

  handle(ipcChannels.assessmentSetNotCheckedReason, (payload) => {
    requireRole('administrator');
    const input = asBody(payload);
    const reason = input.reason === null ? null : (asString(input.reason) as NotCheckedReason);
    return { assessment: setNotCheckedReason(requireId(input.deviceId), reason) };
  });

  handle(ipcChannels.assessmentFinish, (payload) => {
    requireRole('administrator');
    requireNoChecksRunning();
    return { assessment: finishAssessment(requireId(asBody(payload).id)) };
  });

  handle(ipcChannels.assessmentDiscard, (payload) => {
    requireRole('administrator');
    requireNoChecksRunning();
    return { assessments: discardAssessment(requireId(asBody(payload).id)) };
  });
}
