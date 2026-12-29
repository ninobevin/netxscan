import { useEffect, useState } from 'react';
import type { FoundHost, ScanDetail, ScanMode } from '../../shared/scan-types';

/** The last scan and its results. App keeps it, so a scan goes on while other screens are open. */
export function useScan() {
  const [hosts, setHosts] = useState<FoundHost[]>([]);
  const [result, setResult] = useState<ScanDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return window.netxscan.onScanHostFound((host) => {
      setHosts((current) =>
        [...current.filter((item) => item.ipv4 !== host.ipv4), host].sort((a, b) =>
          a.ipv4.localeCompare(b.ipv4, undefined, { numeric: true }),
        ),
      );
    });
  }, []);

  const clear = () => {
    setHosts([]);
    setResult(null);
    setError(null);
  };

  const run = async (target: string, mode: ScanMode) => {
    clear();
    const response = await window.netxscan.runScan(target, mode);
    if (response.ok) {
      setResult(response.scan);
    } else {
      setError(response.error);
    }
  };

  return {
    /** Devices found so far by the running scan. */
    hosts,
    /** The saved scan, once it is done. */
    result,
    setResult,
    error,
    run,
    clear,
  };
}

export type Scan = ReturnType<typeof useScan>;
