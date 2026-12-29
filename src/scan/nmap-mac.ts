import { nmapExecutable } from './nmap-path';
import { tryProcess } from './run-process';

export async function lookupMacWithNmap(
  ipv4: string,
  signal: AbortSignal,
): Promise<string | null> {
  const output = await tryProcess(nmapExecutable(), ['-sn', '-n', ipv4], {
    signal,
    timeoutMs: 15000,
  });
  const match = output.match(/MAC Address:\s*([0-9A-Fa-f]{2}(?::[0-9A-Fa-f]{2}){5})/i);
  return match ? match[1].toUpperCase() : null;
}
