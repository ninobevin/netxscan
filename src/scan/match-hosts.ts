import { isPrivateMac } from '../assets/mac-address';
import type { Asset } from '../shared/asset-types';
import type { ScanHost } from '../shared/scan-types';
import { isSameName } from './compare-scans';

function hasMac(asset: Asset, macAddress: string | null): boolean {
  return asset.macs.some(({ address }) => address === macAddress);
}

/** The device that used an IP address last. */
function lastUserOf(ipv4: string, assets: Asset[]): Asset | undefined {
  return assets
    .filter((asset) => asset.ipv4 === ipv4)
    .sort((a, b) => (b.lastSeenAt ?? '').localeCompare(a.lastSeenAt ?? ''))[0];
}

/**
 * Leaves out MAC addresses that answered for several IP addresses. Some Wi-Fi extenders show
 * their own address for every device behind them, so it does not identify any of those.
 */
export function withoutSharedMacs(hosts: ScanHost[]): ScanHost[] {
  const isShared = (macAddress: string | null) =>
    hosts.filter((host) => host.macAddress === macAddress).length > 1;
  return hosts.map((host) => (isShared(host.macAddress) ? { ...host, macAddress: null } : host));
}

/** An IP address can move to another device, so it only counts when nothing contradicts it. */
function canMatchByAddress({ hostname, macAddress }: ScanHost, asset: Asset): boolean {
  const otherName = hostname && asset.hostname && !isSameName(hostname, asset.hostname);
  const unknownMac = macAddress && (asset.macs.length > 0 || isPrivateMac(macAddress));
  return !otherName && !unknownMac;
}

/**
 * Finds the inventory device of each host, by a saved MAC address. The IP address is only used
 * when there is no MAC address to compare, such as on another subnet.
 * Returns device ids by IP address, without the hosts that match nothing.
 */
export function matchHosts(hosts: ScanHost[], assets: Asset[]): Map<string, number> {
  const matches = new Map<string, number>();
  for (const { ipv4, hostname, macAddress } of hosts) {
    const owners = macAddress ? assets.filter((asset) => hasMac(asset, macAddress)) : [];
    // PCs that share a docking station also share its MAC address.
    const asset =
      owners.find((owner) => hostname && isSameName(owner.hostname ?? '', hostname)) ?? owners[0];
    if (asset) {
      matches.set(ipv4, asset.id);
    }
  }
  const matched = new Set(matches.values());
  for (const host of hosts) {
    const asset = matches.has(host.ipv4) ? undefined : lastUserOf(host.ipv4, assets);
    if (asset && !matched.has(asset.id) && canMatchByAddress(host, asset)) {
      matches.set(host.ipv4, asset.id);
    }
  }
  return matches;
}

/**
 * The device that an unmatched host may be, for a person to confirm: one with the same hostname,
 * or the last one at its IP address unless their factory MAC addresses show they are different.
 */
export function suggestAsset(
  { ipv4, hostname, macAddress }: ScanHost,
  assets: Asset[],
  answeredIds: Set<number>,
): number | null {
  const sameName =
    hostname && assets.find((asset) => asset.hostname && isSameName(asset.hostname, hostname));
  if (sameName) {
    return sameName.id;
  }
  const atAddress = lastUserOf(ipv4, assets);
  if (!atAddress || answeredIds.has(atAddress.id)) {
    return null;
  }
  const hasFactoryMac = atAddress.macs.some(({ address }) => !isPrivateMac(address));
  return macAddress && hasFactoryMac ? null : atAddress.id;
}
