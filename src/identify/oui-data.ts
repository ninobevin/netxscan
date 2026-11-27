// Pure OUI (MAC vendor) table: parse + longest-prefix lookup. No imports for direct unit testing.
// Keys are upper-case hex prefixes without separators: 6 chars (MA-L, 24 bit),
// 7 chars (MA-M, 28 bit) or 9 chars (MA-S, 36 bit).

export type OuiTable = Map<number, Map<string, string>>;

export function buildOuiTable(entries: Iterable<[string, string]>): OuiTable {
  const table: OuiTable = new Map();
  for (const [rawPrefix, rawVendor] of entries) {
    const prefix = rawPrefix.replace(/[^0-9a-fA-F]/g, '').toUpperCase();
    const vendor = rawVendor.trim();
    if (prefix.length < 6 || prefix.length > 9 || !vendor) {
      continue;
    }
    let bucket = table.get(prefix.length);
    if (!bucket) {
      bucket = new Map();
      table.set(prefix.length, bucket);
    }
    bucket.set(prefix, vendor);
  }
  return table;
}

/** Parse nmap's `nmap-mac-prefixes` file ("A4BADB Dell" per line, # comments). */
export function parseNmapPrefixes(text: string): Array<[string, string]> {
  const entries: Array<[string, string]> = [];
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^([0-9A-Fa-f]{6,9})\s+(.+)$/);
    if (match) {
      entries.push([match[1], match[2]]);
    }
  }
  return entries;
}

export function lookupVendor(table: OuiTable, mac: string): string | null {
  const hex = mac.replace(/[^0-9a-fA-F]/g, '').toUpperCase();
  const lengths = [...table.keys()].sort((a, b) => b - a);
  for (const length of lengths) {
    const hit = table.get(length)?.get(hex.slice(0, length));
    if (hit) {
      return hit;
    }
  }
  return null;
}
