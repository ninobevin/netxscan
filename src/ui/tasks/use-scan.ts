import { useEffect, useState } from 'react';
import type { ScanHost } from '../../shared/asset-types';

export type ScanMode = 'ping' | 'nmap';

/** The last scan and its results. App keeps it, so a scan goes on while other screens are open. */
export function useScan() {
  const [hosts, setHosts] = useState<ScanHost[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    return window.netxscan.onScanHostFound((host) => {
      setHosts((current) => {
        if (current.some((item) => item.ipv4 === host.ipv4)) {
          return current;
        }
        return [...current, host].sort((a, b) => a.ipv4.localeCompare(b.ipv4));
      });
    });
  }, []);

  const clear = () => {
    setHosts([]);
    setMessage(null);
  };

  const run = async (target: string, mode: ScanMode) => {
    clear();
    const result = await window.netxscan.runScan(target, mode);
    if (!result.ok) {
      setMessage(result.error);
    } else if (result.cancelled) {
      setMessage(`Scan cancelled. Live devices found before that: ${result.live}.`);
    } else {
      const kind = mode === 'nmap' ? 'Deep (nmap)' : 'Quick (ping)';
      setMessage(`${kind}: scanned ${result.scanned} target(s); ${result.live} live.`);
    }
  };

  return { hosts, message, setMessage, run, clear };
}

export type Scan = ReturnType<typeof useScan>;
