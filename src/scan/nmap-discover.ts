import { spawn } from 'node:child_process';
import { nmapExecutable } from './nmap-path';

export type DiscoveredHost = {
  ipv4: string;
  hostname: string | null;
  mac: string | null;
};

const NMAP_TIMEOUT_MS = 10 * 60 * 1000;

export function nmapTargetSpec(input: string): string {
  const raw = input.trim();
  const rangeMatch = raw.match(
    /^(\d{1,3}(?:\.\d{1,3}){3})\s*[-–]\s*(\d{1,3}(?:\.\d{1,3}){3})$/,
  );
  if (rangeMatch) {
    return `${rangeMatch[1]}-${rangeMatch[2]}`;
  }
  return raw;
}

/**
 * Stateful parser for nmap's normal (-oN) host-discovery output. A host is emitted when the
 * next "Nmap scan report" line arrives or at end(), so a following "MAC Address:" line is included.
 * Exported for unit tests.
 */
export function createNmapParser(onHost: (host: DiscoveredHost) => void): {
  line: (text: string) => void;
  end: () => void;
} {
  let current: DiscoveredHost | null = null;
  const seen = new Set<string>();
  const emit = () => {
    if (current && !seen.has(current.ipv4)) {
      seen.add(current.ipv4);
      onHost(current);
    }
    current = null;
  };
  return {
    line(text: string) {
      const named = text.match(/Nmap scan report for (.+?) \((\d{1,3}(?:\.\d{1,3}){3})\)/i);
      const ipOnly = named ? null : text.match(/Nmap scan report for (\d{1,3}(?:\.\d{1,3}){3})\b/i);
      if (named || ipOnly) {
        emit();
        if (named) {
          const label = named[1].trim();
          current = { ipv4: named[2], hostname: label === named[2] ? null : label, mac: null };
        } else if (ipOnly) {
          current = { ipv4: ipOnly[1], hostname: null, mac: null };
        }
        return;
      }
      const mac = text.match(/MAC Address:\s*([0-9A-Fa-f]{2}(?::[0-9A-Fa-f]{2}){5})/i);
      if (mac && current) {
        current.mac = mac[1].toUpperCase();
      }
    },
    end: emit,
  };
}

/**
 * nmap host discovery (no port scan). Resolves when nmap exits or `signal` aborts.
 * `probePorts` adds TCP SYN/ACK probes so hosts that drop ICMP are still found.
 */
export function discoverHostsWithNmap(
  targets: string[],
  onHost: (host: DiscoveredHost) => void,
  options: { signal?: AbortSignal; resolveNames?: boolean } = {},
): Promise<{ live: number }> {
  return new Promise((resolve, reject) => {
    const args = ['-sn', '-PE', '-PS80,443,445,3389,554', '--max-retries', '1'];
    if (options.resolveNames === false) {
      args.push('-n');
    }
    args.push(...targets);
    const child = spawn(nmapExecutable(), args, { windowsHide: true, signal: options.signal });
    let live = 0;
    let buffer = '';
    const parser = createNmapParser((host) => {
      live += 1;
      onHost(host);
    });

    const timer = setTimeout(() => {
      child.kill();
    }, NMAP_TIMEOUT_MS);

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      buffer += chunk;
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        parser.line(line);
      }
    });

    child.on('error', (error: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      if (error.name === 'AbortError') {
        return;
      }
      if (error.code === 'ENOENT') {
        reject(new Error('nmap was not found. Install Nmap or use Quick scan.'));
        return;
      }
      reject(error);
    });

    child.on('close', () => {
      clearTimeout(timer);
      if (buffer) {
        parser.line(buffer);
      }
      parser.end();
      resolve({ live });
    });
  });
}
