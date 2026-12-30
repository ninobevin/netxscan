import type { FoundHost } from '../../shared/scan-types';
import { mapPool } from '../pool';
import { askDnsServer, askMdns } from './dns-name';
import { askNetbios } from './netbios-name';
import { askRemoteDesktop } from './remote-desktop-name';
import { findRouters } from './routers';
import { askSnmp } from './snmp-name';

const LOOKUPS_AT_ONCE = 32;

/** Devices choose their own names, so quotes and other special characters are refused. */
const USABLE_NAME = /^[\p{L}\p{N}][\p{L}\p{N} ._()-]{0,62}$/u;

/** Null when a name can't tell devices apart, such as `localhost` or an IP address. */
export function cleanHostname(raw: string | null): string | null {
  const name = (raw ?? '')
    .replace(/\0/g, '')
    .trim()
    .replace(/\.$/, '')
    // mDNS adds this to every name. `PC-1.clinic.local` is a full domain name, so it stays.
    .replace(/^([^.]+)\.local$/i, '$1');
  const isAddress = /^\d{1,3}(\.\d{1,3}){3}$/.test(name);
  return USABLE_NAME.test(name) && !isAddress && !/^localhost\b/i.test(name) ? name : null;
}

/**
 * Asks in every way at once, then uses the first in this order that has a name. Remote Desktop
 * goes before NetBIOS because NetBIOS cuts names after 15 characters.
 */
async function findHostname(
  ipv4: string,
  routers: string[],
  signal: AbortSignal,
): Promise<string | null> {
  const names = await Promise.all([
    askRemoteDesktop(ipv4, signal),
    askNetbios(ipv4, signal),
    askMdns(ipv4, signal),
    ...routers.map((router) => askDnsServer(router, ipv4, signal)),
    askSnmp(ipv4, signal),
  ]);
  return names.map(cleanHostname).find((name) => name !== null) ?? null;
}

/** Looks for the names that ping or nmap, which use the DNS of Windows, did not find. */
export async function nameHosts(
  hosts: FoundHost[],
  signal: AbortSignal,
  onNamed: (host: FoundHost) => void,
): Promise<void> {
  const unnamed = hosts.filter((host) => !host.hostname);
  if (unnamed.length === 0) {
    return;
  }
  const routers = await findRouters(signal);
  await mapPool(unnamed, LOOKUPS_AT_ONCE, async ({ ipv4 }) => {
    signal.throwIfAborted();
    const hostname = await findHostname(ipv4, routers, signal);
    if (hostname) {
      onNamed({ ipv4, hostname });
    }
  });
}
