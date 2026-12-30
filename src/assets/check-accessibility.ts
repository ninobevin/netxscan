import type { Asset, WinrmProgress } from '../shared/asset-types';
import { lookupAdComputers } from '../scan/ad-computer';
import { lookupMacWithNmap } from '../scan/nmap-mac';
import { mapPool } from '../scan/pool';
import {
  invokeWinrmDetails,
  testWinrm,
  type WinrmCredential,
  type WinrmDetails,
} from '../scan/winrm';
import type { TaskContext } from '../tasks/task-runner';
import { computerName, isReplaced } from './identify-pc';
import { getAssetById, listAssets, updateAsset, updateWinrm } from './repository';

const PROBES_AT_ONCE = 8;

/** nmap only knows the IP address, so its MAC can be that of another device using it now. */
function isOwnMac(asset: Asset, macAddress: string): boolean {
  if (asset.macs.length > 0) {
    return asset.macs.some(({ address }) => address === macAddress);
  }
  return !listAssets().some(({ macs }) => macs.some(({ address }) => address === macAddress));
}

/**
 * Checks which devices answer WinRM, then reads the details of those that do. Each device is
 * saved as soon as it is done, so cancelling keeps the devices already checked.
 * Devices with a name are also looked up in Active Directory, to save if they are in the domain.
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
  const domain = await lookupAdComputers(unnamed, signal);
  const nameOf = (asset: Asset) =>
    computerName(asset) ?? domain?.nameByAddress.get(asset.ipv4) ?? null;
  // A failed lookup, or a device without a name, says nothing about the domain.
  for (const asset of domain ? assets : []) {
    const name = nameOf(asset);
    if (name) {
      updateAsset(asset.id, { inDomain: domain?.hasName(name) });
    }
  }

  // One at a time, because a wrong password on many devices at once can lock the account.
  let unreadable = 0;
  let replaced = 0;
  for (const asset of reachable) {
    const name = nameOf(asset);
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
