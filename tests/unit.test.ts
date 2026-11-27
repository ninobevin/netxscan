// Unit tests for pure helpers. Run with `npm test` (compiles to .test-build, then node --test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cidrContains, cidrsOverlap, compareIpv4, parseCidr } from '../src/shared/ip';
import { isRandomizedMac, normalizeMac } from '../src/identify/mac';
import { buildOuiTable, lookupVendor, parseNmapPrefixes } from '../src/identify/oui-data';
import { suggestDeviceType, ttlClassOf, type DeviceRuleInput } from '../src/identify/rules';
import { parseArpTable } from '../src/scan/arp-table';
import { parsePingOutput } from '../src/scan/ping-host';
import { createNmapParser, type DiscoveredHost } from '../src/scan/nmap-discover';
import {
  parseAdComputers,
  parseWindowsDetails,
  pickPrimaryMac,
  windowsDeviceType,
} from '../src/scan/windows-details';
import { buildInventoryView } from '../src/ui/inventory/view';
import type { Asset, Catalog } from '../src/shared/asset-types';
import type { InventoryFilters } from '../src/ui/store/app-store';

test('IPv4 sorts numerically, nulls last', () => {
  const ips = ['192.168.1.10', null, '192.168.1.2', '10.0.0.1'];
  assert.deepEqual(ips.sort(compareIpv4), ['10.0.0.1', '192.168.1.2', '192.168.1.10', null]);
});

test('CIDR parse, contains and overlap', () => {
  const a = parseCidr('10.10.20.77/24');
  assert.ok(a);
  assert.equal(a.text, '10.10.20.0/24');
  assert.ok(cidrContains(a, '10.10.20.254'));
  assert.ok(!cidrContains(a, '10.10.21.1'));
  assert.ok(cidrsOverlap(a, parseCidr('10.10.0.0/16')!));
  assert.ok(!cidrsOverlap(a, parseCidr('10.10.21.0/24')!));
  assert.equal(parseCidr('10.0.0.0/33'), null);
  assert.equal(parseCidr('300.0.0.0/24'), null);
});

test('MAC normalisation and randomised detection', () => {
  assert.equal(normalizeMac('a4-ba-db-01-02-03'), 'A4:BA:DB:01:02:03');
  assert.equal(normalizeMac('a4ba.db01.0203'), 'A4:BA:DB:01:02:03');
  assert.equal(normalizeMac('ff-ff-ff-ff-ff-ff'), null);
  assert.equal(normalizeMac('01-00-5e-00-00-01'), null, 'multicast');
  assert.equal(normalizeMac('00:00:00:00:00:00'), null);
  assert.ok(isRandomizedMac('DA:A1:19:00:00:01'));
  assert.ok(!isRandomizedMac('A4:BA:DB:01:02:03'));
});

test('OUI longest-prefix match', () => {
  const table = buildOuiTable([
    ...parseNmapPrefixes('# comment\nA4BADB Dell\n44195B Hangzhou Hikvision Digital Technology\n'),
    ['70B3D5123', 'Small MA-S vendor'],
  ]);
  assert.equal(lookupVendor(table, '44:19:5B:AA:BB:CC'), 'Hangzhou Hikvision Digital Technology');
  assert.equal(lookupVendor(table, '70:B3:D5:12:3F:00'), 'Small MA-S vendor');
  assert.equal(lookupVendor(table, '00:11:22:33:44:55'), null);
});

test('device rules: priority wins, all conditions must match', () => {
  const rules: DeviceRuleInput[] = [
    { id: 1, priority: 70, vendorRegex: 'hikvision', hostnameRegex: '', ttlClass: null, categoryId: 3, confidence: 'medium' },
    { id: 2, priority: 90, vendorRegex: '', hostnameRegex: '\\bnvr', ttlClass: null, categoryId: 4, confidence: 'high' },
    { id: 3, priority: 65, vendorRegex: 'dell', hostnameRegex: '', ttlClass: 'windows', categoryId: 1, confidence: 'medium' },
  ];
  assert.equal(suggestDeviceType(rules, { vendor: 'Hikvision', hostname: 'BR1-NVR01', ttl: 64 })?.categoryId, 4);
  assert.equal(suggestDeviceType(rules, { vendor: 'Hikvision', hostname: 'cam-03', ttl: 64 })?.categoryId, 3);
  assert.equal(suggestDeviceType(rules, { vendor: 'Dell Inc.', hostname: null, ttl: 64 }), null);
  assert.equal(suggestDeviceType(rules, { vendor: 'Dell Inc.', hostname: null, ttl: 128 })?.categoryId, 1);
  assert.equal(ttlClassOf(255), 'network');
});

test('ARP table parsing', () => {
  const table = parseArpTable(
    '\nInterface: 10.10.10.5 --- 0x7\n  Internet Address      Physical Address      Type\n' +
      '  10.10.10.1            a4-ba-db-01-02-03     dynamic\n  10.10.10.255          ff-ff-ff-ff-ff-ff     static\n',
  );
  assert.equal(table.get('10.10.10.1'), 'A4:BA:DB:01:02:03');
  assert.equal(table.has('10.10.10.255'), false);
});

test('ping output: live with TTL, unreachable is not live', () => {
  const live = parsePingOutput(
    'Pinging pc01.clinic.local [10.10.10.20] with 32 bytes of data:\nReply from 10.10.10.20: bytes=32 time<1ms TTL=128\n',
    '10.10.10.20',
  );
  assert.deepEqual(live, { live: true, ipv4: '10.10.10.20', hostname: 'pc01.clinic.local', ttl: 128 });
  const down = parsePingOutput(
    'Pinging 10.10.10.21 with 32 bytes of data:\nReply from 10.10.10.5: Destination host unreachable.\n',
    '10.10.10.21',
  );
  assert.equal(down.live, false);
  assert.equal(down.ttl, null);
});

test('nmap parser attaches the MAC line to its host', () => {
  const hosts: DiscoveredHost[] = [];
  const parser = createNmapParser((host) => hosts.push(host));
  [
    'Nmap scan report for cam01.local (10.10.20.11)',
    'Host is up (0.0010s latency).',
    'MAC Address: 44:19:5B:AA:BB:CC (Hangzhou Hikvision)',
    'Nmap scan report for 10.10.20.12',
    'Host is up.',
  ].forEach((line) => parser.line(line));
  parser.end();
  assert.deepEqual(hosts, [
    { ipv4: '10.10.20.11', hostname: 'cam01.local', mac: '44:19:5B:AA:BB:CC' },
    { ipv4: '10.10.20.12', hostname: null, mac: null },
  ]);
});

test('AD and Invoke-Command JSON parsing, primary MAC and device type', () => {
  const ad = parseAdComputers(
    'WARNING: x\n[{"guid":"AB-CD","name":"PC01","dns":"pc01.clinic.local","ip":"10.10.10.20","os":"Windows 11 Pro","osVersion":"10.0 (22631)","lastLogon":"2026-11-20T08:00:00.0000000Z"}]',
  );
  assert.equal(ad.length, 1);
  assert.equal(ad[0].guid, 'ab-cd');
  assert.equal(ad[0].operatingSystem, 'Windows 11 Pro 10.0 (22631)');

  const single = parseWindowsDetails(
    '{"target":"PC01.clinic.local","name":"PC01","os":"Microsoft Windows 11 Pro 10.0.22631","manufacturer":"Dell Inc.","model":"Latitude 5440","serial":"To be filled by O.E.M.","chassis":10,"nics":[{"mac":"AA:AA:AA:00:00:01","ips":["192.168.0.5"],"gw":false,"metric":50},{"mac":"A4:BA:DB:01:02:03","ips":["10.10.10.20"],"gw":true,"metric":25}]}',
  );
  assert.equal(single.length, 1, 'single object is accepted');
  const details = single[0];
  assert.equal(details.target, 'pc01.clinic.local');
  assert.equal(details.serial, null, 'placeholder serial dropped');
  assert.equal(pickPrimaryMac(details.nics, '10.10.10.20'), 'A4:BA:DB:01:02:03');
  assert.equal(pickPrimaryMac(details.nics, null), 'A4:BA:DB:01:02:03', 'gateway adapter preferred');
  assert.equal(windowsDeviceType(details.chassis, details.os), 'Workstation (Laptop)');
  assert.equal(windowsDeviceType([3], 'Windows 11 Pro'), 'Workstation (PC)');
  assert.equal(windowsDeviceType([23], 'Windows Server 2022 Standard'), 'Server');
});

function asset(id: number, ipv4: string | null, patch: Partial<Asset> = {}): Asset {
  return {
    id, source: 'network', adName: null, adLastLogon: null, manufacturer: null, model: null, serialNumber: null,
    chassis: null, macAddress: null, macSource: null, macRandomized: false, vendor: null, ipv4, hostname: null,
    categoryId: null, categoryName: null, categoryIcon: null, suggestedCategoryId: null, suggestionReason: null,
    branchId: null, branchName: null, locationId: null, locationName: null, status: 'online', firstSeenAt: null,
    lastSeenAt: null, winrmOk: false, osVersion: null, createdAt: '', updatedAt: '', ...patch,
  };
}

test('inventory view: filter, numeric sort, group, paginate', () => {
  const catalog: Catalog = {
    branches: [{ id: 1, name: 'Main', notes: '', subnets: [{ id: 7, branchId: 1, cidr: '10.10.10.0/24', label: 'PCs', defaultLocationId: null }] }],
    locations: [],
    categories: [],
    rules: [],
  };
  const filters: InventoryFilters = {
    search: '', branchId: 'all', locationId: 'all', categoryId: 'all', status: 'all', source: 'all',
    macPending: false, page: 1, pageSize: 25, collapsed: new Set(),
  };
  const assets = [
    asset(1, '10.10.10.10', { branchId: 1, branchName: 'Main' }),
    asset(2, '10.10.10.2', { branchId: 1, branchName: 'Main', macAddress: 'A4:BA:DB:01:02:03' }),
    asset(3, '172.16.0.9', { status: 'offline' }),
  ];
  const view = buildInventoryView(assets, filters, catalog);
  assert.deepEqual(view.matchingIds, [2, 1, 3], 'grouped, then numeric within group');
  assert.equal(view.lines[0].kind, 'group');
  assert.equal(buildInventoryView(assets, { ...filters, macPending: true }, catalog).total, 2);
  assert.equal(buildInventoryView(assets, { ...filters, status: 'offline' }, catalog).total, 1);
  assert.equal(buildInventoryView(assets, { ...filters, search: 'a4:ba' }, catalog).total, 1);
  const paged = buildInventoryView(assets, { ...filters, pageSize: 25, page: 1 }, catalog);
  assert.equal(paged.pageCount, 1);
  const small = buildInventoryView(assets, { ...filters, pageSize: 25 as const, page: 9 }, catalog);
  assert.equal(small.page, 1, 'page is clamped');
});
