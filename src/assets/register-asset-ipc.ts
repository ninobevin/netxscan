import { ipcMain } from 'electron';
import { ipcChannels } from '../shared/ipc-channels';
import { requireRole, requireAppSession } from '../auth/session';
import { errorMessage } from '../ipc/error-message';
import { broadcast } from '../ipc/broadcast';
import {
  deleteBranch,
  deleteCategory,
  deleteLocation,
  deleteRule,
  getCatalog,
  listCategories,
  listLocations,
  saveBranch,
  saveCategory,
  saveLocation,
  saveRule,
  setBranchSubnets,
  subnetMatcher,
} from './catalog';
import {
  attachMac,
  bulkUpdate,
  deleteAssets,
  applyAdComputers,
  applyWindowsDetails,
  getAssetsByIds,
  markMissingAdOffline,
  invalidateRuleCache,
  listAssets,
  reidentifyAll,
  setStatuses,
} from './repository';
import { collectWindowsDetails, isSafeComputerName, testWinrm, windowsIdentity } from '../scan/winrm';
import { listActiveAdComputers } from '../scan/ad-directory';
import type { AdComputer } from '../scan/windows-details';
import { lookupMacWithNmap } from '../scan/nmap-mac';
import { pingHost } from '../scan/ping-host';
import { mapPool } from '../scan/pool';
import { discoverHostsWithNmap } from '../scan/nmap-discover';
import { endJob, startJob } from '../scan/jobs';
import type { AssetBulkUpdate, JobProgress } from '../shared/asset-types';

type Body = Record<string, unknown>;
type Access = 'session' | 'admin';

const PROGRESS_INTERVAL_MS = 150;

function asBody(payload: unknown): Body {
  return payload && typeof payload === 'object' ? (payload as Body) : {};
}

function positiveId(value: unknown): number | null {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function idList(value: unknown): number[] {
  return Array.isArray(value)
    ? [...new Set(value.map(Number).filter((id) => Number.isInteger(id) && id > 0))]
    : [];
}

/** Optional id field: undefined = not sent, null/'' = clear, otherwise a positive integer. */
function optionalId(body: Body, key: string): number | null | undefined | 'invalid' {
  if (!(key in body) || body[key] === undefined) {
    return undefined;
  }
  if (body[key] === null || body[key] === '') {
    return null;
  }
  return positiveId(body[key]) ?? 'invalid';
}

/** Register a handler with auth + error wrapping. `fn` returns the success payload or `{ error }`. */
function handle(channel: string, access: Access, fn: (body: Body) => unknown): void {
  ipcMain.handle(channel, async (_event, payload: unknown) => {
    try {
      if (access === 'admin') {
        requireRole('administrator');
      } else {
        requireAppSession();
      }
      const result = await fn(asBody(payload));
      if (result && typeof result === 'object' && 'error' in result) {
        return { ok: false, error: String((result as { error: unknown }).error) };
      }
      return { ok: true, ...(result as object) };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });
}

function pushAssets(ids: number[], removedIds: number[] = []): void {
  if (ids.length > 0 || removedIds.length > 0) {
    broadcast(ipcChannels.assetsChanged, { upserted: getAssetsByIds(ids), removedIds });
  }
}

/** For rare catalog edits that can touch many rows; unchanged rows keep identity in the renderer. */
function pushAllAssets(): void {
  broadcast(ipcChannels.assetsChanged, { upserted: listAssets(), removedIds: [] });
}

/** Run a catalog mutation and reply with the fresh catalog. */
function catalogReply(error: { error: string } | null, after?: () => void): unknown {
  if (error) {
    return error;
  }
  after?.();
  return { catalog: getCatalog() };
}

function progressTicker(
  job: JobProgress['job'],
  state: { done: number; total: number; active: Set<number>; phase?: string },
) {
  let last = '';
  const send = (running: boolean) => {
    const progress: JobProgress = {
      job,
      running,
      done: state.done,
      total: state.total,
      activeIds: [...state.active],
      phase: state.phase,
    };
    const key = JSON.stringify(progress);
    if (key !== last) {
      last = key;
      broadcast(ipcChannels.jobProgress, progress);
    }
  };
  send(true);
  const timer = setInterval(() => send(true), PROGRESS_INTERVAL_MS);
  return () => {
    clearInterval(timer);
    send(false);
  };
}

export function registerAssetIpc(): void {
  handle(ipcChannels.assetList, 'session', () => ({ assets: listAssets() }));
  handle(ipcChannels.catalogGet, 'session', () => ({ catalog: getCatalog() }));
  // Kept for the Report panel filters.
  handle(ipcChannels.categoryList, 'session', () => ({ categories: listCategories() }));
  handle(ipcChannels.locationList, 'session', () => ({ locations: listLocations() }));

  // ---------- catalog (admin) ----------
  handle(ipcChannels.branchSave, 'admin', (body) =>
    catalogReply(saveBranch({ id: positiveId(body.id) ?? undefined, name: body.name, notes: body.notes }), pushAllAssets),
  );
  handle(ipcChannels.branchDelete, 'admin', (body) => {
    const id = positiveId(body.id);
    return id ? catalogReply(deleteBranch(id)) : { error: 'Invalid branch.' };
  });
  handle(ipcChannels.branchSetSubnets, 'admin', (body) => {
    const id = positiveId(body.branchId);
    if (!id || !Array.isArray(body.subnets)) {
      return { error: 'Invalid subnets.' };
    }
    return catalogReply(setBranchSubnets(id, body.subnets.map(asBody) as never));
  });
  handle(ipcChannels.locationSave, 'admin', (body) =>
    catalogReply(
      saveLocation({ id: positiveId(body.id) ?? undefined, branchId: body.branchId, name: body.name }),
      pushAllAssets,
    ),
  );
  handle(ipcChannels.locationDelete, 'admin', (body) => {
    const id = positiveId(body.id);
    return id ? catalogReply(deleteLocation(id), pushAllAssets) : { error: 'Invalid location.' };
  });
  handle(ipcChannels.categorySave, 'admin', (body) =>
    catalogReply(saveCategory({ id: positiveId(body.id) ?? undefined, name: body.name, icon: body.icon }), pushAllAssets),
  );
  handle(ipcChannels.categoryDelete, 'admin', (body) => {
    const id = positiveId(body.id);
    return id
      ? catalogReply(deleteCategory(id), () => {
          invalidateRuleCache();
          pushAllAssets();
        })
      : { error: 'Invalid device type.' };
  });
  handle(ipcChannels.ruleSave, 'admin', (body) =>
    catalogReply(saveRule(body), () => pushAssets(reidentifyAll())),
  );
  handle(ipcChannels.ruleDelete, 'admin', (body) => {
    const id = positiveId(body.id);
    return id ? catalogReply(deleteRule(id), () => pushAssets(reidentifyAll())) : { error: 'Invalid rule.' };
  });

  // ---------- asset edits (admin) ----------
  handle(ipcChannels.assetBulkUpdate, 'admin', (body) => {
    const ids = idList(body.ids);
    if (ids.length === 0) {
      return { error: 'Select at least one asset.' };
    }
    const input: AssetBulkUpdate = { ids, acceptSuggestion: body.acceptSuggestion === true };
    for (const key of ['categoryId', 'locationId', 'branchId'] as const) {
      const value = optionalId(body, key);
      if (value === 'invalid') {
        return { error: 'Invalid value.' };
      }
      if (value !== undefined) {
        input[key] = value;
      }
    }
    const result = bulkUpdate(input);
    if ('error' in result) {
      return result;
    }
    pushAssets(result.ids);
    return {};
  });

  handle(ipcChannels.assetSetMac, 'admin', (body) => {
    const id = positiveId(body.id);
    if (!id) {
      return { error: 'Invalid asset.' };
    }
    const result = attachMac(id, String(body.mac ?? ''), 'manual');
    if ('error' in result) {
      return result;
    }
    pushAssets([result.id], result.removedId ? [result.removedId] : []);
    return {};
  });

  handle(ipcChannels.assetDelete, 'admin', (body) => {
    const ids = idList(body.ids);
    if (ids.length === 0) {
      return { error: 'Select assets to delete.' };
    }
    deleteAssets(ids);
    pushAssets([], ids);
    return {};
  });

  handle(ipcChannels.assetsWindowsIdentity, 'session', () => ({ username: windowsIdentity() }));

  // ---------- refresh online/offline status ----------
  handle(ipcChannels.assetRefreshStatus, 'session', async (body) => {
    const assets = getAssetsByIds(idList(body.ids)).filter((asset) => asset.ipv4);
    if (assets.length === 0) {
      return { error: 'Select at least one asset with an IP address.' };
    }
    const job = startJob('status');
    if (!job) {
      return { error: 'A status refresh is already running.' };
    }
    const state = { done: 0, total: assets.length, active: new Set<number>() };
    const stop = progressTicker('status', state);
    try {
      const online = new Set<number>();
      await mapPool(
        assets,
        48,
        async (asset) => {
          const ping = await pingHost(asset.ipv4!, false);
          if (ping.live) {
            online.add(asset.id);
          }
          state.done += 1;
        },
        job.signal,
      );
      // Hosts that drop ICMP: one nmap pass with TCP probes (skipped if nmap is missing).
      const silent = assets.filter((asset) => !online.has(asset.id));
      if (silent.length > 0 && !job.signal.aborted) {
        const byIp = new Map(silent.map((asset) => [asset.ipv4!, asset.id]));
        try {
          await discoverHostsWithNmap(
            [...byIp.keys()],
            (host) => {
              const id = byIp.get(host.ipv4);
              if (id) {
                online.add(id);
              }
            },
            { signal: job.signal, resolveNames: false },
          );
        } catch {
          /* nmap not installed: ping result stands */
        }
      }
      const checked = job.signal.aborted ? assets.slice(0, state.done) : assets;
      const changed = setStatuses(checked.map((asset) => ({ id: asset.id, online: online.has(asset.id) })));
      pushAssets(changed);
      return { online: online.size, offline: checked.length - online.size, cancelled: job.signal.aborted };
    } finally {
      stop();
      endJob('status', job);
    }
  });

  // ---------- Active Directory scan ----------
  handle(ipcChannels.adScan, 'session', async () => {
    const job = startJob('ad');
    if (!job) {
      return { error: 'An Active Directory scan is already running.' };
    }
    const state = { done: 0, total: 0, active: new Set<number>(), phase: 'Reading Active Directory…' };
    const stop = progressTicker('ad', state);
    try {
      const computers = await listActiveAdComputers(job.signal);
      if ('error' in computers) {
        return computers;
      }
      state.total = computers.length;
      state.phase = 'Collecting details over WinRM…';
      const targetOf = (computer: AdComputer) => computer.dnsHostName ?? computer.name;
      const details = await collectWindowsDetails(computers.map(targetOf), {
        signal: job.signal,
        onChunk: (processed) => {
          state.done = processed;
        },
      });

      state.phase = 'Pinging computers without WinRM…';
      const silent = computers.filter((computer) => computer.ipv4 && !details.has(targetOf(computer).toLowerCase()));
      const pingLive = new Set<string>();
      await mapPool(
        silent,
        48,
        async (computer) => {
          if ((await pingHost(computer.ipv4!, false)).live) {
            pingLive.add(computer.guid);
          }
        },
        job.signal,
      );

      state.phase = 'Saving…';
      const result = applyAdComputers(
        computers.map((computer) => ({
          computer,
          details: details.get(targetOf(computer).toLowerCase()) ?? null,
          pingLive: pingLive.has(computer.guid),
        })),
        subnetMatcher(),
      );
      const wentOffline = job.signal.aborted
        ? []
        : markMissingAdOffline(new Set(computers.map((computer) => computer.guid)));
      pushAssets([...result.touchedIds, ...wentOffline], result.removedIds);
      return {
        found: computers.length,
        online: result.online,
        offline: result.offline,
        unassigned: result.unassigned,
        added: result.added,
        cancelled: job.signal.aborted,
      };
    } finally {
      stop();
      endJob('ad', job);
    }
  });

  // ---------- WinRM accessibility re-check (admin) ----------
  // Uses the signed-in Windows account (Kerberos). Never Invoke-Command by IPv4.
  handle(ipcChannels.assetsCheckAccessibility, 'admin', async (body) => {
    const assets = getAssetsByIds(idList(body.ids)).filter((asset) => asset.ipv4);
    if (assets.length === 0) {
      return { error: 'Select at least one asset with an IP address.' };
    }
    const job = startJob('winrm');
    if (!job) {
      return { error: 'Accessibility check is already running.' };
    }
    const state = { done: 0, total: assets.length, active: new Set(assets.map((asset) => asset.id)) };
    const stop = progressTicker('winrm', state);
    try {
      const nameOf = (asset: (typeof assets)[number]) =>
        [asset.hostname, asset.adName].find((name): name is string => Boolean(name && isSafeComputerName(name))) ??
        null;
      const named = assets.filter((asset) => nameOf(asset));
      let details = await collectWindowsDetails(named.map((asset) => nameOf(asset)!), { signal: job.signal });

      // Not answering: try to start WinRM once, then collect again for those that came up.
      const retry: typeof assets = [];
      for (const asset of named) {
        if (job.signal.aborted || details.has(nameOf(asset)!.toLowerCase())) {
          continue;
        }
        if (await testWinrm(nameOf(asset)!, true)) {
          retry.push(asset);
        }
      }
      if (retry.length > 0 && !job.signal.aborted) {
        const second = await collectWindowsDetails(retry.map((asset) => nameOf(asset)!), { signal: job.signal });
        details = new Map([...details, ...second]);
      }

      const changed: number[] = [];
      const removed: number[] = [];
      for (const asset of assets) {
        if (job.signal.aborted) {
          break;
        }
        const name = nameOf(asset);
        const found = name ? (details.get(name.toLowerCase()) ?? null) : null;
        const result = applyWindowsDetails(asset.id, found);
        if (!found) {
          // No WinRM: MAC only from nmap, which works on this PC's own VLAN.
          const mac = await lookupMacWithNmap(asset.ipv4!);
          if (mac) {
            const attached = attachMac(result.id, mac, 'nmap');
            if (!('error' in attached) && attached.removedId) {
              removed.push(attached.removedId);
            }
          }
        }
        if (result.removedId) {
          removed.push(result.removedId);
        }
        changed.push(result.id);
        state.active.delete(asset.id);
        state.done += 1;
        if (changed.length % 10 === 0) {
          pushAssets(changed.splice(0), removed.splice(0));
        }
      }
      pushAssets(changed, removed);
      return { cancelled: job.signal.aborted };
    } finally {
      stop();
      endJob('winrm', job);
    }
  });
}
