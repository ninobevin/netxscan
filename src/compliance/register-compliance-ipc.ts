import { ipcMain } from 'electron';
import { requireAppSession } from '../auth/session';
import { errorMessage } from '../ipc/error-message';
import type { ComplianceSummaryResult } from '../shared/compliance-types';
import { ipcChannels } from '../shared/ipc-channels';
import { getCurrentSummary } from './state';

export function registerComplianceIpc(): void {
  ipcMain.handle(ipcChannels.complianceSummary, (): ComplianceSummaryResult => {
    try {
      requireAppSession();
      return { ok: true, summary: getCurrentSummary() };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });
}
