import { mapPool } from '../scan/pool';
import type { WinrmCredential } from '../scan/winrm';
import type { NotCheckedReason } from '../shared/assessment-types';
import type { RunCounts } from '../shared/run-types';
import type { TaskContext } from '../tasks/task-runner';
import { findWindowsName, isOnline, readAddressOwners, signIn } from './find-devices';
import { saveNotCheckedReason, saveScriptResult, type DeviceToRun } from './repository';
import { runScript } from './run-script';

const PROBES_AT_ONCE = 8;
const DEVICES_AT_ONCE = 4;
/** Domains often lock an account after 5 wrong passwords, so stop well before that. */
const MAX_REFUSED_SIGN_INS = 3;

type OnlineDevice = DeviceToRun & {
  /** The name to run Windows scripts on. Null when they can't run. */
  windowsName: string | null;
  /** Whether its name now belongs to another PC. */
  replaced: boolean;
};

/** Why the Windows scripts of an online device were skipped. */
function skippedScriptsReason({ asset, replaced }: OnlineDevice): NotCheckedReason {
  if (asset.inDomain === null) {
    return 'domain_not_known';
  }
  if (!asset.inDomain) {
    return 'not_in_domain';
  }
  return replaced ? 'address_changed' : 'no_remote_access';
}

/**
 * Runs the checks of an assessment. Nothing runs on a device that does not answer, or that turns
 * out to be another one. Each result is saved at once, so cancelling keeps what is done.
 */
export async function runChecks(
  devices: DeviceToRun[],
  credential: WinrmCredential | null,
  { signal, advance }: TaskContext,
): Promise<RunCounts> {
  const counts: RunCounts = { pass: 0, fail: 0, error: 0, skipped: 0, refused: [] };
  const skip = () => {
    counts.skipped += 1;
    advance();
  };

  const online: OnlineDevice[] = [];
  await mapPool(devices, PROBES_AT_ONCE, async (device) => {
    const hasScripts = device.checks.some((check) => check.runner === 'winrm');
    const windowsName =
      hasScripts && credential ? await findWindowsName(device.asset, signal) : null;
    if (windowsName || (await isOnline(device.asset.ipv4, signal))) {
      online.push({ ...device, windowsName, replaced: false });
      return;
    }
    saveNotCheckedReason(device.id, 'offline');
    device.checks.forEach(skip);
  });

  // One at a time, because a wrong password on many devices at once can lock the account.
  let accepted = false;
  for (const device of online) {
    if (!device.windowsName || !credential) {
      continue;
    }
    const answer = await signIn(device.asset, device.windowsName, credential, signal);
    if (answer === 'ok') {
      accepted = true;
      continue;
    }
    if (answer === 'refused') {
      counts.refused.push(device.windowsName);
    }
    device.replaced = answer === 'replaced';
    device.windowsName = null;
    if (!accepted && counts.refused.length >= MAX_REFUSED_SIGN_INS) {
      throw new Error(
        `${MAX_REFUSED_SIGN_INS} computers did not accept the Windows login, so the run was stopped before your account could be locked. Check the username and password.`,
      );
    }
  }

  const isUsedByAnother = await readAddressOwners();
  await mapPool(online, DEVICES_AT_ONCE, async (device) => {
    const { asset, windowsName } = device;
    // A PC that accepted the login is certain, so it does not need its last known address.
    const nmapTarget = windowsName ?? (isUsedByAnother(asset) ? null : asset.ipv4);
    let reason: NotCheckedReason | null = null;
    for (const { resultId, runner, body, timeoutSec } of device.checks) {
      const target = runner === 'winrm' ? windowsName : nmapTarget;
      if (!target) {
        reason = runner === 'nmap' ? 'address_changed' : (reason ?? skippedScriptsReason(device));
        skip();
        continue;
      }
      const result = await runScript(body, {
        target,
        timeoutSec,
        signal,
        ...(runner === 'winrm' && credential ? { credential } : {}),
      });
      saveScriptResult(resultId, result);
      counts[result.result] += 1;
      advance();
    }
    saveNotCheckedReason(device.id, reason);
  });
  return counts;
}
