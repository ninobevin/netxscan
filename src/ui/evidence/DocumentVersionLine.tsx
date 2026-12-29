import { FileText } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import type { DocumentVersion } from '../../shared/evidence-types';
import { formatDateTime } from '../assessments/format';
import { formatSize } from './format-size';

/** The file name, which opens the file, with its size, date and who added it. */
export function DocumentVersionLine({ version }: { version: DocumentVersion }) {
  const open = async () => {
    const result = await window.netxscan.openDocument(version.id);
    if (!result.ok) {
      toast.error(result.error);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
      <Button
        variant="link"
        size="sm"
        className="h-auto max-w-full whitespace-normal break-all p-0 text-left"
        onClick={() => void open()}
      >
        <FileText /> {version.fileName}
      </Button>
      <span>
        {formatSize(version.sizeBytes)}, added {formatDateTime(version.addedAt)} by{' '}
        {version.addedBy}
      </span>
    </div>
  );
}
