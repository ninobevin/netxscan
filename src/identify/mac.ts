// Pure MAC helpers. No imports so they can be unit-tested directly.

/** Normalise to AA:BB:CC:DD:EE:FF. Returns null for invalid, broadcast or all-zero addresses. */
export function normalizeMac(input: string | null | undefined): string | null {
  if (!input) {
    return null;
  }
  const hex = input.replace(/[^0-9a-fA-F]/g, '').toUpperCase();
  if (hex.length !== 12) {
    return null;
  }
  if (/^0+$/.test(hex) || /^F+$/.test(hex)) {
    return null;
  }
  // Multicast (group bit set in the first octet) is never a device identity.
  if ((parseInt(hex.slice(0, 2), 16) & 1) === 1) {
    return null;
  }
  return hex.match(/.{2}/g)!.join(':');
}

/** Locally administered bit set: randomised/private MACs (phones, some laptops) and many VMs. */
export function isRandomizedMac(mac: string): boolean {
  const first = parseInt(mac.replace(/[^0-9a-fA-F]/g, '').slice(0, 2), 16);
  return Number.isFinite(first) && (first & 2) === 2;
}

/** Hex prefix without separators, e.g. "A4BADB" for 24 bits. */
export function macPrefix(mac: string, bits: 24 | 28 | 36): string {
  return mac.replace(/[^0-9a-fA-F]/g, '').toUpperCase().slice(0, bits / 4);
}
