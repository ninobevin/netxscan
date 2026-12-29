import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { SCAN_MODE_LABELS, type ScanSummary } from '../../shared/scan-types';
import { formatDateTime } from '../assessments/format';

export function ScanHistory({ onOpen }: { onOpen: (id: number) => void }) {
  const [scans, setScans] = useState<ScanSummary[]>([]);

  useEffect(() => {
    void window.netxscan.listScans().then((response) => {
      if (response.ok) {
        setScans(response.scans);
      } else {
        toast.error(response.error);
      }
    });
  }, []);

  return (
    <Card>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Date</TableHead>
            <TableHead>Scanned</TableHead>
            <TableHead>Answered</TableHead>
            <TableHead>Not in inventory</TableHead>
            <TableHead>Did not answer</TableHead>
            <TableHead>
              <span className="sr-only">Open</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {scans.length === 0 ? (
            <TableRow>
              <TableCell className="py-8 text-center text-muted-foreground" colSpan={6}>
                No scans yet. Every scan you run is saved here.
              </TableCell>
            </TableRow>
          ) : null}
          {scans.map((scan) => (
            <TableRow key={scan.id}>
              <TableCell>
                {formatDateTime(scan.startedAt)}
                <div className="text-xs text-muted-foreground">by {scan.startedBy}</div>
              </TableCell>
              <TableCell>
                <span className="font-mono">{scan.target}</span>
                <div className="text-xs text-muted-foreground">{SCAN_MODE_LABELS[scan.mode]}</div>
              </TableCell>
              <TableCell>{scan.found}</TableCell>
              <TableCell>{scan.notInInventory}</TableCell>
              <TableCell>
                {scan.cancelled ? <Badge variant="outline">Cancelled</Badge> : scan.noAnswer}
              </TableCell>
              <TableCell className="text-right">
                <Button size="sm" variant="outline" onClick={() => onOpen(scan.id)}>
                  View
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}
