import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { RunningTask } from '../shared/task-types';
import { showSaveSuccess } from './show-save-success';
import type { Scan, ScanMode } from './tasks/use-scan';

type ScanningPanelProps = {
  scan: Scan;
  task: RunningTask | null;
};

export function ScanningPanel({ scan, task }: ScanningPanelProps) {
  const { hosts, message, setMessage } = scan;
  const [target, setTarget] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState(false);
  const scanning = task?.kind === 'scan';

  useEffect(() => {
    void window.netxscan.getHostSubnet().then((result) => {
      if (result.ok && result.subnet) {
        const { subnet } = result;
        // Keep what the user typed while the subnet was loading.
        setTarget((current) => current || subnet);
      }
    });
  }, []);

  const toggle = (ipv4: string, on: boolean) => {
    setSelected((current) => {
      const next = new Set(current);
      if (on) {
        next.add(ipv4);
      } else {
        next.delete(ipv4);
      }
      return next;
    });
  };

  const allSelected = hosts.length > 0 && selected.size === hosts.length;

  const runScan = (mode: ScanMode) => {
    setSelected(new Set());
    void scan.run(target, mode);
  };

  const addSelected = async () => {
    const chosen = hosts.filter((host) => selected.has(host.ipv4));
    if (chosen.length === 0) {
      setMessage('Select at least one live host.');
      return;
    }
    setAdding(true);
    const result = await window.netxscan.addScanToAssets(chosen);
    setAdding(false);
    if (!result.ok) {
      setMessage(result.error);
      return;
    }
    setMessage(`Added ${result.added}; skipped ${result.skipped} already saved.`);
    showSaveSuccess();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[16rem] flex-1 space-y-2">
          <Label htmlFor="scan-target">Target</Label>
          <Input
            id="scan-target"
            placeholder="192.168.1.0/24 or 192.168.1.10 - 192.168.1.50"
            value={target}
            onChange={(event) => setTarget(event.target.value)}
          />
        </div>
        <Button disabled={Boolean(task)} onClick={() => runScan('ping')}>
          Quick scan
        </Button>
        <Button disabled={Boolean(task)} variant="secondary" onClick={() => runScan('nmap')}>
          Deep scan
        </Button>
        <Button
          variant="secondary"
          disabled={scanning || adding || selected.size === 0}
          onClick={() => void addSelected()}
        >
          Add to Inventory
        </Button>
      </div>
      {message ? <p className="text-sm text-muted-foreground">{message}</p> : null}
      <div className="rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <Checkbox
                  checked={allSelected}
                  onCheckedChange={(value) => {
                    if (value) {
                      setSelected(new Set(hosts.map((host) => host.ipv4)));
                    } else {
                      setSelected(new Set());
                    }
                  }}
                  aria-label="Select all live hosts"
                />
              </TableHead>
              <TableHead>IP</TableHead>
              <TableHead>Hostname</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {hosts.length === 0 ? (
              <TableRow>
                <TableCell className="py-8 text-center text-muted-foreground" colSpan={3}>
                  {scanning ? 'Scanning…' : 'No live hosts yet. Run a scan to populate this list.'}
                </TableCell>
              </TableRow>
            ) : (
              hosts.map((host) => (
                <TableRow key={host.ipv4}>
                  <TableCell>
                    <Checkbox
                      checked={selected.has(host.ipv4)}
                      onCheckedChange={(value) => toggle(host.ipv4, Boolean(value))}
                      aria-label={`Select ${host.ipv4}`}
                    />
                  </TableCell>
                  <TableCell className="font-mono">{host.ipv4}</TableCell>
                  <TableCell>{host.hostname ?? host.ipv4}</TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
