import { app, ipcMain } from 'electron';
import path from 'node:path';
import { initializeDatabase } from '../db/client';
import { runMigrations } from '../db/migrate';
import { registerAuthIpc } from '../auth/register-auth-ipc';
import { registerScanIpc } from '../scan/register-scan-ipc';
import { registerAssetIpc } from '../assets/register-asset-ipc';
import { registerLocationIpc } from '../locations/register-location-ipc';
import { registerCompanyIpc } from '../company/register-company-ipc';
import { registerBackupIpc } from '../backup/register-backup-ipc';
import { registerAiIpc } from '../ai/register-ai-ipc';
import { registerAdhicsIpc } from '../adhics/register-adhics-ipc';
import { registerRunChecksIpc } from '../run-checks/register-run-checks-ipc';
import { registerAssessmentIpc } from '../assessment/register-assessment-ipc';
import { registerAiEvidenceIpc } from '../evidence/register-ai-evidence-ipc';
import { registerEvidenceIpc } from '../evidence/register-evidence-ipc';
import { registerComplianceIpc } from '../compliance/register-compliance-ipc';
import { registerReportIpc } from '../report/register-report-ipc';
import { registerTaskIpc } from '../tasks/register-task-ipc';
import { requireAppSession } from '../auth/session';
import { errorMessage } from './error-message';
import { ipcChannels } from '../shared/ipc-channels';

export async function registerIpcHandlers(): Promise<void> {
  registerAuthIpc();
  registerTaskIpc();
  registerScanIpc();
  registerAssetIpc();
  registerLocationIpc();
  registerCompanyIpc();
  registerBackupIpc();
  registerAdhicsIpc();
  registerAiIpc();
  registerAssessmentIpc();
  registerRunChecksIpc();
  registerEvidenceIpc();
  registerAiEvidenceIpc();
  registerComplianceIpc();
  registerReportIpc();

  ipcMain.handle(ipcChannels.ping, () => {
    try {
      requireAppSession();
      return 'pong';
    } catch (error) {
      throw new Error(errorMessage(error));
    }
  });

  ipcMain.handle(ipcChannels.getAppVersion, () => app.getVersion());

  const dbPath = path.join(app.getPath('userData'), 'netxscan.sqlite');
  const db = await initializeDatabase(dbPath);
  runMigrations(db);
}
