import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { ScanDetail } from '../shared/scan-types';
import type { RunningTask } from '../shared/task-types';
import { FoundHosts } from './scanning/FoundHosts';
import { ScanHistory } from './scanning/ScanHistory';
import { ScanResults } from './scanning/ScanResults';
import type { Scan } from './tasks/use-scan';

type ScanningPanelProps = {
  isAdmin: boolean;
  scan: Scan;
  task: RunningTask | null;
  onOpenAsset: (id: number) => void;
};

export function ScanningPanel({ isAdmin, scan, task, onOpenAsset }: ScanningPanelProps) {
  const [opened, setOpened] = useState<ScanDetail | null>(null);

  const open = async (id: number) => {
    const response = await window.netxscan.getScan(id);
    if (response.ok) {
      setOpened(response.scan);
    } else {
      toast.error(response.error);
    }
  };

  return (
    <Tabs defaultValue="scan">
      <TabsList>
        <TabsTrigger value="scan">Scan</TabsTrigger>
        <TabsTrigger value="history">History</TabsTrigger>
      </TabsList>
      <TabsContent value="scan" className="space-y-4">
        <NewScanCard scan={scan} busy={task !== null} />
        {scan.error ? <p className="text-sm text-destructive">{scan.error}</p> : null}
        {scan.result ? (
          <ScanResults
            isAdmin={isAdmin}
            scan={scan.result}
            onChange={scan.setResult}
            onOpenAsset={onOpenAsset}
          />
        ) : (
          <FoundHosts hosts={scan.hosts} scanning={task?.kind === 'scan'} />
        )}
      </TabsContent>
      <TabsContent value="history" className="space-y-4">
        {opened ? (
          <>
            <Button variant="secondary" size="sm" onClick={() => setOpened(null)}>
              Back to history
            </Button>
            <ScanResults
              isAdmin={isAdmin}
              scan={opened}
              onChange={setOpened}
              onOpenAsset={onOpenAsset}
            />
          </>
        ) : (
          <ScanHistory onOpen={(id) => void open(id)} />
        )}
      </TabsContent>
    </Tabs>
  );
}

function NewScanCard({ scan, busy }: { scan: Scan; busy: boolean }) {
  const [target, setTarget] = useState('');

  useEffect(() => {
    void window.netxscan.getHostSubnet().then((result) => {
      if (result.ok && result.subnet) {
        const { subnet } = result;
        // Keep what the user typed while the subnet was loading.
        setTarget((current) => current || subnet);
      }
    });
  }, []);

  return (
    <Card>
      <CardHeader className="p-4">
        <CardTitle className="text-sm">New scan</CardTitle>
        <CardDescription>
          Quick scan uses ping. Deep scan uses nmap, takes longer and also finds devices that ignore
          ping.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-end gap-3 p-4 pt-0">
        <div className="min-w-[16rem] flex-1 space-y-2">
          <Label htmlFor="scan-target">Network or device to scan</Label>
          <Input
            id="scan-target"
            placeholder="192.168.1.0/24 or 192.168.1.10 - 192.168.1.50"
            value={target}
            onChange={(event) => setTarget(event.target.value)}
          />
        </div>
        <Button disabled={busy} onClick={() => void scan.run(target, 'ping')}>
          Quick scan
        </Button>
        <Button disabled={busy} variant="secondary" onClick={() => void scan.run(target, 'nmap')}>
          Deep scan
        </Button>
      </CardContent>
    </Card>
  );
}
