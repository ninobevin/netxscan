import { nmapExecutable } from './nmap-path';
import { runProcess } from './run-process';

export type DiscoveredHost = {
  ipv4: string;
  hostname: string | null;
};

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

export function parseNmapReportLine(line: string): DiscoveredHost | null {
  const grepable = line.match(
    /^Host:\s+(\d{1,3}(?:\.\d{1,3}){3})\s+\(([^)]*)\)\s+Status:\s+Up\b/i,
  );
  if (grepable) {
    const ipv4 = grepable[1];
    const label = grepable[2].trim();
    return {
      ipv4,
      hostname: !label || label === ipv4 ? null : label,
    };
  }

  const named = line.match(
    /Nmap scan report for (.+?) \((\d{1,3}(?:\.\d{1,3}){3})\)/i,
  );
  if (named) {
    const label = named[1].trim();
    const ipv4 = named[2];
    return {
      ipv4,
      hostname: label === ipv4 ? null : label,
    };
  }

  const ipOnly = line.match(
    /Nmap scan report for (\d{1,3}(?:\.\d{1,3}){3})\b/i,
  );
  if (ipOnly) {
    return { ipv4: ipOnly[1], hostname: null };
  }

  return null;
}

/** Runs until nmap finishes or the user cancels. */
export async function discoverHostsWithNmap(
  targetSpec: string,
  signal: AbortSignal,
  onHost: (host: DiscoveredHost) => void,
): Promise<void> {
  const args = ['-sn', '-PE', '-PS80,443,445,3389', '--max-retries', '1', '-oG', '-', targetSpec];
  let buffer = '';
  const seen = new Set<string>();

  const readLines = (chunk: string) => {
    buffer += chunk;
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      const host = parseNmapReportLine(line);
      if (host && !seen.has(host.ipv4) && !signal.aborted) {
        seen.add(host.ipv4);
        onHost(host);
      }
    }
  };

  try {
    await runProcess(nmapExecutable(), args, { signal, onOutput: readLines });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new Error('nmap was not found on PATH.');
    }
    throw error;
  }
  readLines('\n');
}
