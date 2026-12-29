import { useEffect, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { AdhicsFinding } from '../shared/adhics-types';
import type { CurrentResult } from '../shared/assessment-types';
import type { Asset } from '../shared/asset-types';
import { deviceLabel } from './assessments/format';
import { SeverityBadge } from './SeverityBadge';

const RECENT_FINDING_COUNT = 5;

type DashboardPanelProps = {
  onOpenAsset: (id: number) => void;
  onOpenFindings: () => void;
};

type DashboardData = {
  assets: Asset[];
  findings: AdhicsFinding[];
  results: CurrentResult[];
};

/** Share of current results that are Pass, or a dash when nothing has been assessed. */
function passRate(results: CurrentResult[]): string {
  if (results.length === 0) {
    return '—';
  }
  const passed = results.filter((item) => item.result === 'pass').length;
  return `${Math.round((passed / results.length) * 100)}%`;
}

function devicesWithOpenFindings(assets: Asset[], open: AdhicsFinding[]) {
  return assets
    .map((asset) => ({
      asset,
      openCount: open.filter((finding) => finding.assetId === asset.id).length,
    }))
    .filter((item) => item.openCount > 0)
    .sort((a, b) => b.openCount - a.openCount);
}

export function DashboardPanel({ onOpenAsset, onOpenFindings }: DashboardPanelProps) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const [assets, findings, current] = await Promise.all([
        window.netxscan.listAssets(),
        window.netxscan.listFindings(),
        window.netxscan.listCurrentResults(),
      ]);
      if (!assets.ok) {
        setError(assets.error);
      } else if (!findings.ok) {
        setError(findings.error);
      } else if (!current.ok) {
        setError(current.error);
      } else {
        setData({
          assets: assets.assets,
          findings: findings.findings,
          results: current.results,
        });
      }
    })();
  }, []);

  if (error) {
    return <p className="text-sm text-destructive">{error}</p>;
  }
  if (!data) {
    return <Skeleton className="h-64 w-full" />;
  }

  const open = data.findings.filter((finding) => finding.status === 'open');
  const critical = open.filter((finding) => finding.severity === 'critical');
  const recent = [...open]
    .sort((a, b) => b.openedAt.localeCompare(a.openedAt))
    .slice(0, RECENT_FINDING_COUNT);
  const attention = devicesWithOpenFindings(data.assets, open);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Devices" value={String(data.assets.length)} />
        <Kpi label="Open findings" value={String(open.length)} />
        <Kpi label="Critical findings" value={String(critical.length)} />
        <Kpi label="Checks passed" value={passRate(data.results)} />
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0 p-4">
            <CardTitle className="text-sm">Recent open findings</CardTitle>
            <Button variant="secondary" size="sm" onClick={onOpenFindings}>
              View all
            </Button>
          </CardHeader>
          {recent.length === 0 ? (
            <EmptyText>No open findings. A failed check opens one when an assessment is finished.</EmptyText>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Severity</TableHead>
                  <TableHead>Finding</TableHead>
                  <TableHead>Device</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recent.map((finding) => (
                  <TableRow key={finding.id}>
                    <TableCell>
                      <SeverityBadge severity={finding.severity} />
                    </TableCell>
                    <TableCell>
                      <div>{finding.title}</div>
                      <div className="text-xs text-muted-foreground">{finding.controlCode}</div>
                    </TableCell>
                    <TableCell>
                      <Button
                        variant="link"
                        className="h-auto p-0"
                        onClick={() => onOpenAsset(finding.assetId)}
                      >
                        {finding.hostname?.trim() || finding.ipv4}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>
        <Card>
          <CardHeader className="p-4">
            <CardTitle className="text-sm">Devices needing attention</CardTitle>
          </CardHeader>
          {attention.length === 0 ? (
            <EmptyText>
              {data.assets.length === 0
                ? 'No devices yet. Run a scan and add devices to the inventory.'
                : 'No devices have open findings.'}
            </EmptyText>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Device</TableHead>
                  <TableHead>Open findings</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {attention.map(({ asset, openCount }) => (
                  <TableRow key={asset.id}>
                    <TableCell>
                      <Button
                        variant="link"
                        className="h-auto p-0"
                        onClick={() => onOpenAsset(asset.id)}
                      >
                        {deviceLabel(asset)}
                      </Button>
                      <div className="text-xs text-muted-foreground">{asset.ipv4}</div>
                    </TableCell>
                    <TableCell>{openCount}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>
      </div>
    </div>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <CardHeader className="p-4">
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-2xl">{value}</CardTitle>
      </CardHeader>
    </Card>
  );
}

function EmptyText({ children }: { children: ReactNode }) {
  return <CardContent className="p-4 pt-0 text-sm text-muted-foreground">{children}</CardContent>;
}
