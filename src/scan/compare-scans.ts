import type { ScanChange, ScanDevice } from '../shared/scan-types';

/** The computer's own name, so `PC-1` and `pc-1.clinic.local` give the same. */
export function shortName(name: string): string {
  return name.trim().toLowerCase().split('.')[0];
}

/** Whether two names are the same computer. */
export function isSameName(a: string, b: string): boolean {
  return shortName(a) === shortName(b);
}

/** Compares the best thing both scans know: the inventory device, the MAC, then the IP address. */
function isSameDevice(a: ScanDevice, b: ScanDevice): boolean {
  if (a.assetId !== null && b.assetId !== null) {
    return a.assetId === b.assetId;
  }
  if (a.macAddress && b.macAddress) {
    return a.macAddress === b.macAddress;
  }
  return a.ipv4 === b.ipv4;
}

/** Finds a device in another scan. One on LAN and Wi-Fi is there twice, so its IP goes first. */
function findIn(devices: ScanDevice[], device: ScanDevice): ScanDevice | undefined {
  const same = devices.filter((item) => isSameDevice(item, device));
  return same.find((item) => item.ipv4 === device.ipv4) ?? same[0];
}

/** What changed for a device. Pass undefined for a scan in which it did not answer. */
function changeSince(
  earlier: ScanDevice | undefined,
  later: ScanDevice | undefined,
): ScanChange | null {
  if (!earlier || !later) {
    return later ? 'appeared' : earlier ? 'gone' : null;
  }
  if (earlier.ipv4 !== later.ipv4) {
    return 'moved';
  }
  const renamed =
    earlier.hostname && later.hostname && !isSameName(earlier.hostname, later.hostname);
  return renamed ? 'renamed' : null;
}

/** Adds what changed to each device, and the devices that only answered the earlier scan. */
export function compareDevices(devices: ScanDevice[], earlier: ScanDevice[]): ScanDevice[] {
  const before = earlier.filter((device) => device.status !== 'no_answer');
  const missing = before
    .filter((device) => !findIn(devices, device))
    .map((device): ScanDevice => ({ ...device, status: 'no_answer', suggestedAssetId: null }));
  return [...devices, ...missing].map((device) => ({
    ...device,
    change: changeSince(
      findIn(before, device),
      device.status === 'no_answer' ? undefined : device,
    ),
  }));
}
