import { Badge } from '@/components/ui/badge';
import type { ReviewResult } from '../../shared/evidence-types';
import { REVIEW_RESULT_LABELS } from '../../shared/evidence-types';

const COLORS: Record<ReviewResult, string> = {
  compliant: 'bg-emerald-100 text-emerald-900',
  partial: 'bg-amber-100 text-amber-900',
  not_compliant: 'bg-red-100 text-red-900',
};

type ReviewBadgeProps = {
  result: ReviewResult | null;
  count?: number;
  byAi?: boolean;
};

export function ReviewBadge({ result, count, byAi = false }: ReviewBadgeProps) {
  const prefix = count === undefined ? '' : `${count} `;
  if (result === null) {
    return <Badge variant="outline">{prefix}Not reviewed</Badge>;
  }
  return (
    <Badge variant="outline" className={`border-transparent ${COLORS[result]}`}>
      {prefix}
      {REVIEW_RESULT_LABELS[result]}
      {byAi ? ', as per AI' : ''}
    </Badge>
  );
}
