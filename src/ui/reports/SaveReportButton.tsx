import { useState } from 'react';
import { toast } from 'sonner';
import { Button, type ButtonProps } from '@/components/ui/button';
import type { ReportQuery } from '../../shared/report-types';
import { showSaveSuccess } from '../show-save-success';

type SaveReportButtonProps = {
  query: ReportQuery;
  label: string;
  size?: ButtonProps['size'];
  disabled?: boolean;
};

/** Asks where to save, then writes the report as a PDF. */
export function SaveReportButton({ query, label, size, disabled }: SaveReportButtonProps) {
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    const result = await window.netxscan.saveComplianceReport(query);
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error);
    } else if ('path' in result) {
      showSaveSuccess();
    }
  };

  return (
    <Button
      variant="secondary"
      size={size}
      disabled={busy || disabled}
      onClick={() => void save()}
    >
      {busy ? 'Saving…' : label}
    </Button>
  );
}
