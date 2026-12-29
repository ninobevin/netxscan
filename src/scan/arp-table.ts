import { execFile } from 'node:child_process';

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

/**
 * MAC addresses of the devices this computer contacted recently, such as during a scan.
 * It only has devices on the same network, and is empty if the command fails.
 */
export function readArpTable(): Promise<Map<string, string>> {
  return new Promise((resolve) => {
    execFile('arp', ['-a'], { windowsHide: true, timeout: 10_000 }, (error, stdout) => {
      resolve(error ? new Map() : parseArpTable(stdout));
    });
  });
}
