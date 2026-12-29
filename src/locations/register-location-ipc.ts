import { ipcMain } from 'electron';
import { listAssets } from '../assets/repository';
import { requireAppSession, requireRole } from '../auth/session';
import { errorMessage } from '../ipc/error-message';
import { asBody, asNumber, asString } from '../ipc/payload';
import type { AssetListResult } from '../shared/asset-types';
import { ipcChannels } from '../shared/ipc-channels';
import type { LocationListResult } from '../shared/location-types';
import {
  deleteBranch,
  deleteLocation,
  listBranches,
  listLocations,
  saveBranch,
  saveLocation,
  setAssetsLocation,
} from './repository';

function isId(value: unknown): value is number {
  return Number.isInteger(value) && Number(value) > 0;
}

function requireId(value: unknown, message: string): number {
  if (!isId(value)) {
    throw new Error(message);
  }
  return value;
}

/** Runs an administrator's change, then returns the updated branches and locations. */
function changeLocations(change: () => void): LocationListResult {
  try {
    requireRole('administrator');
    change();
    return { ok: true, branches: listBranches(), locations: listLocations() };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

export function registerLocationIpc(): void {
  ipcMain.handle(ipcChannels.locationList, (): LocationListResult => {
    try {
      requireAppSession();
      return { ok: true, branches: listBranches(), locations: listLocations() };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });

  ipcMain.handle(ipcChannels.branchSave, (_event, payload: unknown) => {
    const body = asBody(payload);
    return changeLocations(() =>
      saveBranch({ id: asNumber(body.id), name: asString(body.name) }),
    );
  });

  ipcMain.handle(ipcChannels.branchDelete, (_event, payload: unknown) =>
    changeLocations(() => deleteBranch(requireId(asBody(payload).id, 'Invalid branch.'))),
  );

  ipcMain.handle(ipcChannels.locationSave, (_event, payload: unknown) => {
    const body = asBody(payload);
    return changeLocations(() =>
      saveLocation({
        id: asNumber(body.id),
        branchId: requireId(body.branchId, 'Choose a branch.'),
        name: asString(body.name),
      }),
    );
  });

  ipcMain.handle(ipcChannels.locationDelete, (_event, payload: unknown) =>
    changeLocations(() => deleteLocation(requireId(asBody(payload).id, 'Invalid location.'))),
  );

  ipcMain.handle(ipcChannels.assetSetLocation, (_event, payload: unknown): AssetListResult => {
    try {
      requireRole('administrator');
      const { ids, locationId } = asBody(payload);
      if (!Array.isArray(ids) || ids.length === 0 || !ids.every(isId)) {
        throw new Error('Select at least one device.');
      }
      setAssetsLocation(
        ids,
        locationId === null ? null : requireId(locationId, 'Invalid location.'),
      );
      return { ok: true, assets: listAssets() };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });
}
