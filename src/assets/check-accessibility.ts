import type { Asset, WinrmProgress } from '../shared/asset-types';
import { lookupAdComputerNames } from '../scan/ad-computer';
import { lookupMacWithNmap } from '../scan/nmap-mac';
import { mapPool } from '../scan/pool';
import {
  invokeWinrmDetails,
  isIpv4Literal,
  testWinrm,
  type WinrmCredential,
  type WinrmDetails,
} from '../scan/winrm';
import type { TaskContext } from '../tasks/task-runner';
import { getAssetById, listAssets, updateWinrm } from './repository';

const PROBES_AT_ONCE = 8;

function computerName(asset: Asset): string | null {
  const name = asset.hostname?.trim() ?? '';
  return name && !isIpv4Literal(name) ? name : null;
}

/** nmap only knows the IP address, so its MAC can be that of another device using it now. */
function isOwnMac(asset: Asset, macAddress: string): boolean {
  if (asset.macs.length > 0) {
    return asset.macs.some(({ address }) => address === macAddress);
  }
  return !listAssets().some(({ macs }) => macs.some(({ address }) => address === macAddress));
}

/** Whether the details came from another computer that now uses the device's name or address. */
function isReplaced(asset: Asset, details: WinrmDetails): boolean {
  if (asset.hardwareId && details.hardwareId) {
    return asset.hardwareId !== details.hardwareId;
  }
  const foundByAddress = !computerName(asset) && asset.macs.length > 0;
  return foundByAddress && !asset.macs.some(({ address }) => details.macAddresses.includes(address));
}

/**
 * Checks which devices answer WinRM, then reads the details of those that do. Each device is
 * saved as soon as it is done, so cancelling keeps the devices already checked.
 * Returns how many devices answered but did not let the app read their details, and how many
 * turned out to be another computer.
 */
export async function checkAccessibility(
  assets: Asset[],
  credential: WinrmCredential,
  { signal, advance }: TaskContext,
  onProgress: (progress: WinrmProgress) => void,
): Promise<{ unreadable: number; replaced: number }> {
  const save = (assetId: number, winrmOk: boolean, details?: Partial<WinrmDetails>) => {
    updateWinrm(assetId, winrmOk, details);
    const asset = getAssetById(assetId);
    if (asset) {
      onProgress({ status: 'done', assetId, asset });
    }
    advance();
  };

  const reachable: Asset[] = [];
  await mapPool(assets, PROBES_AT_ONCE, async (asset) => {
    onProgress({ status: 'checking', assetId: asset.id });
    if (await testWinrm(asset.ipv4, signal)) {
      reachable.push(asset);
      return;
    }
    const mac = await lookupMacWithNmap(asset.ipv4, signal);
    save(asset.id, false, { macAddresses: mac && isOwnMac(asset, mac) ? [mac] : [] });
  });

  const unnamed = reachable.filter((asset) => !computerName(asset)).map((asset) => asset.ipv4);
  const adNames = await lookupAdComputerNames(unnamed, signal);

  // One at a time, because a wrong password on many devices at once can lock the account.
  let unreadable = 0;
  let replaced = 0;
  for (const asset of reachable) {
    const name = computerName(asset) ?? adNames.get(asset.ipv4);
    const details = name ? await invokeWinrmDetails(name, asset.ipv4, credential, signal) : null;
    if (details && isReplaced(asset, details)) {
      replaced += 1;
      save(asset.id, false);
      continue;
    }
    if (name && !details) {
      unreadable += 1;
    }
    save(asset.id, true, { ...details, hostname: details?.hostname ?? name ?? null });
  }
  return { unreadable, replaced };
}
