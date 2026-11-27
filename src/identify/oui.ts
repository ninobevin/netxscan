import fs from 'node:fs';
import path from 'node:path';
import { buildOuiTable, lookupVendor, parseNmapPrefixes, type OuiTable } from './oui-data';

let table: OuiTable | null = null;

function candidates(): string[] {
  const list: string[] = [];
  // process.resourcesPath only exists inside Electron; this module stays usable from plain Node.
  if (process.resourcesPath) {
    list.push(path.join(process.resourcesPath, 'oui.json'));
  }
  list.push(path.join(process.cwd(), 'resources', 'oui.json'));
  list.push(path.join(__dirname, '..', '..', 'resources', 'oui.json'));
  return list;
}

const NMAP_PREFIX_FILES = [
  'C:\\Program Files (x86)\\Nmap\\nmap-mac-prefixes',
  'C:\\Program Files\\Nmap\\nmap-mac-prefixes',
];

function load(): OuiTable {
  for (const file of candidates()) {
    try {
      if (fs.existsSync(file)) {
        const data = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, string>;
        return buildOuiTable(Object.entries(data));
      }
    } catch {
      /* try next */
    }
  }
  // Fallback: the vendor list of a locally installed nmap (not redistributed).
  for (const file of NMAP_PREFIX_FILES) {
    try {
      if (fs.existsSync(file)) {
        return buildOuiTable(parseNmapPrefixes(fs.readFileSync(file, 'utf8')));
      }
    } catch {
      /* try next */
    }
  }
  return new Map();
}

export function vendorForMac(mac: string | null): string | null {
  if (!mac) {
    return null;
  }
  if (!table) {
    table = load();
  }
  return lookupVendor(table, mac);
}
