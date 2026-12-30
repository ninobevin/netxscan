import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveScript } from '../adhics/repository';
import { updateAsset } from '../assets/repository';
import {
  finishAssessment,
  getAssessment,
  recordManualResult,
  startAssessment,
} from '../assessment/repository';
import { getDb } from '../db/client';
import { openTestDatabase } from '../db/test-database';
import { readArpTable } from '../scan/arp-table';
import { pingHost } from '../scan/ping-host';
import { answersWinrm, invokeWinrmDetails } from '../scan/winrm';
import type { ScriptRunner } from '../shared/adhics-types';
import { cancelRunningTask, runTask } from '../tasks/task-runner';
import { getRunOverview, listDevicesToRun } from './repository';
import { runChecks } from './run-checks';
import { runScript } from './run-script';

vi.mock('../scan/ping-host', () => ({ pingHost: vi.fn() }));
vi.mock('../scan/arp-table', () => ({ readArpTable: vi.fn() }));
vi.mock(import('../scan/nmap-discover'), async (original) => ({
  ...(await original()),
  answersNmap: vi.fn(async () => false),
}));
vi.mock(import('../scan/winrm'), async (original) => ({
  ...(await original()),
  answersWinrm: vi.fn(),
  invokeWinrmDetails: vi.fn(),
}));
vi.mock(import('./run-script'), async (original) => ({
  ...(await original()),
  runScript: vi.fn(),
}));

const HARDWARE_ID = '4C4C4544-0042-3510-8054-B4C04F564433';
const OWN_MAC = '00:14:22:00:00:01';
const details = { osVersion: null, hostname: null, hardwareId: HARDWARE_ID, macAddresses: [] };

let cleanUp: () => void;
let assessmentId: number;

function pcType(): number {
  return Number(
    getDb().prepare(`SELECT id FROM categories WHERE name = 'Workstation (PC)'`).get()?.id,
  );
}

function addPc(number: number, inDomain: boolean | null = true): number {
  const id = getDb()
    .prepare(
      `INSERT INTO assets (ipv4, hostname, category_id, created_at, updated_at)
       VALUES (?, ?, ?, '', '')`,
    )
    .run(`10.0.0.${number}`, `PC-${number}`, pcType()).lastInsertRowid;
  updateAsset(id, { inDomain });
  return id;
}

function addCheck(name: string, runner: ScriptRunner): void {
  const control = getDb().prepare(`SELECT id FROM adhics_controls WHERE code = 'CO 4.1'`).get();
  saveScript({
    controlId: Number(control?.id),
    name,
    description: '',
    runner,
    severity: 'high',
    deviceTypeIds: [pcType()],
    enabled: true,
    timeoutSec: 30,
    body: name,
  });
}

function start(): void {
  assessmentId = startAssessment({ type: 'full' }, 'admin').id;
}

async function run() {
  let counts;
  const { cancelled } = await runTask(
    { kind: 'checks', label: 'Checks', total: null, onStatus: vi.fn() },
    async (task) => {
      const credential = { username: 'admin', password: 'secret' };
      counts = await runChecks(listDevicesToRun(assessmentId), credential, task);
    },
  );
  return { cancelled, counts };
}

/** Each device with its reason and its results, in the order script, nmap, manual. */
function outcome() {
  return getAssessment(assessmentId).devices.map(({ notCheckedReason, checks }) => [
    notCheckedReason,
    ...['Script', 'Nmap', 'Manual'].map(
      (name) => checks.find((check) => check.checkName === name)?.result,
    ),
  ]);
}

/** A check of the first device. */
function checkNamed(name: string) {
  return getAssessment(assessmentId).devices[0].checks.find((check) => check.checkName === name);
}

function targets() {
  return vi.mocked(runScript).mock.calls.map(([body, { target }]) => `${body} ${target}`);
}

beforeEach(async () => {
  ({ cleanUp } = await openTestDatabase());
  getDb().exec('DELETE FROM assessment_scripts;');
  addCheck('Script', 'winrm');
  addCheck('Nmap', 'nmap');
  addCheck('Manual', 'manual');
  vi.mocked(pingHost).mockResolvedValue({ live: true, ipv4: null, hostname: null });
  vi.mocked(readArpTable).mockResolvedValue(new Map());
  vi.mocked(answersWinrm).mockResolvedValue(true);
  vi.mocked(invokeWinrmDetails).mockResolvedValue(details);
  vi.mocked(runScript).mockResolvedValue({ result: 'pass', summary: 'Fine' });
});

afterEach(() => {
  cleanUp();
  vi.clearAllMocks();
});

describe('which checks run', () => {
  it('runs scripts and nmap checks, and leaves manual checks', async () => {
    addPc(1);
    start();
    expect((await run()).counts).toMatchObject({ pass: 2, skipped: 0 });
    expect(outcome()).toEqual([[null, 'pass', 'pass', null]]);
    expect(checkNamed('Script')).toMatchObject({ source: 'script', summary: 'Fine' });
    // Checks run in the order of their names.
    const [nmap, script] = vi.mocked(runScript).mock.calls;
    expect(script[1].credential).toBeDefined();
    expect(nmap[1].credential).toBeUndefined();
  });

  it('runs nothing on a device that is offline', async () => {
    addPc(1);
    vi.mocked(answersWinrm).mockResolvedValue(false);
    vi.mocked(pingHost).mockResolvedValue({ live: false, ipv4: null, hostname: null });
    start();
    expect((await run()).counts).toMatchObject({ skipped: 2 });
    expect(outcome()).toEqual([['offline', null, null, null]]);
    expect(runScript).not.toHaveBeenCalled();
  });

  it('runs on a PC that ignores ping but answers WinRM', async () => {
    addPc(1);
    vi.mocked(pingHost).mockResolvedValue({ live: false, ipv4: null, hostname: null });
    start();
    await run();
    expect(outcome()).toEqual([[null, 'pass', 'pass', null]]);
  });

  it('skips only the script when WinRM or the domain is missing', async () => {
    addPc(1);
    addPc(2, false);
    addPc(3, null);
    vi.mocked(answersWinrm).mockResolvedValue(false);
    start();
    expect(getRunOverview(assessmentId)).toEqual({
      scripts: 1,
      nmapChecks: 3,
      notInDomain: ['PC-2'],
      domainNotKnown: ['PC-3'],
    });
    await run();
    expect(outcome()).toEqual([
      ['no_remote_access', null, 'pass', null],
      ['not_in_domain', null, 'pass', null],
      ['domain_not_known', null, 'pass', null],
    ]);
    expect(answersWinrm).toHaveBeenCalledTimes(1);
  });

  it('keeps a Pass or Fail, also when a person marked it, and tries an Error again', async () => {
    addPc(1);
    start();
    recordManualResult(checkNamed('Script')?.id ?? 0, 'fail');
    vi.mocked(runScript).mockResolvedValueOnce({ result: 'error', summary: 'Stopped' });
    await run();
    expect(outcome()).toEqual([[null, 'fail', 'error', null]]);
    await run();
    expect(outcome()).toEqual([[null, 'fail', 'pass', null]]);
    expect(targets()).toEqual(['Nmap 10.0.0.1', 'Nmap 10.0.0.1']);
  });

  it('refuses a finished assessment', async () => {
    addPc(1);
    start();
    await run();
    finishAssessment(assessmentId);
    expect(() => listDevicesToRun(assessmentId)).toThrow('finished');
  });
});

describe('the right device', () => {
  it('uses the name of a PC that signed in, not its last IP address', async () => {
    addPc(1);
    start();
    await run();
    expect(targets()).toEqual(['Nmap PC-1', 'Script PC-1']);
  });

  it('skips a PC whose name now belongs to another one', async () => {
    const id = addPc(1);
    getDb().prepare('UPDATE assets SET hardware_id = ? WHERE id = ?').run('OTHER', id);
    start();
    await run();
    expect(outcome()).toEqual([['address_changed', null, 'pass', null]]);
  });

  it('skips nmap checks when another device now uses the IP address', async () => {
    const id = addPc(1, false);
    getDb()
      .prepare('INSERT INTO asset_macs (mac_address, asset_id) VALUES (?, ?)')
      .run(OWN_MAC, id);
    start();
    vi.mocked(readArpTable).mockResolvedValue(new Map([['10.0.0.1', '3C:EF:8C:00:00:01']]));
    await run();
    expect(outcome()).toEqual([['address_changed', null, null, null]]);

    vi.mocked(readArpTable).mockResolvedValue(new Map([['10.0.0.1', OWN_MAC]]));
    await run();
    expect(outcome()).toEqual([['not_in_domain', null, 'pass', null]]);
  });
});

describe('stopping early', () => {
  it('stops after 3 refused logins, before the account can be locked', async () => {
    [1, 2, 3, 4, 5].forEach((number) => addPc(number));
    vi.mocked(invokeWinrmDetails).mockResolvedValue(null);
    start();
    await expect(run()).rejects.toThrow('did not accept the Windows login');
    expect(invokeWinrmDetails).toHaveBeenCalledTimes(3);
    expect(runScript).not.toHaveBeenCalled();
  });

  it('goes on when only some PCs refuse the login', async () => {
    addPc(1);
    addPc(2);
    vi.mocked(invokeWinrmDetails).mockResolvedValueOnce(null);
    start();
    expect((await run()).counts).toMatchObject({ pass: 3, skipped: 1, refused: ['PC-1'] });
    expect(outcome()[0]).toEqual(['no_remote_access', null, 'pass', null]);
  });

  it('keeps the results saved before it was cancelled', async () => {
    addPc(1);
    start();
    vi.mocked(runScript)
      .mockResolvedValueOnce({ result: 'pass', summary: '' })
      .mockImplementationOnce(async (_body, { signal }) => {
        cancelRunningTask();
        signal.throwIfAborted();
        return { result: 'pass', summary: '' };
      });
    expect((await run()).cancelled).toBe(true);
    expect(outcome()).toEqual([[null, null, 'pass', null]]);
  });
});
