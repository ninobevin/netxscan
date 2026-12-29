import { Badge } from '@/components/ui/badge';
import { SCAN_STATUS_LABELS, type ScanDeviceStatus } from '../../shared/scan-types';

const STATUS_STYLES: Record<ScanDeviceStatus, string> = {
  new: 'border-transparent bg-blue-100 text-blue-900',
  known: 'border-transparent bg-emerald-100 text-emerald-900',
  different: 'border-transparent bg-amber-100 text-amber-900',
  no_answer: 'border-transparent bg-red-100 text-red-900',
};

export function ScanStatusBadge({ status }: { status: ScanDeviceStatus }) {
  return (
    <Badge variant="outline" className={STATUS_STYLES[status]}>
      {SCAN_STATUS_LABELS[status]}
    </Badge>
  );
}
