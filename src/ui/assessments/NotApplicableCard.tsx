import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { NotApplicableControl } from '../../shared/assessment-types';
import { formatDateTime } from './format';

type NotApplicableCardProps = {
  controls: NotApplicableControl[];
  editable: boolean;
  onApplyAgain: (control: NotApplicableControl) => void;
};

export function NotApplicableCard({ controls, editable, onApplyAgain }: NotApplicableCardProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Not applicable controls ({controls.length})</CardTitle>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Control</TableHead>
              <TableHead>Reason</TableHead>
              <TableHead>Marked by</TableHead>
              {editable ? (
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              ) : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {controls.map((control) => (
              <TableRow key={control.code}>
                <TableCell>
                  {control.code} {control.title}
                </TableCell>
                <TableCell>{control.reason}</TableCell>
                <TableCell>
                  {control.markedBy}
                  <div className="text-xs text-muted-foreground">
                    {formatDateTime(control.markedAt)}
                  </div>
                </TableCell>
                {editable ? (
                  <TableCell className="text-right">
                    <Button size="sm" variant="outline" onClick={() => onApplyAgain(control)}>
                      Make it apply again
                    </Button>
                  </TableCell>
                ) : null}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
