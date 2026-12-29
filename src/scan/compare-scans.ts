import type { ScanChange, ScanHost } from '../shared/scan-types';

/** Whether two MAC addresses are known and belong to different devices. */
export function isDifferentMac(a: string | null, b: string | null): boolean {
  return a !== null && b !== null && a.toUpperCase() !== b.toUpperCase();
}

/** Whether two names are the same computer. A scan can return `PC-1` or `pc-1.clinic.local`. */
export function isSameName(a: string, b: string): boolean {
  const shortName = (name: string) => name.trim().toLowerCase().split('.')[0];
  return shortName(a) === shortName(b);
}

/** What changed at one IP address. Pass undefined for a scan in which it did not answer. */
export function changeSince(
  earlier: ScanHost | undefined,
  later: ScanHost | undefined,
): ScanChange | null {
  if (!earlier || !later) {
    return later ? 'appeared' : earlier ? 'gone' : null;
  }
  if (isDifferentMac(earlier.macAddress, later.macAddress)) {
    return 'replaced';
  }
  const renamed =
    earlier.hostname && later.hostname && !isSameName(earlier.hostname, later.hostname);
  return renamed ? 'renamed' : null;
}
