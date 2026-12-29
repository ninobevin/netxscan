import { Badge } from '@/components/ui/badge';
import type { ReviewResult } from '../../shared/assessment-types';
import { REVIEW_RESULT_LABELS } from '../../shared/assessment-types';

const COLORS: Record<ReviewResult, string> = {
  met: 'bg-emerald-100 text-emerald-900',
  not_met: 'bg-red-100 text-red-900',
};

type ReviewBadgeProps = {
  result: ReviewResult | null;
  count?: number;
};

export function ReviewBadge({ result, count }: ReviewBadgeProps) {
  const prefix = count === undefined ? '' : `${count} `;
  if (result === null) {
    return <Badge variant="outline">{prefix}Not reviewed</Badge>;
  }
  return (
    <Badge variant="outline" className={`border-transparent ${COLORS[result]}`}>
      {prefix}
      {REVIEW_RESULT_LABELS[result]}
    </Badge>
  );
}
