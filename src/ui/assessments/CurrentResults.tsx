import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { CurrentResult, ResultHistoryEntry } from '../../shared/assessment-types';
import { deviceLabel, formatDateTime } from './format';
import { ResultBadge } from './ResultBadge';

type OpenHistory = { current: CurrentResult; entries: ResultHistoryEntry[] };

export function CurrentResults() {
  const [results, setResults] = useState<CurrentResult[]>([]);
  const [query, setQuery] = useState('');
  const [resultFilter, setResultFilter] = useState('all');
  const [history, setHistory] = useState<OpenHistory | null>(null);

  useEffect(() => {
    void window.netxscan.listCurrentResults().then((response) => {
      if (response.ok) {
        setResults(response.results);
      } else {
        toast.error(response.error);
      }
    });
  }, []);

  const showHistory = async (current: CurrentResult) => {
    const response = await window.netxscan.listResultHistory(current.assetId, current.scriptId);
    if (!response.ok) {
      toast.error(response.error);
      return;
    }
    setHistory({ current, entries: response.history });
  };

  const search = query.trim().toLowerCase();
  const rows = results.filter(
    (item) =>
      (resultFilter === 'all' || item.result === resultFilter) &&
      `${item.hostname ?? ''} ${item.ipv4} ${item.controlCode} ${item.checkName}`
        .toLowerCase()
        .includes(search),
  );

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        The latest Pass or Fail for each check on each device, from finished assessments.
      </p>
      <div className="flex flex-wrap gap-3">
        <Input
          className="max-w-sm"
          aria-label="Search results"
          placeholder="Search device or check"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <Select value={resultFilter} onValueChange={setResultFilter}>
          <SelectTrigger className="w-[160px]" aria-label="Result">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All results</SelectItem>
            <SelectItem value="pass">Pass</SelectItem>
            <SelectItem value="fail">Fail</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Device</TableHead>
              <TableHead>Check</TableHead>
              <TableHead>Result</TableHead>
              <TableHead>Checked</TableHead>
              <TableHead>
                <span className="sr-only">History</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                  {results.length === 0
                    ? 'Results appear here when an assessment is finished.'
                    : 'No results match.'}
                </TableCell>
              </TableRow>
            ) : null}
            {rows.map((item) => (
              <TableRow key={`${item.assetId}-${item.scriptId}`}>
                <TableCell>
                  <div className="font-medium">{deviceLabel(item)}</div>
                  <div className="text-xs text-muted-foreground">{item.ipv4}</div>
                </TableCell>
                <TableCell>
                  <div>{item.checkName}</div>
                  <div className="text-xs text-muted-foreground">{item.controlCode}</div>
                </TableCell>
                <TableCell>
                  <ResultBadge result={item.result} />
                </TableCell>
                <TableCell>
                  {formatDateTime(item.recordedAt)}
                  <div className="text-xs text-muted-foreground">{item.seriesNumber}</div>
                </TableCell>
                <TableCell className="text-right">
                  <Button size="sm" variant="outline" onClick={() => void showHistory(item)}>
                    History
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
      <Dialog open={history !== null} onOpenChange={(open) => !open && setHistory(null)}>
        <DialogContent>
          {history ? (
            <>
              <DialogHeader>
                <DialogTitle>{history.current.checkName}</DialogTitle>
                <DialogDescription>
                  {deviceLabel(history.current)}, newest result first
                </DialogDescription>
              </DialogHeader>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Assessment</TableHead>
                    <TableHead>Checked</TableHead>
                    <TableHead>Result</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {history.entries.map((entry) => (
                    <TableRow key={entry.id}>
                      <TableCell>
                        {entry.seriesNumber}
                        <div className="text-xs text-muted-foreground">
                          {entry.type === 'full' ? 'Full assessment' : 'Device recheck'}
                        </div>
                      </TableCell>
                      <TableCell>{formatDateTime(entry.recordedAt)}</TableCell>
                      <TableCell>
                        <ResultBadge result={entry.result} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
