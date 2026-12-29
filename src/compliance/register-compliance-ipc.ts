import { ipcMain } from 'electron';
import { requireAppSession } from '../auth/session';
import { errorMessage } from '../ipc/error-message';
import { asBody, asNumber } from '../ipc/payload';
import type { ComplianceSummaryResult, DeviceComplianceResult } from '../shared/compliance-types';
import { ipcChannels } from '../shared/ipc-channels';
import { getDeviceCompliance } from './device';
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

  ipcMain.handle(
    ipcChannels.complianceDevice,
    (_event, payload: unknown): DeviceComplianceResult => {
      try {
        requireAppSession();
        return { ok: true, device: getDeviceCompliance(asNumber(asBody(payload).assetId) ?? 0) };
      } catch (error) {
        return { ok: false, error: errorMessage(error) };
      }
    },
  );
}
