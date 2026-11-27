// Pure IPv4 helpers shared by main and renderer. No imports so they can be unit-tested directly.

export function ipv4ToInt(ip: string): number | null {
  const parts = ip.trim().split('.');
  if (parts.length !== 4) {
    return null;
  }
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) {
      return null;
    }
    const octet = Number(part);
    if (octet > 255) {
      return null;
    }
    value = value * 256 + octet;
  }
  return value;
}

export function intToIpv4(value: number): string {
  return [
    Math.floor(value / 16777216) % 256,
    Math.floor(value / 65536) % 256,
    Math.floor(value / 256) % 256,
    value % 256,
  ].join('.');
}

export function isIpv4(value: string): boolean {
  return ipv4ToInt(value) !== null;
}

/** Numeric IPv4 ordering; null/invalid values sort last. */
export function compareIpv4(a: string | null | undefined, b: string | null | undefined): number {
  const left = a ? ipv4ToInt(a) : null;
  const right = b ? ipv4ToInt(b) : null;
  if (left === null && right === null) {
    return 0;
  }
  if (left === null) {
    return 1;
  }
  if (right === null) {
    return -1;
  }
  return left - right;
}

export type Cidr = { network: number; prefix: number; size: number; text: string };

export function parseCidr(input: string): Cidr | null {
  const match = input.trim().match(/^(\d{1,3}(?:\.\d{1,3}){3})\/(\d{1,2})$/);
  if (!match) {
    return null;
  }
  const base = ipv4ToInt(match[1]);
  const prefix = Number(match[2]);
  if (base === null || prefix < 8 || prefix > 32) {
    return null;
  }
  const size = 2 ** (32 - prefix);
  const network = base - (base % size);
  return { network, prefix, size, text: `${intToIpv4(network)}/${prefix}` };
}

export function cidrContains(cidr: Cidr, ip: string): boolean {
  const value = ipv4ToInt(ip);
  return value !== null && value >= cidr.network && value < cidr.network + cidr.size;
}

export function cidrsOverlap(a: Cidr, b: Cidr): boolean {
  return a.network < b.network + b.size && b.network < a.network + a.size;
}

/** "10.1.2.0/24" for an IPv4, used for grouping. */
export function subnet24(ip: string | null | undefined): string {
  const value = ip ? ipv4ToInt(ip) : null;
  if (value === null) {
    return 'No IP';
  }
  return `${intToIpv4(value - (value % 256))}/24`;
}
