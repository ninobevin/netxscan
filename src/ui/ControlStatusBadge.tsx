import { Badge } from '@/components/ui/badge';
import type { ControlStatus } from '../shared/compliance-types';
import { CONTROL_STATUS_LABELS } from '../shared/compliance-types';

const COLORS: Record<ControlStatus, string | undefined> = {
  not_compliant: 'border-transparent bg-red-100 text-red-900',
  partial: 'border-transparent bg-amber-100 text-amber-900',
  incomplete: undefined,
  compliant: 'border-transparent bg-emerald-100 text-emerald-900',
};

export function ControlStatusBadge({ status }: { status: ControlStatus }) {
  return (
    <Badge variant="outline" className={COLORS[status]}>
      {CONTROL_STATUS_LABELS[status]}
    </Badge>
  );
}
