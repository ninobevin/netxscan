import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { CheckResult } from '../../shared/assessment-types';

const RESULT_STYLES: Record<CheckResult, { label: string; className: string }> = {
  pass: { label: 'Pass', className: 'border-transparent bg-emerald-100 text-emerald-900' },
  fail: { label: 'Fail', className: 'border-transparent bg-red-100 text-red-900' },
  error: { label: 'Error', className: 'border-transparent bg-amber-100 text-amber-900' },
};

type ResultBadgeProps = {
  result: CheckResult | null;
  /** When given, shows how many checks have this result. */
  count?: number;
};

export function ResultBadge({ result, count }: ResultBadgeProps) {
  const label = result ? RESULT_STYLES[result].label : 'Not assessed';
  return (
    <Badge
      variant="outline"
      className={cn('whitespace-nowrap', result && RESULT_STYLES[result].className)}
    >
      {count === undefined ? label : `${count} ${label}`}
    </Badge>
  );
}
