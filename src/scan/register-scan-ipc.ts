import { ipcMain, type IpcMainInvokeEvent } from 'electron';
import { requireAppSession } from '../auth/session';
import { errorMessage } from '../ipc/error-message';
import { asBody, asNumber, asString } from '../ipc/payload';
import { ipcChannels } from '../shared/ipc-channels';
import {
  SCAN_MODE_LABELS,
  type FoundHost,
  type ScanHost,
  type ScanMode,
} from '../shared/scan-types';
import { sendTaskStatus } from '../tasks/send-task-status';
import { runTask, type TaskContext } from '../tasks/task-runner';
import { readArpTable } from './arp-table';
import { expandScanTarget, type ScanTarget } from './expand-targets';
import { getHostSubnet } from './host-subnet';
import { discoverHostsWithNmap, nmapTargetSpec } from './nmap-discover';
import { pingHost } from './ping-host';
import { mapPool } from './pool';
import { addScannedDevices, getScan, listScans, saveScan } from './repository';

const PINGS_AT_ONCE = 32;

function requireScanId(value: unknown): number {
  const id = asNumber(value);
  if (!id) {
    throw new Error('Scan not found.');
  }
  return id;
}

async function pingAll(
  addresses: ScanTarget,
  { signal, advance }: TaskContext,
  onHost: (host: FoundHost) => void,
): Promise<void> {
  const targets = addresses.kind === 'ipv4' ? addresses.ips : [addresses.host];
  await mapPool(targets, PINGS_AT_ONCE, async (target) => {
    const { live, ipv4, hostname } = await pingHost(target, signal);
    if (live && ipv4) {
      onHost({ ipv4, hostname });
    }
    advance();
  });
}

/** Scans the target, saves the scan, and returns its id. Each host is sent when it answers. */
async function runScan(
  { sender }: IpcMainInvokeEvent,
  target: string,
  mode: ScanMode,
  startedBy: string,
): Promise<number> {
  const addresses = expandScanTarget(target);
  if ('error' in addresses) {
    throw new Error(addresses.error);
  }
  const startedAt = new Date().toISOString();
  const found = new Map<string, FoundHost>();
  const onHost = (host: FoundHost) => {
    found.set(host.ipv4, host);
    sender.send(ipcChannels.scanHostFound, host);
  };

  const { cancelled } = await runTask(
    {
      kind: 'scan',
      label: `${SCAN_MODE_LABELS[mode]} of ${target}`,
      // nmap checks the whole target in one go and doesn't report how far it is.
      total: mode === 'nmap' ? null : addresses.kind === 'ipv4' ? addresses.ips.length : 1,
      onStatus: sendTaskStatus(sender),
    },
    (task) =>
      mode === 'nmap'
        ? discoverHostsWithNmap(nmapTargetSpec(target), task.signal, onHost)
        : pingAll(addresses, task, onHost),
  );

  // Read right after the scan, while this computer still remembers who answered.
  const macAddresses = await readArpTable();
  const hosts = [...found.values()].map((host): ScanHost => ({
    ...host,
    macAddress: macAddresses.get(host.ipv4) ?? null,
  }));
  return saveScan({ target, addresses, mode, startedBy, startedAt, cancelled, hosts });
}

/** Registers a handler that returns `{ ok: true, ... }`, or `{ ok: false, error }` if it throws. */
function handle(
  channel: string,
  action: (payload: Record<string, unknown>, event: IpcMainInvokeEvent) => object | Promise<object>,
): void {
  ipcMain.handle(channel, async (event, payload: unknown) => {
    try {
      return { ok: true, ...(await action(asBody(payload), event)) };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });
}

export function registerScanIpc(): void {
  handle(ipcChannels.scanHostSubnet, async () => {
    requireAppSession();
    return { subnet: await getHostSubnet() };
  });

  handle(ipcChannels.scanRun, async (input, event) => {
    const { username } = requireAppSession();
    const mode = input.mode === 'nmap' ? 'nmap' : 'ping';
    const scanId = await runScan(event, asString(input.target).trim(), mode, username);
    return { scan: getScan(scanId) };
  });

  handle(ipcChannels.scanList, () => {
    requireAppSession();
    return { scans: listScans() };
  });

  handle(ipcChannels.scanGet, (input) => {
    requireAppSession();
    return { scan: getScan(requireScanId(input.id), asNumber(input.compareWithId)) };
  });

  handle(ipcChannels.scanAddToAssets, (input) => {
    requireAppSession();
    const ipv4s = Array.isArray(input.ipv4s) ? input.ipv4s.map(asString) : [];
    return addScannedDevices(requireScanId(input.scanId), ipv4s);
  });
}
