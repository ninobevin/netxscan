import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { listFindings, saveScript } from '../adhics/repository';
import {
  finishAssessment,
  listCurrentResults,
  recordManualResult,
  startAssessment,
} from '../assessment/repository';
import { getDeviceCompliance } from '../compliance/device';
import { getDb } from '../db/client';
import { openTestDatabase } from '../db/test-database';
import type { ManualResult } from '../shared/assessment-types';
import { mergeAssets } from './merge-assets';
import { addScanHosts, getAssetById, listAssets, updateAsset, updateWinrm } from './repository';

const LAN = '00:14:22:00:00:01';
const WIFI = '00:14:22:00:00:02';
const HARDWARE_ID = '4C4C4544-0051-3410-8052-B4C04F564433';

let cleanUp: () => void;
let lan: number;
let wifi: number;

/** Finishes a full assessment of the only check. Results are recorded in the order given. */
function assess(results: [assetId: number, result: ManualResult][]): void {
  const assessment = startAssessment({ type: 'full' }, 'admin');
  for (const [assetId, result] of results) {
    vi.advanceTimersByTime(60_000);
    const ipv4 = getAssetById(assetId)?.ipv4;
    const device = assessment.devices.find((item) => item.ipv4 === ipv4);
    recordManualResult(device?.checks[0].id ?? 0, result);
  }
  finishAssessment(assessment.id);
}

function findings(): [number, string][] {
  return listFindings().map((finding) => [finding.assetId, finding.status]);
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-06-15T08:00:00Z') });
  ({ cleanUp } = await openTestDatabase());
  const db = getDb();
  db.exec('DELETE FROM assessment_scripts;');
  [lan] = addScanHosts(
    [{ ipv4: '10.0.0.1', hostname: 'PC-1', macAddress: LAN }],
    '2026-06-01T08:00:00.000Z',
  );
  [wifi] = addScanHosts(
    [{ ipv4: '10.0.0.7', hostname: null, macAddress: WIFI }],
    '2026-06-02T08:00:00.000Z',
  );
  saveScript({
    controlId: Number(db.prepare(`SELECT id FROM adhics_controls WHERE code = 'CO 4.1'`).get()?.id),
    name: 'Antivirus',
    description: '',
    runner: 'manual',
    severity: 'high',
    deviceTypeIds: [getAssetById(lan)?.categoryId ?? 0],
    enabled: true,
    timeoutSec: 30,
    body: '',
  });
});

afterEach(() => {
  cleanUp();
  vi.useRealTimers();
});

it('points out two entries of one PC', () => {
  expect(listAssets().map((asset) => asset.duplicateOfId)).toEqual([null, null]);
  updateWinrm(lan, true, { hardwareId: HARDWARE_ID, macAddresses: [LAN, WIFI] });
  expect(getAssetById(lan)?.duplicateOfId).toBe(wifi);
  expect(getAssetById(wifi)?.duplicateOfId).toBe(lan);
  updateWinrm(wifi, true, { hardwareId: HARDWARE_ID.replace('4C', '5C') });
  expect(getAssetById(lan)?.duplicateOfId).toBeNull();
});

it('keeps the details of one, the newest address, and both MAC addresses', () => {
  updateAsset(lan, { name: 'Reception' });
  updateWinrm(wifi, true, { osVersion: 'Windows 11', hardwareId: HARDWARE_ID });
  mergeAssets(lan, wifi);
  expect(listAssets()).toMatchObject([
    {
      id: lan,
      name: 'Reception',
      hostname: 'PC-1',
      ipv4: '10.0.0.7',
      macAddress: WIFI,
      osVersion: 'Windows 11',
      hardwareId: HARDWARE_ID,
      macs: [{ address: LAN }, { address: WIFI }],
    },
  ]);
});

it('keeps every assessment, even one that covered both', () => {
  assess([
    [lan, 'pass'],
    [wifi, 'fail'],
  ]);
  mergeAssets(lan, wifi);
  expect(getDeviceCompliance(lan).assessments).toHaveLength(2);
  expect(listCurrentResults()).toMatchObject([{ assetId: lan, result: 'fail' }]);
  expect(findings()).toEqual([[lan, 'open']]);
});

it('closes a finding when the newest result is a pass', () => {
  assess([
    [wifi, 'fail'],
    [lan, 'pass'],
  ]);
  mergeAssets(lan, wifi);
  expect(findings()).toEqual([[lan, 'closed']]);
});

it('keeps the finding of the newest result when both have one', () => {
  assess([
    [wifi, 'fail'],
    [lan, 'fail'],
  ]);
  assess([[lan, 'pass']]);
  mergeAssets(wifi, lan);
  expect(findings()).toEqual([[wifi, 'closed']]);
});

it('refuses different PCs, the same entry twice, and devices being assessed', () => {
  expect(() => mergeAssets(lan, lan)).toThrow('two different devices');
  startAssessment({ type: 'full' }, 'admin');
  expect(() => mergeAssets(lan, wifi)).toThrow('is in progress');
  updateWinrm(lan, true, { hardwareId: HARDWARE_ID });
  updateWinrm(wifi, true, { hardwareId: HARDWARE_ID.replace('4C', '5C') });
  expect(() => mergeAssets(lan, wifi)).toThrow('two different PCs');
});
