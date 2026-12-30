import { isIpv4Literal, type WinrmDetails } from '../scan/winrm';
import type { Asset } from '../shared/asset-types';

/** The saved hostname, unless it is only the IP address. */
export function computerName(asset: Asset): string | null {
  const name = asset.hostname?.trim() ?? '';
  return name && !isIpv4Literal(name) ? name : null;
}

/** Whether the details came from another computer that now uses the device's name or address. */
export function isReplaced(asset: Asset, details: WinrmDetails): boolean {
  if (asset.hardwareId && details.hardwareId) {
    return asset.hardwareId !== details.hardwareId;
  }
  const foundByAddress = !computerName(asset) && asset.macs.length > 0;
  return (
    foundByAddress && !asset.macs.some(({ address }) => details.macAddresses.includes(address))
  );
}
