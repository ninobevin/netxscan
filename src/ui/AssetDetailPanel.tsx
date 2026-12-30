import { useEffect, useState } from 'react';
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
import type { Asset } from '../shared/asset-types';
import type { DeviceCompliance } from '../shared/compliance-types';
import { DeviceHistoryCard, DeviceScoreCard } from './assessments/DeviceComplianceCards';
import { deviceLabel, formatDateTime } from './assessments/format';
import { DeviceIdentityCard } from './inventory/DeviceIdentityCard';
import { domainLabel } from './inventory/DomainSelect';
import { SeverityBadge } from './SeverityBadge';

type AssetDetailPanelProps = {
  assetId: number;
  isAdmin: boolean;
  onBack: () => void;
  onOpenScripts: (controlCode: string) => void;
};

type DeviceData = {
  asset: Asset;
  findings: AdhicsFinding[];
  compliance: DeviceCompliance;
};

export function AssetDetailPanel({
  assetId,
  isAdmin,
  onBack,
  onOpenScripts,
}: AssetDetailPanelProps) {
  const [data, setData] = useState<DeviceData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const [assets, findings, compliance] = await Promise.all([
        window.netxscan.listAssets(),
        window.netxscan.listFindings(),
        window.netxscan.getDeviceCompliance(assetId),
      ]);
      if (!assets.ok) {
        setError(assets.error);
        return;
      }
      if (!findings.ok) {
        setError(findings.error);
        return;
      }
      const asset = assets.assets.find((item) => item.id === assetId);
      if (!asset) {
        setError('This device is no longer in the inventory.');
      } else if (!compliance.ok) {
        setError(compliance.error);
      } else {
        setData({
          asset,
          findings: findings.findings.filter((item) => item.assetId === assetId),
          compliance: compliance.device,
        });
      }
    })();
  }, [assetId]);

  return (
    <div className="space-y-4">
      <Button variant="secondary" size="sm" onClick={onBack}>
        Back
      </Button>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {!data && !error ? <Skeleton className="h-64 w-full" /> : null}
      {data ? (
        <>
          <DeviceCard asset={data.asset} />
          <DeviceIdentityCard
            asset={data.asset}
            isAdmin={isAdmin}
            onChange={(asset) => setData({ ...data, asset })}
          />
          <DeviceScoreCard assetId={data.asset.id} current={data.compliance.current} />
          <FindingsCard findings={data.findings} onOpenScripts={onOpenScripts} />
          <DeviceHistoryCard assessments={data.compliance.assessments} />
        </>
      ) : null}
    </div>
  );
}

function DeviceCard({ asset }: { asset: Asset }) {
  return (
    <Card>
      <CardHeader className="p-4">
        <CardTitle className="text-lg">{deviceLabel(asset)}</CardTitle>
        <CardDescription>Last IP address: {asset.ipv4}</CardDescription>
      </CardHeader>
      <CardContent className="p-4 pt-0">
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <Field label="Device type" value={asset.categoryName} />
          <Field label="Location" value={asset.locationName} />
          <Field label="OS version" value={asset.osVersion} />
          <Field label="Hostname" value={asset.hostname} />
          <Field label="WinRM" value={asset.winrmOk ? 'Available' : 'Not available'} />
          <Field label="In the domain" value={domainLabel(asset.inDomain)} />
          <Field
            label="Last seen in a scan"
            value={asset.lastSeenAt ? formatDateTime(asset.lastSeenAt) : null}
          />
        </dl>
      </CardContent>
    </Card>
  );
}

type FindingsCardProps = {
  findings: AdhicsFinding[];
  onOpenScripts: (controlCode: string) => void;
};

function FindingsCard({ findings, onOpenScripts }: FindingsCardProps) {
  return (
    <Card>
      <CardHeader className="p-4">
        <CardTitle className="text-sm">Findings</CardTitle>
      </CardHeader>
      {findings.length === 0 ? (
        <CardContent className="p-4 pt-0 text-sm text-muted-foreground">
          No findings on this device.
        </CardContent>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Severity</TableHead>
              <TableHead>Finding</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>
                <span className="sr-only">Script</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {findings.map((finding) => (
              <TableRow key={finding.id}>
                <TableCell>
                  <SeverityBadge severity={finding.severity} />
                </TableCell>
                <TableCell>
                  <div>{finding.title}</div>
                  <div className="text-xs text-muted-foreground">{finding.controlCode}</div>
                </TableCell>
                <TableCell>{finding.status}</TableCell>
                <TableCell className="text-right">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onOpenScripts(finding.controlCode)}
                  >
                    Open script
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Card>
  );
}

function Field({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1">{value?.trim() || '—'}</dd>
    </div>
  );
}
