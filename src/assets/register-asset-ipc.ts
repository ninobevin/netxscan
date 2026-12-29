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
  updateAsset,
  updateCategory,
} from './repository';
import { errorMessage } from '../ipc/error-message';
import { windowsIdentity } from '../scan/winrm';
import { runTask } from '../tasks/task-runner';
import { sendTaskStatus } from '../tasks/send-task-status';
import { checkAccessibility } from './check-accessibility';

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
    const asset = updateAsset(id, {
      ...(categoryId !== undefined ? { categoryId } : {}),
    });
    if (!asset) {
      return { ok: false, error: 'Asset not found.' };
    }
    return { ok: true, assets: listAssets() };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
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
      let unreadable = 0;
      const { cancelled } = await runTask(
        {
          kind: 'accessibility',
          label: 'Accessibility check',
          total: assets.length,
          onStatus: sendTaskStatus(event.sender),
        },
        async (task) => {
          ({ unreadable } = await checkAccessibility(
            assets,
            { username, password },
            task,
            (progress) => event.sender.send(ipcChannels.assetsWinrmProgress, progress),
          ));
        },
      );
      return { ok: true, assets: listAssets(), cancelled, unreadable };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });
}
