import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openTestDatabase } from '../db/test-database';
import { lookupAdComputerNames } from '../scan/ad-computer';
import { invokeWinrmDetails, testWinrm } from '../scan/winrm';
import { cancelRunningTask, runTask } from '../tasks/task-runner';
import { checkAccessibility } from './check-accessibility';
import { addScanHosts, listAssets } from './repository';

vi.mock('../scan/ad-computer', () => ({ lookupAdComputerNames: vi.fn() }));
vi.mock('../scan/nmap-mac', () => ({ lookupMacWithNmap: vi.fn(async () => null) }));
vi.mock(import('../scan/winrm'), async (original) => ({
  ...(await original()),
  testWinrm: vi.fn(),
  invokeWinrmDetails: vi.fn(),
}));

const PC_1 = '192.168.1.10';
const PC_2 = '192.168.1.11';
const CAMERA = '192.168.1.12';
const windows11 = { osVersion: 'Windows 11', macAddress: null, hostname: null };

let cleanUp: () => void;

function saved(ipv4: string) {
  return listAssets().find((asset) => asset.ipv4 === ipv4);
}

async function runCheck() {
  let unreadable = 0;
  const { cancelled } = await runTask(
    { kind: 'accessibility', label: 'Accessibility check', total: 3, onStatus: vi.fn() },
    async (task) => {
      const credential = { username: 'CLINIC\\admin', password: 'secret' };
      ({ unreadable } = await checkAccessibility(listAssets(), credential, task, vi.fn()));
    },
  );
  return { cancelled, unreadable };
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
  vi.mocked(lookupAdComputerNames).mockResolvedValue(new Map([[PC_2, 'PC-2']]));
  vi.mocked(invokeWinrmDetails).mockResolvedValue(windows11);
});

afterEach(() => cleanUp());

it('saves what each device answered', async () => {
  expect(await runCheck()).toEqual({ cancelled: false, unreadable: 0 });
  expect(saved(PC_1)).toMatchObject({ winrmOk: true, osVersion: 'Windows 11', hostname: 'PC-1' });
  expect(saved(PC_2)).toMatchObject({ winrmOk: true, osVersion: 'Windows 11', hostname: 'PC-2' });
  expect(saved(CAMERA)).toMatchObject({ winrmOk: false, osVersion: null });
});

it('counts devices whose details could not be read, such as after a wrong password', async () => {
  vi.mocked(invokeWinrmDetails).mockResolvedValue(null);
  expect(await runCheck()).toEqual({ cancelled: false, unreadable: 2 });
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
