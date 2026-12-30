import { computerName, isReplaced } from '../assets/identify-pc';
import { readArpTable } from '../scan/arp-table';
import { withoutSharedMacs } from '../scan/match-hosts';
import { answersNmap } from '../scan/nmap-discover';
import { pingHost } from '../scan/ping-host';
import { answersWinrm, invokeWinrmDetails, type WinrmCredential } from '../scan/winrm';
import type { Asset } from '../shared/asset-types';
import { isSafeTarget } from './run-script';

/** Whether a device answers. Some devices ignore ping, so nmap tries common ports too. */
export async function isOnline(ipv4: string, signal: AbortSignal): Promise<boolean> {
  return (await pingHost(ipv4, signal)).live || answersNmap(ipv4, signal);
}

/**
 * The name to run Windows scripts on. Null when the device is not in the domain or WinRM does not
 * answer. The name is used because the last known IP address can belong to another device by now.
 */
export async function findWindowsName(asset: Asset, signal: AbortSignal): Promise<string | null> {
  const name = asset.inDomain ? computerName(asset) : null;
  return name && isSafeTarget(name) && (await answersWinrm(name, signal)) ? name : null;
}

/** Signs in to a PC, and makes sure that it is the device in the inventory. */
export async function signIn(
  asset: Asset,
  name: string,
  credential: WinrmCredential,
  signal: AbortSignal,
): Promise<'ok' | 'refused' | 'replaced'> {
  const details = await invokeWinrmDetails(name, asset.ipv4, credential, signal);
  if (!details) {
    return 'refused';
  }
  return isReplaced(asset, details) ? 'replaced' : 'ok';
}

/**
 * Returns a test for whether another device now uses an asset's last known IP address. It can only
 * tell on the same network, where this computer sees MAC addresses.
 */
export async function readAddressOwners(): Promise<(asset: Asset) => boolean> {
  const hosts = [...(await readArpTable())].map(([ipv4, macAddress]) => ({
    ipv4,
    macAddress,
    hostname: null,
  }));
  const macs = new Map(withoutSharedMacs(hosts).map((host) => [host.ipv4, host.macAddress]));
  return (asset) => {
    const macAddress = macs.get(asset.ipv4);
    return (
      Boolean(macAddress) &&
      asset.macs.length > 0 &&
      !asset.macs.some(({ address }) => address === macAddress)
    );
  };
}
