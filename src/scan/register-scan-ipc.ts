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
import { runTask } from '../tasks/task-runner';
import { sendTaskStatus } from '../tasks/send-task-status';
import { addScanHosts } from '../assets/repository';
import type { ScanHost } from '../shared/asset-types';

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

    const targets = expanded.kind === 'ipv4' ? expanded.ips : [expanded.host];
    let live = 0;
    const addHost = (ipv4: string, hostname: string | null) => {
      live += 1;
      const host: ScanHost = { ipv4, hostname, winrmOk: false, osVersion: null };
      event.sender.send(ipcChannels.scanHostFound, host);
    };

    try {
      const { cancelled } = await runTask(
        {
          kind: 'scan',
          label: `${mode === 'nmap' ? 'Deep' : 'Quick'} scan of ${target.trim()}`,
          // nmap checks the whole target in one go and doesn't report how far it is.
          total: mode === 'nmap' ? null : targets.length,
          onStatus: sendTaskStatus(event.sender),
        },
        async ({ signal, advance }) => {
          if (mode === 'nmap') {
            await discoverHostsWithNmap(nmapTargetSpec(target), signal, (host) =>
              addHost(host.ipv4, host.hostname),
            );
            return;
          }
          await mapPool(targets, 32, async (item) => {
            const ping = await pingHost(item, signal);
            if (ping.live && ping.ipv4) {
              addHost(ping.ipv4, ping.hostname);
            }
            advance();
          });
        },
      );
      return { ok: true, scanned: targets.length, live, cancelled };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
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
