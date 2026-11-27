import { ipcMain } from 'electron';
import { ipcChannels } from '../shared/ipc-channels';
import { requireAppSession } from '../auth/session';
import { errorMessage } from '../ipc/error-message';
import { broadcast } from '../ipc/broadcast';
import { expandScanTarget } from './expand-targets';
import { pingHost } from './ping-host';
import { mapPool } from './pool';
import { discoverHostsWithNmap, nmapTargetSpec } from './nmap-discover';
import { readArpTable } from './arp-table';
import { cancelJob, endJob, startJob } from './jobs';
import { listBranches, subnetMatcher, type SubnetMatcher } from '../assets/catalog';
import {
  getAssetsByIds,
  identify,
  matchInventory,
  reconcileScan,
  type SeenHost,
} from '../assets/repository';
import { normalizeMac } from '../identify/mac';
import type { JobKind, MacSource, ScanHost, ScanProgress } from '../shared/asset-types';

const PROGRESS_INTERVAL_MS = 150;
const PING_CONCURRENCY = 48;

type Found = { ipv4: string; hostname: string | null; mac: string | null; macSource: MacSource | null; ttl: number | null };

/** Results of the most recent scan, kept in main so "Add to Inventory" never trusts renderer data. */
let lastScan = new Map<string, Found>();

function toScanHost(found: Found, matcher: SubnetMatcher): ScanHost {
  const identity = identify(found.mac, found.hostname, found.ttl);
  const match = matchInventory(found);
  return {
    ipv4: found.ipv4,
    hostname: found.hostname,
    mac: found.mac,
    macSource: found.macSource,
    macRandomized: identity.macRandomized,
    vendor: identity.vendor,
    ttl: found.ttl,
    suggestedCategoryId: identity.suggestedCategoryId,
    suggestionReason: identity.suggestionReason,
    branchId: matcher(found.ipv4)?.branchId ?? null,
    inventoryId: match?.id ?? null,
    inventorySource: match?.source ?? null,
  };
}

function toSeen(found: Found): SeenHost {
  return { ipv4: found.ipv4, hostname: found.hostname, mac: found.mac, macSource: found.macSource, ttl: found.ttl };
}

function pushAssetChanges(touchedIds: number[], removedIds: number[]): void {
  if (touchedIds.length > 0 || removedIds.length > 0) {
    broadcast(ipcChannels.assetsChanged, { upserted: getAssetsByIds(touchedIds), removedIds });
  }
}

type ScanPlan = { ips: string[]; nmapTargets: string[]; scannedIps: Set<string> | null } | { error: string };

function planScan(payload: Record<string, unknown>): ScanPlan {
  const branchId = Number(payload.branchId);
  if (payload.branchId !== undefined && payload.branchId !== null) {
    const branch = listBranches().find((item) => item.id === branchId);
    if (!branch) {
      return { error: 'Branch not found.' };
    }
    if (branch.subnets.length === 0) {
      return { error: `${branch.name} has no subnets yet. Add them under Branches & Locations.` };
    }
    const ips = new Set<string>();
    for (const subnet of branch.subnets) {
      const expanded = expandScanTarget(subnet.cidr);
      if ('error' in expanded) {
        return { error: `${subnet.cidr}: ${expanded.error}` };
      }
      if (expanded.kind === 'ipv4') {
        expanded.ips.forEach((ip) => ips.add(ip));
      }
    }
    return { ips: [...ips], nmapTargets: branch.subnets.map((subnet) => subnet.cidr), scannedIps: ips };
  }
  const target = String(payload.target ?? '');
  const expanded = expandScanTarget(target);
  if ('error' in expanded) {
    return { error: expanded.error };
  }
  if (expanded.kind === 'hostname') {
    return { ips: [expanded.host], nmapTargets: [expanded.host], scannedIps: null };
  }
  return { ips: expanded.ips, nmapTargets: [nmapTargetSpec(target)], scannedIps: new Set(expanded.ips) };
}

export function registerScanIpc(): void {
  ipcMain.handle(ipcChannels.jobCancel, (_event, payload: unknown) => {
    try {
      requireAppSession();
      const job = (payload as { job?: unknown } | null)?.job;
      if (job !== 'scan' && job !== 'status' && job !== 'winrm' && job !== 'ad') {
        return { ok: false, error: 'Unknown job.' };
      }
      cancelJob(job as JobKind);
      return { ok: true };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });

  ipcMain.handle(ipcChannels.scanRun, async (_event, payload: unknown) => {
    try {
      requireAppSession();
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
    const body = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
    const mode = body.mode === 'nmap' ? 'nmap' : 'ping';
    const plan = planScan(body);
    if ('error' in plan) {
      return { ok: false, error: plan.error };
    }
    const job = startJob('scan');
    if (!job) {
      return { ok: false, error: 'A scan is already running.' };
    }

    const matcher = subnetMatcher();
    const found = new Map<string, Found>();
    const pendingHosts = new Map<string, ScanHost>();
    const total = plan.ips.length;
    let done = 0;
    let dirty = true;
    lastScan = found;

    const sendProgress = (running: boolean) => {
      const progress: ScanProgress = { running, done, total, hosts: [...pendingHosts.values()] };
      pendingHosts.clear();
      dirty = false;
      broadcast(ipcChannels.scanProgress, progress);
    };
    const record = (item: Found) => {
      found.set(item.ipv4, item);
      pendingHosts.set(item.ipv4, toScanHost(item, matcher));
      dirty = true;
    };
    sendProgress(true);
    const ticker = setInterval(() => {
      if (dirty) {
        sendProgress(true);
      }
    }, PROGRESS_INTERVAL_MS);

    try {
      if (mode === 'nmap') {
        await discoverHostsWithNmap(
          plan.nmapTargets,
          (host) => {
            const mac = normalizeMac(host.mac);
            // nmap reports only live hosts, so `done` stays 0 (indeterminate) until it exits.
            record({ ipv4: host.ipv4, hostname: host.hostname, mac, macSource: mac ? 'nmap' : null, ttl: null });
          },
          { signal: job.signal },
        );
        done = job.signal.aborted ? done : total;
      } else {
        await mapPool(
          plan.ips,
          PING_CONCURRENCY,
          async (ip) => {
            const ping = await pingHost(ip);
            done += 1;
            dirty = true;
            if (ping.live && ping.ipv4) {
              record({ ipv4: ping.ipv4, hostname: ping.hostname, mac: null, macSource: null, ttl: ping.ttl });
            }
          },
          job.signal,
        );
      }

      // MACs for hosts on the PC's own VLAN(s); routed subnets stay "MAC pending".
      const arp = await readArpTable();
      for (const item of found.values()) {
        const mac = item.mac ?? arp.get(item.ipv4) ?? null;
        if (mac !== item.mac) {
          record({ ...item, mac, macSource: 'arp' });
        }
      }

      const cancelled = job.signal.aborted;
      const result = reconcileScan([...found.values()].map(toSeen), {
        addNew: false,
        scannedIps: cancelled ? null : plan.scannedIps,
        matcher,
      });
      pushAssetChanges(result.touchedIds, result.removedIds);
      // Re-send every host so inventory badges reflect the reconciliation.
      for (const item of found.values()) {
        pendingHosts.set(item.ipv4, toScanHost(item, matcher));
      }
      return { ok: true, scanned: total, live: found.size, cancelled };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    } finally {
      clearInterval(ticker);
      sendProgress(false);
      endJob('scan', job);
    }
  });

  ipcMain.handle(ipcChannels.scanAddToAssets, (_event, payload: unknown) => {
    try {
      requireAppSession();
      const raw = (payload as { ipv4s?: unknown } | null)?.ipv4s;
      if (!Array.isArray(raw)) {
        return { ok: false, error: 'Select at least one host.' };
      }
      const chosen = raw
        .map((ip) => lastScan.get(String(ip)))
        .filter((item): item is Found => item !== undefined);
      if (chosen.length === 0) {
        return { ok: false, error: 'Select at least one host from the latest scan.' };
      }
      const matcher = subnetMatcher();
      const result = reconcileScan(chosen.map(toSeen), { addNew: true, scannedIps: null, matcher });
      pushAssetChanges(result.touchedIds, result.removedIds);
      broadcast(ipcChannels.scanProgress, {
        running: false,
        done: 0,
        total: 0,
        hosts: chosen.map((item) => toScanHost(item, matcher)),
      } satisfies ScanProgress);
      const pendingMac = chosen.filter((item) => !item.mac).length;
      return {
        ok: true,
        added: result.added,
        updated: Math.max(0, chosen.length - result.added),
        pendingMac,
      };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });
}
