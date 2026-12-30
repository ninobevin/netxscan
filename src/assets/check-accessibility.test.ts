import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openTestDatabase } from '../db/test-database';
import { lookupAdComputers } from '../scan/ad-computer';
import { lookupMacWithNmap } from '../scan/nmap-mac';
import { invokeWinrmDetails, testWinrm, type WinrmDetails } from '../scan/winrm';
import { cancelRunningTask, runTask } from '../tasks/task-runner';
import { checkAccessibility } from './check-accessibility';
import { addScanHosts, listAssets, updateAsset, updateWinrm } from './repository';

vi.mock('../scan/ad-computer', () => ({ lookupAdComputers: vi.fn() }));
vi.mock('../scan/nmap-mac', () => ({ lookupMacWithNmap: vi.fn(async () => null) }));
vi.mock(import('../scan/winrm'), async (original) => ({
  ...(await original()),
  testWinrm: vi.fn(),
  invokeWinrmDetails: vi.fn(),
}));

const PC_1 = '192.168.1.10';
const PC_2 = '192.168.1.11';
const CAMERA = '192.168.1.12';
const windows11: WinrmDetails = {
  osVersion: 'Windows 11',
  hostname: null,
  hardwareId: null,
  macAddresses: [],
};
const HARDWARE_ID = '4C4C4544-0051-3410-8052-B4C04F564433';
const LAN = '00:14:22:00:00:01';
const WIFI = '00:14:22:00:00:02';

let cleanUp: () => void;

function saved(ipv4: string) {
  return listAssets().find((asset) => asset.ipv4 === ipv4);
}

async function runCheck() {
  let counts = { unreadable: 0, replaced: 0 };
  const { cancelled } = await runTask(
    { kind: 'accessibility', label: 'Accessibility check', total: 3, onStatus: vi.fn() },
    async (task) => {
      const credential = { username: 'CLINIC\\admin', password: 'secret' };
      counts = await checkAccessibility(listAssets(), credential, task, vi.fn());
    },
  );
  return { cancelled, ...counts };
}

beforeEach(async () => {
  ({ cleanUp } = await openTestDatabase());
  const host = { macAddress: null };
  addScanHosts(
    [
      { ...host, ipv4: PC_1, hostname: 'PC-1' },
      { ...host, ipv4: PC_2, hostname: null },
      { ...host, ipv4: CAMERA, hostname: null },
    ],
    '2026-12-29T08:00:00.000Z',
  );
  vi.mocked(testWinrm).mockImplementation(async (ipv4) => ipv4 !== CAMERA);
  vi.mocked(lookupAdComputers).mockResolvedValue({
    hasName: (name) => name !== 'PC-1',
    nameByAddress: new Map([[PC_2, 'PC-2']]),
  });
  vi.mocked(invokeWinrmDetails).mockResolvedValue(windows11);
});

afterEach(() => cleanUp());

it('saves what each device answered', async () => {
  expect(await runCheck()).toEqual({ cancelled: false, unreadable: 0, replaced: 0 });
  expect(saved(PC_1)).toMatchObject({ winrmOk: true, osVersion: 'Windows 11', hostname: 'PC-1' });
  expect(saved(PC_2)).toMatchObject({ winrmOk: true, osVersion: 'Windows 11', hostname: 'PC-2' });
  expect(saved(CAMERA)).toMatchObject({ winrmOk: false, osVersion: null });
});

it('counts devices whose details could not be read, such as after a wrong password', async () => {
  vi.mocked(invokeWinrmDetails).mockResolvedValue(null);
  expect(await runCheck()).toEqual({ cancelled: false, unreadable: 2, replaced: 0 });
  expect(saved(PC_1)).toMatchObject({ winrmOk: true, osVersion: null });
});

it('keeps the devices already checked when it is cancelled', async () => {
  vi.mocked(invokeWinrmDetails)
    .mockResolvedValueOnce(windows11)
    .mockImplementationOnce(async (_name, _ipv4, _credential, signal) => {
      cancelRunningTask();
      signal.throwIfAborted();
      return windows11;
    });
  expect((await runCheck()).cancelled).toBe(true);
  expect(saved(PC_1)?.osVersion).toBe('Windows 11');
  expect(saved(PC_2)?.osVersion).toBeNull();
});

it('remembers the hardware ID and every lasting MAC address of a PC', async () => {
  vi.mocked(invokeWinrmDetails).mockResolvedValueOnce({
    ...windows11,
    hardwareId: HARDWARE_ID,
    macAddresses: [WIFI, LAN, '52:FD:D4:00:00:01'],
  });
  await runCheck();
  expect(saved(PC_1)).toMatchObject({ hardwareId: HARDWARE_ID, macAddress: WIFI });
  expect(saved(PC_1)?.macs.map((mac) => mac.address)).toEqual([LAN, WIFI]);
});

it('saves nothing from another PC that now uses the name', async () => {
  updateWinrm(saved(PC_1)?.id ?? 0, true, { ...windows11, hardwareId: HARDWARE_ID });
  const other = { ...windows11, osVersion: 'Windows 10', macAddresses: [LAN] };
  vi.mocked(invokeWinrmDetails).mockResolvedValueOnce({
    ...other,
    hardwareId: HARDWARE_ID.replace('4C', '5C'),
  });
  expect((await runCheck()).replaced).toBe(1);
  expect(saved(PC_1)).toMatchObject({
    hardwareId: HARDWARE_ID,
    osVersion: 'Windows 11',
    macs: [],
    winrmOk: false,
  });
});

it('saves nothing from a PC that only took over the address', async () => {
  updateWinrm(saved(PC_2)?.id ?? 0, false, { macAddresses: [LAN] });
  vi.mocked(invokeWinrmDetails).mockResolvedValue({ ...windows11, macAddresses: [WIFI] });
  expect((await runCheck()).replaced).toBe(1);
  expect(saved(PC_2)).toMatchObject({ osVersion: null, hostname: null, macAddress: LAN });
});

it('takes a MAC address from nmap only when it can be the same device', async () => {
  updateWinrm(saved(PC_1)?.id ?? 0, false, { macAddresses: [LAN] });
  vi.mocked(lookupMacWithNmap).mockResolvedValueOnce(LAN);
  await runCheck();
  expect(saved(CAMERA)?.macs).toEqual([]);

  vi.mocked(lookupMacWithNmap).mockResolvedValueOnce(WIFI);
  await runCheck();
  expect(saved(CAMERA)?.macAddress).toBe(WIFI);

  vi.mocked(lookupMacWithNmap).mockResolvedValueOnce('00:14:22:00:00:03');
  await runCheck();
  expect(saved(CAMERA)?.macs.map((mac) => mac.address)).toEqual([WIFI]);
});

it('saves whether named devices are in the domain, and keeps it when the lookup fails', async () => {
  await runCheck();
  expect([PC_1, PC_2, CAMERA].map((ip) => saved(ip)?.inDomain)).toEqual([false, true, null]);

  updateAsset(saved(PC_1)?.id ?? 0, { inDomain: true });
  vi.mocked(lookupAdComputers).mockResolvedValue(null);
  await runCheck();
  expect(saved(PC_1)?.inDomain).toBe(true);
});
