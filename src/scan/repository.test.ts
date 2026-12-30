import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { deleteAsset, listAssets, removeIdentifier, updateWinrm } from '../assets/repository';
import { openTestDatabase } from '../db/test-database';
import type { ScanDetail, ScanHost, ScanMode } from '../shared/scan-types';
import { expandScanTarget } from './expand-targets';
import { addScannedDevices, getScan, linkScannedDevice, listScans, saveScan } from './repository';

const PC: ScanHost = { ipv4: '10.0.0.2', hostname: 'PC-1', macAddress: '00:14:22:00:00:01' };
const CAMERA: ScanHost = { ipv4: '10.0.0.10', hostname: null, macAddress: '3C:EF:8C:00:00:01' };
const PHONE_MAC = 'DA:A1:19:00:00:01';
const WIFI_MAC = '00:14:22:00:00:02';
const PRINTER: ScanHost = { ipv4: '10.0.0.3', hostname: 'printer', macAddress: null };

let cleanUp: () => void;
let day = 0;

type ScanOptions = { target?: string; mode?: ScanMode; cancelled?: boolean };

/** Saves a scan, each one a day after the last. */
function scan(hosts: ScanHost[], options: ScanOptions = {}): number {
  const { target = '10.0.0.0/28', mode = 'ping', cancelled = false } = options;
  const addresses = expandScanTarget(target);
  if ('error' in addresses) {
    throw new Error(addresses.error);
  }
  day += 1;
  const startedAt = new Date(Date.UTC(2026, 0, day)).toISOString();
  return saveScan({ target, addresses, mode, startedBy: 'admin', startedAt, cancelled, hosts });
}

function rows({ devices }: ScanDetail) {
  return devices.map(({ ipv4, status, change }) => [ipv4, status, change]);
}

function saved(ipv4: string) {
  return listAssets().find((asset) => asset.ipv4 === ipv4);
}

function idOf(ipv4: string): number {
  return saved(ipv4)?.id ?? 0;
}

beforeEach(async () => {
  ({ cleanUp } = await openTestDatabase());
  day = 0;
});

afterEach(() => cleanUp());

describe('a saved scan', () => {
  it('lists who answered, in address order, and is kept in the history', () => {
    const id = scan([CAMERA, PC]);
    expect(rows(getScan(id))).toEqual([
      [PC.ipv4, 'new', null],
      [CAMERA.ipv4, 'new', null],
    ]);
    scan([]);
    expect(listScans()).toMatchObject([
      { found: 0, noAnswer: 0 },
      { id, target: '10.0.0.0/28', startedBy: 'admin', found: 2, notInInventory: 2 },
    ]);
  });

  it('adds only the chosen devices that answered', () => {
    const id = scan([PC, CAMERA]);
    expect(addScannedDevices(id, [PC.ipv4, '10.0.0.9'])).toBe(1);
    expect(rows(getScan(id))).toEqual([
      [PC.ipv4, 'known', null],
      [CAMERA.ipv4, 'new', null],
    ]);
    expect(saved(PC.ipv4)).toMatchObject({
      hostname: 'PC-1',
      macAddress: PC.macAddress,
      categoryName: 'Workstation (PC)',
      lastSeenAt: getScan(id).startedAt,
    });
    expect(() => addScannedDevices(id, ['10.0.0.9'])).toThrow('Select at least one device.');
  });
});

describe('a rescan', () => {
  beforeEach(() => {
    addScannedDevices(scan([PC, CAMERA]), [PC.ipv4, CAMERA.ipv4]);
  });

  it('flags inventory devices in the range that did not answer', () => {
    const id = scan([PC]);
    expect(getScan(id)).toMatchObject({ found: 1, noAnswer: 1 });
    expect(rows(getScan(id))).toEqual([
      [PC.ipv4, 'known', null],
      [CAMERA.ipv4, 'no_answer', 'gone'],
    ]);
  });

  it('does not flag devices outside the range, or after it was cancelled', () => {
    expect(getScan(scan([PC], { target: '10.0.0.1 - 10.0.0.5' })).noAnswer).toBe(0);
    expect(getScan(scan([PC], { cancelled: true })).noAnswer).toBe(0);
    expect(getScan(scan([PC], { target: 'pc-1' })).noAnswer).toBe(0);
  });

  it('updates the hostname and last seen date of known devices', () => {
    const id = scan([{ ...PC, hostname: 'PC-RECEPTION' }]);
    expect(saved(PC.ipv4)).toMatchObject({
      hostname: 'PC-RECEPTION',
      lastSeenAt: getScan(id).startedAt,
    });
    expect(saved(CAMERA.ipv4)?.lastSeenAt).not.toBe(getScan(id).startedAt);
  });

  it('keeps the saved hostname when the scan has none or a longer form of it', () => {
    scan([{ ...PC, hostname: null }]);
    scan([{ ...PC, hostname: 'pc-1.clinic.local' }]);
    expect(saved(PC.ipv4)?.hostname).toBe('PC-1');
  });

  it('does not rename a device when another one now uses its address', () => {
    const before = saved(PC.ipv4);
    const id = scan([{ ...PC, hostname: 'PHONE', macAddress: PHONE_MAC }]);
    expect(saved(PC.ipv4)).toEqual(before);
    expect(rows(getScan(id)).slice(0, 2)).toEqual([
      [PC.ipv4, 'new', 'appeared'],
      [PC.ipv4, 'no_answer', 'gone'],
    ]);
  });

  it('recognises an earlier scan once Check accessibility reads the MAC address', () => {
    const id = scan([{ ...PC, ipv4: '10.0.0.7', hostname: null, macAddress: WIFI_MAC }]);
    expect(getScan(id).devices.find((device) => device.ipv4 === '10.0.0.7')?.status).toBe('new');
    updateWinrm(idOf(PC.ipv4), true, { macAddresses: [WIFI_MAC] });
    expect(getScan(id).devices.find((device) => device.ipv4 === '10.0.0.7')?.status).toBe('known');
  });
});

describe('a device that changes its IP address', () => {
  let pc: number;
  const onWifi: ScanHost = { ipv4: '10.0.0.7', hostname: 'PC-1', macAddress: WIFI_MAC };

  beforeEach(() => {
    addScannedDevices(scan([PC, CAMERA]), [PC.ipv4, CAMERA.ipv4]);
    pc = idOf(PC.ipv4);
  });

  it('is recognised by its MAC address', () => {
    const id = scan([{ ...PC, ipv4: '10.0.0.7' }, CAMERA]);
    expect(rows(getScan(id))).toEqual([
      ['10.0.0.7', 'known', 'moved'],
      [CAMERA.ipv4, 'known', null],
    ]);
    expect(idOf('10.0.0.7')).toBe(pc);
    expect(listAssets()).toHaveLength(2);
  });

  it('has to be confirmed when only its name matches, and is known after that', () => {
    const id = scan([onWifi, CAMERA]);
    expect(getScan(id).devices[1]).toMatchObject({ status: 'maybe', suggestedAssetId: pc });
    linkScannedDevice(id, onWifi.ipv4, pc);
    expect(idOf(onWifi.ipv4)).toBe(pc);
    expect(rows(getScan(scan([onWifi, CAMERA])))[0]).toEqual([onWifi.ipv4, 'known', null]);
    expect(rows(getScan(scan([PC, CAMERA])))[0]).toEqual([PC.ipv4, 'known', 'moved']);
  });

  it('is one device when it is on LAN and Wi-Fi at the same time', () => {
    updateWinrm(pc, true, { macAddresses: [WIFI_MAC] });
    const id = scan([onWifi, PC, CAMERA]);
    expect(getScan(id)).toMatchObject({ notInInventory: 0, noAnswer: 0 });
    expect(idOf(PC.ipv4)).toBe(pc);
  });

  it('is never recognised by a private MAC address that nobody confirmed', () => {
    const phone = { ipv4: '10.0.0.4', hostname: null, macAddress: null };
    addScannedDevices(scan([phone]), [phone.ipv4]);
    const id = scan([{ ...phone, macAddress: PHONE_MAC }]);
    expect(getScan(id).devices.find((item) => item.ipv4 === phone.ipv4)).toMatchObject({
      status: 'maybe',
      macNote: 'Private MAC',
    });
    expect(saved(phone.ipv4)?.macs).toEqual([]);
  });

  it('is not confused with a different device that took its address', () => {
    const id = scan([{ ipv4: PC.ipv4, hostname: null, macAddress: '00:00:85:00:00:09' }, CAMERA]);
    expect(getScan(id).devices[0]).toMatchObject({ status: 'new', suggestedAssetId: null });
    addScannedDevices(id, [PC.ipv4]);
    expect(listAssets().filter((asset) => asset.ipv4 === PC.ipv4)).toHaveLength(2);
  });

  it('can be unlinked after a mistake', () => {
    const id = scan([onWifi, CAMERA]);
    linkScannedDevice(id, onWifi.ipv4, pc);
    removeIdentifier(pc, WIFI_MAC);
    expect(getScan(id).devices.find((item) => item.ipv4 === onWifi.ipv4)?.assetId).toBeNull();
    expect(listAssets().find((asset) => asset.id === pc)?.macAddress).toBe(PC.macAddress);
  });

  it('is not in the inventory again after it is deleted', () => {
    const id = scan([PC, CAMERA]);
    deleteAsset(pc);
    expect(getScan(id).devices[0].status).toBe('new');
  });
});

describe('on another subnet, where MAC addresses are not visible', () => {
  const far: ScanHost = { ...PC, macAddress: null };

  beforeEach(() => {
    addScannedDevices(scan([far]), [far.ipv4]);
  });

  it('recognises the IP address unless the name is different', () => {
    expect(rows(getScan(scan([far])))).toEqual([[far.ipv4, 'known', null]]);
    const id = scan([{ ...far, hostname: 'PC-9' }]);
    expect(getScan(id).devices[0].status).toBe('maybe');
  });
});

it('ignores a MAC address that a Wi-Fi extender shows for several devices', () => {
  const behindExtender = [PC, { ...CAMERA, macAddress: PC.macAddress }];
  addScannedDevices(scan(behindExtender), [PC.ipv4, CAMERA.ipv4]);
  expect(listAssets().map((asset) => asset.macs)).toEqual([[], []]);
  expect(getScan(scan(behindExtender)).notInInventory).toBe(0);
});

describe('comparing scans', () => {
  it('shows devices that appeared, left or were renamed', () => {
    scan([PC, CAMERA]);
    const id = scan([{ ...PC, hostname: 'PC-2' }, PRINTER]);
    expect(rows(getScan(id))).toEqual([
      [PC.ipv4, 'new', 'renamed'],
      [PRINTER.ipv4, 'new', 'appeared'],
      [CAMERA.ipv4, 'no_answer', 'gone'],
    ]);
    expect(getScan(id).noAnswer).toBe(0);
  });

  it('only offers completed scans of the same range, however it was typed', () => {
    const first = scan([PC]);
    scan([PC], { target: '10.0.1.0/28' });
    scan([], { cancelled: true });
    const id = scan([PC], { target: '10.0.0.0 - 10.0.0.15' });
    expect(getScan(id).earlierScans.map((earlier) => earlier.id)).toEqual([first]);
    expect(getScan(first).comparedWith).toBeNull();
    expect(getScan(scan([], { cancelled: true })).comparedWith).toBeNull();
  });

  it('starts with the newest scan of the same type, and can use another', () => {
    const quick = scan([PC]);
    const deep = scan([PC, CAMERA], { mode: 'nmap' });
    const id = scan([PC]);
    expect(getScan(id).comparedWith?.id).toBe(quick);
    expect(rows(getScan(id, deep))).toEqual([
      [PC.ipv4, 'new', null],
      [CAMERA.ipv4, 'no_answer', 'gone'],
    ]);
  });
});
