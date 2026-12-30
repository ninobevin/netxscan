import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AppDatabase } from '../db/client';
import { runMigrations } from '../db/migrate';
import { openTestDatabase } from '../db/test-database';
import { parseArpTable } from '../scan/arp-table';
import type { Asset } from '../shared/asset-types';
import { deviceTypeFromMac } from './device-type-from-mac';
import { addScanHosts, listAssets, listCategories, updateAsset, updateWinrm } from './repository';

const DAHUA_CAMERA = '3C:EF:8C:00:00:01';
const SEEN_AT = '2026-12-29T08:00:00.000Z';
const CANON_PRINTER = '00:00:85:00:00:01';

let db: AppDatabase;
let cleanUp: () => void;

function addHost(ipv4: string, macAddress?: string): Asset {
  addScanHosts([{ ipv4, hostname: null, macAddress: macAddress ?? null }], SEEN_AT);
  return findAsset(ipv4);
}

function findAsset(ipv4: string): Asset {
  const asset = listAssets().find((item) => item.ipv4 === ipv4);
  if (!asset) {
    throw new Error(`${ipv4} is not in the inventory`);
  }
  return asset;
}

beforeEach(async () => {
  ({ db, cleanUp } = await openTestDatabase());
});

afterEach(() => cleanUp());

describe('the device type for a MAC address', () => {
  it.each([
    [DAHUA_CAMERA, 'CCTV Camera'],
    [CANON_PRINTER, 'Printer'],
    ['00:17:FC:00:00:01', 'Biometric device'],
    ['00:09:0F:00:00:01', 'Firewall'],
    ['00:11:32:00:00:01', 'NAS'],
    ['00:00:0C:00:00:01', 'Managed Switch'],
    ['00:14:22:00:00:01', 'Workstation (PC)'],
    ['00-03-93-00-00-01', 'Mobile device'],
    ['DA:A1:19:00:00:01', 'Mobile device'],
  ])('%s is %s', (macAddress, deviceType) => {
    expect(deviceTypeFromMac(macAddress)).toBe(deviceType);
  });

  it.each(['52:54:00:00:00:01', '00:0C:29:00:00:01', 'not a MAC'])(
    'is not guessed for %s',
    (macAddress) => expect(deviceTypeFromMac(macAddress)).toBeNull(),
  );

  it('is always one of the built-in types', () => {
    const names = listCategories().map((category) => category.name);
    expect(names).toEqual(expect.arrayContaining([deviceTypeFromMac(DAHUA_CAMERA)]));
  });
});

describe('a blank device type', () => {
  it('is filled in when a scanned device is added', () => {
    expect(addHost('10.0.0.1', DAHUA_CAMERA)).toMatchObject({
      macAddress: DAHUA_CAMERA,
      categoryName: 'CCTV Camera',
      categoryFromMac: true,
    });
  });

  it('is filled in when Check accessibility finds the MAC address', () => {
    const { id, categoryName } = addHost('10.0.0.1');
    expect(categoryName).toBeNull();
    updateWinrm(id, false, { macAddresses: [CANON_PRINTER] });
    expect(findAsset('10.0.0.1').categoryName).toBe('Printer');
  });

  it('stays as an administrator set it, including blank', () => {
    const { id } = addHost('10.0.0.1', DAHUA_CAMERA);
    const nvr = listCategories().find((category) => category.name === 'NVR');
    updateAsset(id, { categoryId: nvr?.id });
    updateWinrm(id, false, { macAddresses: [DAHUA_CAMERA] });
    expect(findAsset('10.0.0.1')).toMatchObject({ categoryName: 'NVR', categoryFromMac: false });

    updateAsset(id, { categoryId: null });
    updateWinrm(id, false, { macAddresses: [DAHUA_CAMERA] });
    expect(findAsset('10.0.0.1').categoryName).toBeNull();
  });

  it('is filled in once for devices saved by an earlier version', () => {
    const { id } = addHost('10.0.0.1', DAHUA_CAMERA);
    updateAsset(id, { categoryId: null });
    runMigrations(db);
    expect(findAsset('10.0.0.1').categoryName).toBeNull();

    db.exec('ALTER TABLE assets DROP COLUMN category_from_mac;');
    runMigrations(db);
    expect(findAsset('10.0.0.1').categoryName).toBe('CCTV Camera');
  });
});

it('reads MAC addresses from the Windows ARP table', () => {
  const output = [
    'Interface: 192.168.1.5 --- 0x7',
    '  Internet Address      Physical Address      Type',
    '  192.168.1.1           3c-ef-8c-00-00-01     dynamic',
    '  192.168.1.255         ff-ff-ff-ff-ff-ff     static',
  ].join('\r\n');
  expect(parseArpTable(output).get('192.168.1.1')).toBe(DAHUA_CAMERA);
});
