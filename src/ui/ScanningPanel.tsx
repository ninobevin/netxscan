import { memo, useState } from 'react';
import { Loader2, Radar, Square, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { AdScanResult, Branch, Category } from '../shared/asset-types';
import { catalogStore, jobStore, resetScan, scanStore } from './store/app-store';
import { useStore } from './store/create-store';
import { ProgressBar, SectionCard, SimpleSelect } from './common/controls';

const NO_BRANCHES: Branch[] = [];
const NO_CATEGORIES: Category[] = [];

// Both roles may scan (see docs/product-context.md roles table).
export function ScanningPanel() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Scanning</h1>
        <p className="text-sm text-muted-foreground">
          1. Scan Active Directory for domain PCs. 2. Scan the network for everything else (cameras, NVRs, printers,
          switches, firewalls).
        </p>
      </div>
      <AdScanCard />
      <NetworkScanCard />
    </div>
  );
}

// ---------- Active Directory ----------

function AdScanCard() {
  const progress = useStore(jobStore, (state) => state.ad);
  const [result, setResult] = useState<Extract<AdScanResult, { ok: true }> | null>(null);
  const running = progress?.running ?? false;

  const run = async () => {
    setResult(null);
    const outcome = await window.netxscan.scanActiveDirectory();
    if (!outcome.ok) {
      toast.error(outcome.error);
      return;
    }
    setResult(outcome);
    toast.success(`Active Directory: ${outcome.found} computer(s), ${outcome.online} online.`);
  };

  return (
    <SectionCard
      title="1. Active Directory computers"
      description="Enabled computer accounts that logged on in the last 30 days. Details (MAC, OS, manufacturer, model, serial) are read over WinRM with your Windows sign-in."
      actions={
        running ? (
          <Button variant="secondary" onClick={() => void window.netxscan.cancelJob('ad')}>
            <Square /> Cancel
          </Button>
        ) : (
          <Button onClick={() => void run()}>
            <Users /> Scan Active Directory
          </Button>
        )
      }
    >
      {running && progress ? (
        <ProgressBar
          done={progress.done}
          total={progress.total}
          label={`${progress.phase ?? 'Working…'}${progress.total ? ` ${progress.done} / ${progress.total}` : ''}`}
        />
      ) : result ? (
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
          {[
            ['Found', result.found],
            ['Online', result.online],
            ['Offline', result.offline],
            ['New in inventory', result.added],
            ['No branch subnet', result.unassigned],
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg bg-muted/60 px-3 py-2">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="text-lg font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-sm text-muted-foreground">
          Results go straight to Inventory. Computers that don&apos;t answer stay there as Offline.
        </p>
      )}
    </SectionCard>
  );
}

// ---------- Network ----------

function NetworkScanCard() {
  const branches = useStore(catalogStore, (catalog) => catalog?.branches ?? NO_BRANCHES);
  const running = useStore(scanStore, (state) => state.running);
  const done = useStore(scanStore, (state) => state.done);
  const total = useStore(scanStore, (state) => state.total);
  const list = useStore(scanStore, (state) => state.list);
  const selected = useStore(scanStore, (state) => state.selected);
  const [scope, setScope] = useState<string>('custom');
  const [target, setTarget] = useState('');
  const [mode, setMode] = useState<'ping' | 'nmap'>('ping');

  const selectable = list.filter((host) => host.inventoryId === null);
  const allSelected = selectable.length > 0 && selectable.every((host) => selected.has(host.ipv4));
  const branchId = scope === 'custom' ? null : Number(scope);

  const runScan = async () => {
    resetScan();
    const result = await window.netxscan.runScan(
      branchId !== null ? { mode, branchId } : { mode, target },
    );
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(
      `${result.cancelled ? 'Scan cancelled' : 'Scan finished'}: ${result.live} live of ${result.scanned} address(es).`,
    );
  };

  const addSelected = async () => {
    const ipv4s = [...selected];
    const result = await window.netxscan.addScanToAssets(ipv4s);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    scanStore.set((state) => ({ ...state, selected: new Set() }));
    toast.success(
      `Added ${result.added}, updated ${result.updated}.${result.pendingMac ? ` ${result.pendingMac} without MAC (pending).` : ''}`,
    );
  };

  const setAll = (on: boolean) =>
    scanStore.set((state) => ({ ...state, selected: on ? new Set(selectable.map((host) => host.ipv4)) : new Set() }));

  return (
    <SectionCard
      title="2. Network devices"
      description="Finds devices that are not in Active Directory. MAC addresses are only visible for devices on this PC's own VLAN; others are saved as MAC pending."
    >
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (!running) {
            void runScan();
          }
        }}
      >
        <SimpleSelect
          id="scan-scope"
          label="Scan"
          value={scope}
          onChange={setScope}
          className="w-[220px]"
          options={[
            { value: 'custom', label: 'Custom target' },
            ...branches.map((branch) => ({
              value: String(branch.id),
              label: `${branch.name} (${branch.subnets.length} subnet${branch.subnets.length === 1 ? '' : 's'})`,
            })),
          ]}
        />
        {scope === 'custom' ? (
          <div className="min-w-[16rem] flex-1 space-y-1">
            <Label htmlFor="scan-target" className="text-xs text-muted-foreground">
              IP, hostname, CIDR or range
            </Label>
            <Input
              id="scan-target"
              placeholder="192.168.1.0/24 or 192.168.1.10 - 192.168.1.50"
              value={target}
              onChange={(event) => setTarget(event.target.value)}
            />
          </div>
        ) : (
          <p className="flex-1 pb-2 text-sm text-muted-foreground">
            {branches
              .find((branch) => branch.id === branchId)
              ?.subnets.map((subnet) => subnet.cidr)
              .join(', ') || 'This branch has no subnets yet.'}
          </p>
        )}
        <SimpleSelect
          id="scan-mode"
          label="Mode"
          value={mode}
          onChange={(value) => setMode(value === 'nmap' ? 'nmap' : 'ping')}
          className="w-[200px]"
          options={[
            { value: 'ping', label: 'Quick (ping)' },
            { value: 'nmap', label: 'Deep (nmap, finds ICMP-silent hosts)' },
          ]}
        />
        {running ? (
          <Button type="button" variant="secondary" onClick={() => void window.netxscan.cancelJob('scan')}>
            <Square /> Cancel
          </Button>
        ) : (
          <Button type="submit" disabled={scope === 'custom' && !target.trim()}>
            <Radar /> Scan
          </Button>
        )}
      </form>

      {running ? (
        <div className="mt-4">
          <ProgressBar done={done} total={mode === 'nmap' ? 0 : total} label={`${list.length} live so far${mode === 'ping' && total ? ` · ${done} / ${total} checked` : ''}`} />
        </div>
      ) : null}

      <div className="mt-4 flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {list.length} live host(s){selected.size ? ` · ${selected.size} selected` : ''}
        </p>
        <Button disabled={selected.size === 0} onClick={() => void addSelected()}>
          Add selected to Inventory
        </Button>
      </div>

      <div className="mt-2 overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <Checkbox
                  checked={allSelected}
                  disabled={selectable.length === 0}
                  onCheckedChange={(value) => setAll(Boolean(value))}
                  aria-label="Select all new hosts"
                />
              </TableHead>
              <TableHead>IP</TableHead>
              <TableHead>Hostname</TableHead>
              <TableHead>MAC</TableHead>
              <TableHead>Vendor</TableHead>
              <TableHead>Suggested type</TableHead>
              <TableHead>Branch</TableHead>
              <TableHead>Inventory</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="py-8 text-center text-muted-foreground">
                  {running ? (
                    <span className="inline-flex items-center gap-2">
                      <Loader2 className="h-4 w-4 animate-spin" /> Scanning…
                    </span>
                  ) : (
                    'No live hosts yet. Run a scan to populate this list.'
                  )}
                </TableCell>
              </TableRow>
            ) : (
              list.map((host) => <ScanRow key={host.ipv4} ipv4={host.ipv4} />)
            )}
          </TableBody>
        </Table>
      </div>
    </SectionCard>
  );
}

const ScanRow = memo(function ScanRow({ ipv4 }: { ipv4: string }) {
  const host = useStore(scanStore, (state) => state.hosts.get(ipv4));
  const checked = useStore(scanStore, (state) => state.selected.has(ipv4));
  const categories = useStore(catalogStore, (catalog) => catalog?.categories ?? NO_CATEGORIES);
  const branches = useStore(catalogStore, (catalog) => catalog?.branches ?? NO_BRANCHES);
  if (!host) {
    return null;
  }
  const known = host.inventoryId !== null;
  const suggestion = categories.find((category) => category.id === host.suggestedCategoryId)?.name;
  const branch = branches.find((item) => item.id === host.branchId)?.name;
  return (
    <TableRow>
      <TableCell>
        <Checkbox
          checked={checked}
          disabled={known}
          onCheckedChange={(value) =>
            scanStore.set((state) => {
              const next = new Set(state.selected);
              if (value) {
                next.add(ipv4);
              } else {
                next.delete(ipv4);
              }
              return { ...state, selected: next };
            })
          }
          aria-label={`Select ${ipv4}`}
        />
      </TableCell>
      <TableCell className="font-mono text-xs">{host.ipv4}</TableCell>
      <TableCell>{host.hostname ?? '—'}</TableCell>
      <TableCell className="font-mono text-xs">
        {host.mac ? (
          <>
            {host.mac}
            {host.macRandomized ? <span className="ml-1 text-amber-700" title="Randomised MAC">*</span> : null}
          </>
        ) : (
          <Badge variant="outline">pending</Badge>
        )}
      </TableCell>
      <TableCell className="max-w-[180px] truncate" title={host.vendor ?? undefined}>
        {host.vendor ?? '—'}
      </TableCell>
      <TableCell title={host.suggestionReason ?? undefined}>{suggestion ?? '—'}</TableCell>
      <TableCell>{branch ?? <span className="text-muted-foreground">Unassigned</span>}</TableCell>
      <TableCell>
        {host.inventorySource === 'ad' ? (
          <Badge>AD</Badge>
        ) : known ? (
          <Badge variant="secondary">In inventory</Badge>
        ) : (
          <Badge variant="outline">New</Badge>
        )}
      </TableCell>
    </TableRow>
  );
});
