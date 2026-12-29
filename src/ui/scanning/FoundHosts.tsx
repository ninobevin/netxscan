import { Card } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { FoundHost } from '../../shared/scan-types';

type FoundHostsProps = {
  hosts: FoundHost[];
  scanning: boolean;
};

/** The devices found so far, shown until the scan is done. */
export function FoundHosts({ hosts, scanning }: FoundHostsProps) {
  return (
    <Card>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>IP address</TableHead>
            <TableHead>Hostname</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {hosts.length === 0 ? (
            <TableRow>
              <TableCell className="py-8 text-center text-muted-foreground" colSpan={2}>
                {scanning ? 'Scanning…' : 'Run a scan to see which devices answer.'}
              </TableCell>
            </TableRow>
          ) : null}
          {hosts.map((host) => (
            <TableRow key={host.ipv4}>
              <TableCell className="font-mono">{host.ipv4}</TableCell>
              <TableCell>{host.hostname ?? '—'}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}
