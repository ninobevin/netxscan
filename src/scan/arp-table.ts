import { execFile } from 'node:child_process';
import { networkInterfaces } from 'node:os';

const ENTRY = /(\d{1,3}(?:\.\d{1,3}){3})\s+([0-9a-f]{2}(?:-[0-9a-f]{2}){5})\b/gi;

/** Reads the IP and MAC address pairs from the output of `arp -a` on Windows. */
export function parseArpTable(output: string): Map<string, string> {
  return new Map(
    [...output.matchAll(ENTRY)].map(([, ipv4, mac]) => [
      ipv4,
      mac.toUpperCase().replaceAll('-', ':'),
    ]),
  );
}

/** This computer's own addresses, which are never in its ARP table. */
function ownMacAddresses(): [string, string][] {
  return Object.values(networkInterfaces())
    .flatMap((adapters) => adapters ?? [])
    .filter((adapter) => adapter.family === 'IPv4' && !adapter.internal)
    .map(({ address, mac }) => [address, mac.toUpperCase()]);
}

/**
 * MAC addresses of this computer and of the devices this computer contacted recently, such as during a scan.
 * It only has devices on the same network, and only this computer if the command fails.
 */
export function readArpTable(): Promise<Map<string, string>> {
  return new Promise((resolve) => {
    execFile('arp', ['-a'], { windowsHide: true, timeout: 10_000 }, (error, stdout) => {
      resolve(new Map([...(error ? [] : parseArpTable(stdout)), ...ownMacAddresses()]));
    });
  });
}
