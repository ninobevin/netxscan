import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addScanHosts, listAssets } from '../assets/repository';
import type { AppDatabase } from '../db/client';
import { runMigrations } from '../db/migrate';
import { openTestDatabase } from '../db/test-database';
import { dropViews } from '../db/views';
import { buildAssetListPreview } from '../report/queries';
import {
  deleteBranch,
  deleteLocation,
  listBranches,
  listLocations,
  saveBranch,
  saveLocation,
  setAssetsLocation,
} from './repository';

let db: AppDatabase;
let cleanUp: () => void;

function branchId(name: string): number {
  return listBranches().find((branch) => branch.name === name)?.id ?? 0;
}

function locationId(fullName: string): number {
  return listLocations().find((location) => location.fullName === fullName)?.id ?? 0;
}

function savedLocations(): Record<string, string | null> {
  return Object.fromEntries(listAssets().map((asset) => [asset.ipv4, asset.locationName]));
}

function assetIds(...ips: string[]): number[] {
  return listAssets()
    .filter((asset) => ips.includes(asset.ipv4))
    .map((asset) => asset.id);
}

beforeEach(async () => {
  ({ db, cleanUp } = await openTestDatabase());
  for (const name of ['North', 'South']) {
    saveBranch({ name });
    saveLocation({ branchId: branchId(name), name: 'Reception' });
  }
  addScanHosts(
    ['10.0.0.1', '10.0.0.2', '10.0.0.3'].map((ipv4) => ({
      ipv4,
      hostname: null,
      winrmOk: false,
      osVersion: null,
    })),
    new Map(),
  );
});

afterEach(() => cleanUp());

describe('branches and locations', () => {
  it('can use the same location name in two branches, but not twice in one', () => {
    expect(listLocations().map((location) => location.fullName)).toEqual([
      'North / Reception',
      'South / Reception',
    ]);
    expect(() => saveLocation({ branchId: branchId('North'), name: ' Reception ' })).toThrow(
      'This branch already has a location with that name.',
    );
    expect(() => saveBranch({ name: 'North' })).toThrow('A branch with that name already exists.');
  });

  it('keeps devices in a location that is renamed and moved to another branch', () => {
    const id = locationId('North / Reception');
    setAssetsLocation(assetIds('10.0.0.1'), id);
    saveLocation({ id, branchId: branchId('South'), name: 'Room 1' });
    expect(savedLocations()['10.0.0.1']).toBe('South / Room 1');
  });

  it('only deletes a branch that has no locations', () => {
    const north = branchId('North');
    expect(() => deleteBranch(north)).toThrow('Move or delete the locations');
    setAssetsLocation(assetIds('10.0.0.1'), locationId('North / Reception'));
    deleteLocation(locationId('North / Reception'));
    deleteBranch(north);
    expect(listBranches().map((branch) => branch.name)).toEqual(['South']);
    expect(savedLocations()['10.0.0.1']).toBeNull();
  });
});

describe('setting the location of several devices', () => {
  it('changes only the given devices, and can clear them again', () => {
    const ids = assetIds('10.0.0.1', '10.0.0.2');
    setAssetsLocation(ids, locationId('North / Reception'));
    expect(savedLocations()).toEqual({
      '10.0.0.1': 'North / Reception',
      '10.0.0.2': 'North / Reception',
      '10.0.0.3': null,
    });
    setAssetsLocation(ids, null);
    expect(Object.values(savedLocations())).toEqual([null, null, null]);
  });

  it('is refused for a location that does not exist', () => {
    expect(() => setAssetsLocation(assetIds('10.0.0.1'), 999)).toThrow('Location not found.');
  });
});

it('filters the asset list report by branch', () => {
  setAssetsLocation(assetIds('10.0.0.1'), locationId('North / Reception'));
  setAssetsLocation(assetIds('10.0.0.2'), locationId('South / Reception'));
  const preview = buildAssetListPreview({ kind: 'assets', branchId: branchId('North') });
  expect(preview.sections[0].rows).toMatchObject([
    { ipv4: '10.0.0.1', location: 'North / Reception' },
  ]);
});

describe('a database from an earlier version', () => {
  /** Takes the database back to locations without branches. */
  function restorePreviousVersion(locationNames: string[]): void {
    dropViews(db);
    const downgrade = db.transaction(
      () => {
        db.exec(`
          DROP TABLE locations;
          DROP TABLE branches;
          CREATE TABLE locations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL UNIQUE
          );
        `);
        const insert = db.prepare('INSERT INTO locations (name) VALUES (?)');
        locationNames.forEach((name) => insert.run(name));
      },
      { foreignKeys: false },
    );
    downgrade(undefined);
  }

  it('keeps its locations and devices, in a first branch', () => {
    restorePreviousVersion(['Reception', 'Room 1']);
    db.exec(`UPDATE assets SET location_id = 2 WHERE ipv4 = '10.0.0.1'`);
    runMigrations(db);
    runMigrations(db);
    expect(listLocations().map((location) => location.fullName)).toEqual([
      'Main branch / Reception',
      'Main branch / Room 1',
    ]);
    expect(savedLocations()['10.0.0.1']).toBe('Main branch / Room 1');
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });

  it('gets no branch when it had no locations', () => {
    restorePreviousVersion([]);
    runMigrations(db);
    expect(listBranches()).toEqual([]);
  });
});
