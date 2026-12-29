import type { Asset, WinrmProgress } from '../shared/asset-types';
import { lookupAdComputerNames } from '../scan/ad-computer';
import { lookupMacWithNmap } from '../scan/nmap-mac';
import { mapPool } from '../scan/pool';
import {
  invokeWinrmDetails,
  isIpv4Literal,
  testWinrm,
  type WinrmCredential,
} from '../scan/winrm';
import type { TaskContext } from '../tasks/task-runner';
import { updateWinrm } from './repository';

const PROBES_AT_ONCE = 8;

function computerName(asset: Asset): string | null {
  const name = asset.hostname?.trim() ?? '';
  return name && !isIpv4Literal(name) ? name : null;
}

/**
 * Checks which devices answer WinRM, then reads the details of those that do. Each device is
 * saved as soon as it is done, so cancelling keeps the devices already checked.
 * Returns how many devices answered but did not let the app read their details.
 */
export async function checkAccessibility(
  assets: Asset[],
  credential: WinrmCredential,
  { signal, advance }: TaskContext,
  onProgress: (progress: WinrmProgress) => void,
): Promise<{ unreadable: number }> {
  const save = (
    { id: assetId, ipv4 }: Asset,
    winrmOk: boolean,
    osVersion: string | null,
    macAddress: string | null,
    hostname: string | null,
  ) => {
    updateWinrm(assetId, winrmOk, osVersion, macAddress, hostname);
    const status = winrmOk ? 'ok' : 'failed';
    onProgress({ assetId, ipv4, status, osVersion, macAddress, hostname });
    advance();
  };

  const reachable: Asset[] = [];
  await mapPool(assets, PROBES_AT_ONCE, async (asset) => {
    onProgress({ assetId: asset.id, ipv4: asset.ipv4, status: 'checking' });
    if (await testWinrm(asset.ipv4, signal)) {
      reachable.push(asset);
    } else {
      save(asset, false, null, await lookupMacWithNmap(asset.ipv4, signal), null);
    }
  });

  const unnamed = reachable.filter((asset) => !computerName(asset)).map((asset) => asset.ipv4);
  const adNames = await lookupAdComputerNames(unnamed, signal);

  // One at a time, because a wrong password on many devices at once can lock the account.
  let unreadable = 0;
  for (const asset of reachable) {
    const name = computerName(asset) ?? adNames.get(asset.ipv4);
    const details = name ? await invokeWinrmDetails(name, asset.ipv4, credential, signal) : null;
    if (name && !details) {
      unreadable += 1;
    }
    save(
      asset,
      true,
      details?.osVersion ?? null,
      details?.macAddress ?? null,
      details?.hostname ?? name ?? null,
    );
  }
  return { unreadable };
}
