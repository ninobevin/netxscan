// Regenerates resources/oui.json (MAC prefix → vendor) from the public IEEE registries.
// Run with `npm run update-oui` (needs internet). The app ships this file offline; if it is
// missing, the app falls back to the vendor list of a locally installed nmap.
import fs from 'node:fs';
import path from 'node:path';

const SOURCES = [
  'https://standards-oui.ieee.org/oui/oui.csv', // MA-L, 24-bit
  'https://standards-oui.ieee.org/oui28/mam.csv', // MA-M, 28-bit
  'https://standards-oui.ieee.org/oui36/oui36.csv', // MA-S, 36-bit
];

/** Minimal CSV row parser that handles quoted fields with commas and doubled quotes. */
function parseRow(line) {
  const fields = [];
  let current = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (quoted) {
      if (char === '"' && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        current += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      fields.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  fields.push(current);
  return fields;
}

const table = {};
for (const url of SOURCES) {
  const response = await fetch(url, { headers: { 'User-Agent': 'netxscan-oui-updater' } });
  if (!response.ok) {
    throw new Error(`${url}: HTTP ${response.status}`);
  }
  const lines = (await response.text()).split(/\r?\n/).slice(1);
  let count = 0;
  for (const line of lines) {
    if (!line.trim()) {
      continue;
    }
    const [, assignment, organization] = parseRow(line);
    const prefix = (assignment ?? '').trim().toUpperCase();
    const vendor = (organization ?? '').trim();
    if (/^[0-9A-F]{6,9}$/.test(prefix) && vendor) {
      table[prefix] = vendor;
      count += 1;
    }
  }
  console.log(`${url}: ${count} entries`);
}

const out = path.join(process.cwd(), 'resources', 'oui.json');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(table));
console.log(`Wrote ${Object.keys(table).length} prefixes to ${out}`);
