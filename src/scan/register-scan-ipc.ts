import { ipcMain } from 'electron';
import { ipcChannels } from '../shared/ipc-channels';
import { requireAppSession } from '../auth/session';
import { errorMessage } from '../ipc/error-message';
import { expandScanTarget } from './expand-targets';
import { getHostSubnet } from './host-subnet';
import { pingHost } from './ping-host';
import { readArpTable } from './arp-table';
import { mapPool } from './pool';
import { discoverHostsWithNmap, nmapTargetSpec } from './nmap-discover';
import { addScanHosts } from '../assets/repository';
import type { ScanHost } from '../shared/asset-types';

let scanning = false;

export function registerScanIpc(): void {
  ipcMain.handle(ipcChannels.scanHostSubnet, async () => {
    try {
      requireAppSession();
      return { ok: true, subnet: await getHostSubnet() };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });

  ipcMain.handle(ipcChannels.scanRun, async (event, payload: unknown) => {
    try {
      requireAppSession();
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
    if (scanning) {
      return { ok: false, error: 'A scan is already running.' };
    }

    const target =
      payload && typeof payload === 'object'
        ? String((payload as { target?: unknown }).target ?? '')
        : '';
    const modeRaw =
      payload && typeof payload === 'object'
        ? (payload as { mode?: unknown }).mode
        : 'ping';
    const mode = modeRaw === 'nmap' ? 'nmap' : 'ping';
    const expanded = expandScanTarget(target);
    if ('error' in expanded) {
      return { ok: false, error: expanded.error };
    }

    scanning = true;
    let live = 0;
    try {
      const jobs =
        expanded.kind === 'ipv4'
          ? expanded.ips
          : [expanded.host];

      if (mode === 'nmap') {
        const result = await discoverHostsWithNmap(
          nmapTargetSpec(target),
          (found) => {
            const host: ScanHost = {
              ipv4: found.ipv4,
              hostname: found.hostname,
              winrmOk: false,
              osVersion: null,
            };
            event.sender.send(ipcChannels.scanHostFound, host);
          },
        );
        live = result.live;
        return { ok: true, scanned: jobs.length, live };
      }

      await mapPool(jobs, 32, async (job) => {
        const ping = await pingHost(job);
        if (!ping.live || !ping.ipv4) {
          return;
        }
        live += 1;
        const host: ScanHost = {
          ipv4: ping.ipv4,
          hostname: ping.hostname,
          winrmOk: false,
          osVersion: null,
        };
        event.sender.send(ipcChannels.scanHostFound, host);
      });

      return { ok: true, scanned: jobs.length, live };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    } finally {
      scanning = false;
    }
  });

  ipcMain.handle(ipcChannels.scanAddToAssets, async (_event, payload: unknown) => {
    try {
      requireAppSession();
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
    if (!payload || typeof payload !== 'object' || !Array.isArray((payload as { hosts?: unknown }).hosts)) {
      return { ok: false, error: 'Select at least one host.' };
    }

    const hosts: ScanHost[] = [];
    for (const item of (payload as { hosts: unknown[] }).hosts) {
      if (!item || typeof item !== 'object') {
        continue;
      }
      const row = item as Partial<ScanHost>;
      const ipv4 = String(row.ipv4 ?? '');
      if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(ipv4)) {
        continue;
      }
      hosts.push({
        ipv4,
        hostname: row.hostname ? String(row.hostname) : null,
        winrmOk: false,
        osVersion: null,
      });
    }

    if (hosts.length === 0) {
      return { ok: false, error: 'Select at least one host.' };
    }

    const result = addScanHosts(hosts, await readArpTable());
    return { ok: true, ...result };
  });
}
