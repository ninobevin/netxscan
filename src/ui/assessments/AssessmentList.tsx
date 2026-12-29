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
import type { AssessmentSummary } from '../../shared/assessment-types';
import { limitedMethodsLabel } from '../../shared/assessment-types';
import { formatDateTime } from './format';
import { ReviewCountBadges } from './ReviewCountBadges';
import { ResultCountBadges } from './ResultCountBadges';

type AssessmentListProps = {
  assessments: AssessmentSummary[];
  canEdit: boolean;
  onOpen: (id: number) => void;
};

function coverage(assessment: AssessmentSummary): string {
  if (assessment.type === 'full') {
    return `Full assessment, ${assessment.deviceCount} devices`;
  }
  const checks = assessment.scope === 'failed' ? 'failed checks' : 'all checks';
  return `Recheck of ${assessment.deviceLabel ?? 'one device'}, ${checks}`;
}

export function AssessmentList({ assessments, canEdit, onOpen }: AssessmentListProps) {
  return (
    <Card>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Number</TableHead>
            <TableHead>What it covers</TableHead>
            <TableHead>Started</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Results</TableHead>
            <TableHead>
              <span className="sr-only">Open</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {assessments.length === 0 ? (
            <TableRow>
              <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                No assessments yet.
                {canEdit ? ' Start a full assessment to check every device.' : null}
              </TableCell>
            </TableRow>
          ) : null}
          {assessments.map((assessment) => (
            <TableRow key={assessment.id}>
              <TableCell className="whitespace-nowrap font-medium">
                {assessment.seriesNumber}
              </TableCell>
              <TableCell>
                {coverage(assessment)}
                <div className="text-xs text-muted-foreground">
                  {limitedMethodsLabel(assessment.methods)}
                </div>
              </TableCell>
              <TableCell>
                {formatDateTime(assessment.startedAt)}
                <div className="text-xs text-muted-foreground">by {assessment.startedBy}</div>
              </TableCell>
              <TableCell>
                <Badge variant={assessment.finishedAt ? 'secondary' : 'default'}>
                  {assessment.finishedAt ? 'Finished' : 'In progress'}
                </Badge>
              </TableCell>
              <TableCell>
                <ResultCountBadges counts={assessment.counts} />
                <div className="mt-1">
                  <ReviewCountBadges counts={assessment.reviewCounts} />
                </div>
              </TableCell>
              <TableCell className="text-right">
                <Button size="sm" variant="outline" onClick={() => onOpen(assessment.id)}>
                  {canEdit && !assessment.finishedAt ? 'Continue' : 'View'}
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}
