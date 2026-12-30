import { getAssessment } from '../assessment/repository';
import { requireRole } from '../auth/session';
import { handle } from '../ipc/handle';
import { asNumber, asString } from '../ipc/payload';
import { ipcChannels } from '../shared/ipc-channels';
import type { RunCounts } from '../shared/run-types';
import { sendTaskStatus } from '../tasks/send-task-status';
import { runTask } from '../tasks/task-runner';
import { getRunOverview, listDevicesToRun } from './repository';
import { runChecks } from './run-checks';

export function registerRunChecksIpc(): void {
  handle(ipcChannels.runOverview, (input) => {
    requireRole('administrator');
    return { overview: getRunOverview(asNumber(input.assessmentId) ?? 0) };
  });

  handle(ipcChannels.runStart, async (input, event) => {
    requireRole('administrator');
    const assessmentId = asNumber(input.assessmentId) ?? 0;
    const username = asString(input.username).trim();
    const password = asString(input.password);

    const { scripts, nmapChecks } = getRunOverview(assessmentId);
    if (scripts + nmapChecks === 0) {
      throw new Error('There are no scripts or nmap checks left that can run.');
    }
    if (scripts > 0 && (!username || !password)) {
      throw new Error('Windows username and password are required.');
    }

    const devices = listDevicesToRun(assessmentId);
    let counts: RunCounts | null = null;
    const { cancelled } = await runTask(
      {
        kind: 'checks',
        label: `Checks of ${getAssessment(assessmentId).seriesNumber}`,
        total: devices.reduce((total, device) => total + device.checks.length, 0),
        onStatus: sendTaskStatus(event.sender),
      },
      async (task) => {
        counts = await runChecks(devices, scripts > 0 ? { username, password } : null, task);
      },
    );
    return { assessment: getAssessment(assessmentId), cancelled, counts };
  });
}
