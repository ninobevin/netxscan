import { createSocket } from 'node:dgram';
import { networkInterfaces, type NetworkInterfaceInfo } from 'node:os';
import { intToIpv4, ipv4ToInt, MIN_SCAN_PREFIX } from './expand-targets';

/** Reserved for documentation (RFC 5737), so it always follows the default route. */
const ROUTE_PROBE_ADDRESS = '192.0.2.1';

/**
 * The address this computer uses to reach other networks, or null when it has no route.
 * Connecting a UDP socket only looks up the route. It sends nothing.
 */
function routedAddress(): Promise<string | null> {
  return new Promise((resolve) => {
    const socket = createSocket('udp4');
    const finish = (address: string | null) => {
      socket.close();
      resolve(address);
    };
    socket.once('error', () => finish(null));
    socket.once('connect', () => finish(socket.address().address));
    socket.connect(9, ROUTE_PROBE_ADDRESS);
  });
}

/** The network range of an address, narrowed when it is too large for one scan. */
function toSubnet(address: string, prefix: number): string {
  const scanPrefix = Math.max(prefix, MIN_SCAN_PREFIX);
  const hostBits = 2 ** (32 - scanPrefix) - 1;
  return `${intToIpv4((ipv4ToInt(address) ?? 0) & ~hostBits)}/${scanPrefix}`;
}

/**
 * Picks the subnet of the adapter that carries the traffic. Without a match, it uses the
 * only adapter left, or returns null rather than guess between several.
 */
export function pickSubnet(
  adapters: NetworkInterfaceInfo[],
  routed: string | null,
): string | null {
  const candidates = adapters
    .filter((adapter) => adapter.family === 'IPv4' && !adapter.internal && adapter.cidr)
    .map(({ address, cidr }) => ({ address, prefix: Number(cidr?.split('/')[1]) }))
    // A /31 or /32 is a point-to-point link, such as a VPN, with no network to scan.
    .filter(({ prefix }) => prefix <= 30);

  const match =
    candidates.find(({ address }) => address === routed) ??
    (candidates.length === 1 ? candidates[0] : undefined);
  return match ? toSubnet(match.address, match.prefix) : null;
}

/** The subnet this computer is on now, such as `192.168.1.0/24`. */
export async function getHostSubnet(): Promise<string | null> {
  const adapters = Object.values(networkInterfaces()).flatMap((list) => list ?? []);
  return pickSubnet(adapters, await routedAddress());
}
