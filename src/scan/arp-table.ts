import { spawn } from 'node:child_process';
import { normalizeMac } from '../identify/mac';

/** Parse Windows `arp -a` output into ipv4 → MAC. Exported for unit tests. */
export function parseArpTable(output: string): Map<string, string> {
  const table = new Map<string, string>();
  for (const line of output.split(/\r?\n/)) {
    const match = line.match(/^\s*(\d{1,3}(?:\.\d{1,3}){3})\s+([0-9a-fA-F]{2}(?:[-:][0-9a-fA-F]{2}){5})\s/);
    if (!match) {
      continue;
    }
    const mac = normalizeMac(match[2]);
    if (mac && !table.has(match[1])) {
      table.set(match[1], mac);
    }
  }
  return table;
}

/**
 * The PC's neighbour (ARP) cache. Only holds devices on the PC's own VLAN(s); hosts behind a
 * router show nothing here, which is why remote-subnet assets stay "MAC pending".
 */
export function readArpTable(): Promise<Map<string, string>> {
  return new Promise((resolve) => {
    const child = spawn('arp', ['-a'], { windowsHide: true });
    let stdout = '';
    const timer = setTimeout(() => child.kill(), 10000);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.on('error', () => {
      clearTimeout(timer);
      resolve(new Map());
    });
    child.on('close', () => {
      clearTimeout(timer);
      resolve(parseArpTable(stdout));
    });
  });
}
