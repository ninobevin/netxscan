import { ipcMain } from 'electron';
import { ipcChannels } from '../shared/ipc-channels';
import { requireRole, requireAppSession } from '../auth/session';
import {
  addCategory,
  deleteAsset,
  deleteAssets,
  deleteCategory,
  getAssetById,
  listAssets,
  listCategories,
  removeIdentifier,
  updateAsset,
  updateCategory,
} from './repository';
import { errorMessage } from '../ipc/error-message';
import { handle } from '../ipc/handle';
import { asNumber, asString } from '../ipc/payload';
import { windowsIdentity } from '../scan/winrm';
import { runTask } from '../tasks/task-runner';
import { sendTaskStatus } from '../tasks/send-task-status';
import { checkAccessibility } from './check-accessibility';
import { mergeAssets } from './merge-assets';

export function registerAssetIpc(): void {
  ipcMain.handle(ipcChannels.assetList, () => {
    try {
      requireAppSession();
      return { ok: true, assets: listAssets() };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });

  ipcMain.handle(ipcChannels.assetUpdate, (_event, payload: unknown) => {
    try {
      requireRole('administrator');
    if (!payload || typeof payload !== 'object') {
      return { ok: false, error: 'Invalid asset update.' };
    }
    const id = Number((payload as { id?: unknown }).id);
    if (!Number.isInteger(id) || id < 1) {
      return { ok: false, error: 'Invalid asset.' };
    }
    const categoryIdRaw = (payload as { categoryId?: unknown }).categoryId;
    const categoryId =
      categoryIdRaw === undefined
        ? undefined
        : categoryIdRaw === null || categoryIdRaw === ''
          ? null
          : Number(categoryIdRaw);
    if (
      categoryId !== undefined &&
      categoryId !== null &&
      (!Number.isInteger(categoryId) || categoryId < 1)
    ) {
      return { ok: false, error: 'Invalid device.' };
    }
    const name = (payload as { name?: unknown }).name;
    const inDomain = (payload as { inDomain?: unknown }).inDomain;
    const asset = updateAsset(id, {
      ...(name !== undefined ? { name: asString(name) } : {}),
      ...(categoryId !== undefined ? { categoryId } : {}),
      ...(inDomain === null || typeof inDomain === 'boolean' ? { inDomain } : {}),
    });
    if (!asset) {
      return { ok: false, error: 'Asset not found.' };
    }
    return { ok: true, assets: listAssets() };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });

  handle(ipcChannels.assetMerge, (input) => {
    requireRole('administrator');
    mergeAssets(asNumber(input.keepId) ?? 0, asNumber(input.removeId) ?? 0);
    return { assets: listAssets() };
  });

  handle(ipcChannels.assetRemoveIdentifier, (input) => {
    requireRole('administrator');
    removeIdentifier(asNumber(input.id) ?? 0, asString(input.value));
    return { assets: listAssets() };
  });

  ipcMain.handle(ipcChannels.assetDelete, (_event, payload: unknown) => {
    try {
      requireRole('administrator');
      if (!payload || typeof payload !== 'object') {
        return { ok: false, error: 'Invalid request.' };
      }
      const idsRaw = (payload as { ids?: unknown }).ids;
      const idSingle = (payload as { id?: unknown }).id;
      const ids = Array.isArray(idsRaw)
        ? idsRaw.map(Number).filter((id) => Number.isInteger(id) && id > 0)
        : [Number(idSingle)].filter((id) => Number.isInteger(id) && id > 0);
      if (ids.length === 0) {
        return { ok: false, error: 'Select assets to delete.' };
      }
      if (ids.length === 1) {
        deleteAsset(ids[0]);
      } else {
        deleteAssets(ids);
      }
      return { ok: true, assets: listAssets() };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });

  ipcMain.handle(ipcChannels.categoryList, () => {
    try {
      requireAppSession();
      return { ok: true, categories: listCategories() };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });

  ipcMain.handle(ipcChannels.categoryAdd, (_event, payload: unknown) => {
    try {
      requireRole('administrator');
      if (!payload || typeof payload !== 'object') {
        return { ok: false, error: 'Invalid category.' };
      }
      const name = String((payload as { name?: unknown }).name ?? '');
      const icon = String((payload as { icon?: unknown }).icon ?? 'Tag');
      const created = addCategory(name, icon);
      if ('error' in created) {
        return { ok: false, error: created.error };
      }
      return { ok: true, categories: listCategories() };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });

  ipcMain.handle(ipcChannels.categoryUpdate, (_event, payload: unknown) => {
    try {
      requireRole('administrator');
      if (!payload || typeof payload !== 'object') {
        return { ok: false, error: 'Invalid category.' };
      }
      const body = payload as { id?: unknown; name?: unknown; icon?: unknown };
      const id = Number(body.id);
      if (!Number.isInteger(id) || id <= 0) {
        return { ok: false, error: 'Invalid category.' };
      }
      const updated = updateCategory(id, String(body.name ?? ''), String(body.icon ?? 'Tag'));
      if ('error' in updated) {
        return { ok: false, error: updated.error };
      }
      return { ok: true, categories: listCategories() };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });

  ipcMain.handle(ipcChannels.categoryDelete, (_event, payload: unknown) => {
    try {
      requireRole('administrator');
      if (!payload || typeof payload !== 'object') {
        return { ok: false, error: 'Invalid category.' };
      }
      const id = Number((payload as { id?: unknown }).id);
      if (!Number.isInteger(id) || id <= 0) {
        return { ok: false, error: 'Invalid category.' };
      }
      const result = deleteCategory(id);
      if ('error' in result) {
        return { ok: false, error: result.error };
      }
      return { ok: true, categories: listCategories() };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });

  ipcMain.handle(ipcChannels.assetsWindowsIdentity, () => {
    try {
      requireAppSession();
      return { ok: true, username: windowsIdentity() };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });

  ipcMain.handle(ipcChannels.assetsCheckAccessibility, async (event, payload: unknown) => {
    try {
      requireRole('administrator');
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
    if (!payload || typeof payload !== 'object' || !Array.isArray((payload as { ids?: unknown }).ids)) {
      return { ok: false, error: 'Select at least one asset.' };
    }
    const ids = (payload as { ids: unknown[] })
      .ids.map(Number)
      .filter((id) => Number.isInteger(id) && id > 0);
    if (ids.length === 0) {
      return { ok: false, error: 'Select at least one asset.' };
    }
    const username = String((payload as { username?: unknown }).username ?? '').trim();
    const password = String((payload as { password?: unknown }).password ?? '');
    if (!username || !password) {
      return { ok: false, error: 'Windows username and password are required.' };
    }

    try {
      const assets = ids.map(getAssetById).filter((asset) => asset !== null);
      let counts = { unreadable: 0, replaced: 0 };
      const { cancelled } = await runTask(
        {
          kind: 'accessibility',
          label: 'Accessibility check',
          total: assets.length,
          onStatus: sendTaskStatus(event.sender),
        },
        async (task) => {
          counts = await checkAccessibility(assets, { username, password }, task, (progress) =>
            event.sender.send(ipcChannels.assetsWinrmProgress, progress),
          );
        },
      );
      return { ok: true, assets: listAssets(), cancelled, ...counts };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });
}
