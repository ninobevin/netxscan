import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import type { AdhicsControl } from '../../shared/adhics-types';
import type { ControlDocument } from '../../shared/evidence-types';
import { canAiRead, REVIEW_RESULT_LABELS } from '../../shared/evidence-types';
import { CancelAiButton } from '../ai/CancelAiButton';
import type { useAi } from '../ai/use-ai';
import { formatSize } from './format-size';

type AiAssessDialogProps = {
  control: AdhicsControl;
  documents: ControlDocument[];
  ai: ReturnType<typeof useAi>;
  onClose: () => void;
  onAssessed: () => void;
};

/** Names the files and the provider before anything is sent. Any file can be kept out. */
export function AiAssessDialog({
  control,
  documents,
  ai,
  onClose,
  onAssessed,
}: AiAssessDialogProps) {
  const files = documents.map((document) => ({
    title: document.title,
    readable: canAiRead(document.versions[0].fileName),
    keepFromAi: document.keepFromAi,
    version: document.versions[0],
  }));
  const [selected, setSelected] = useState(
    files.filter((file) => file.readable && !file.keepFromAi).map((file) => file.version.id),
  );

  const close = () => {
    ai.cancel();
    onClose();
  };

  const assess = async () => {
    const answer = await ai.ask(() => window.netxscan.assessEvidence(control.id, selected));
    if (answer?.result) {
      toast.success(`${control.code}: ${REVIEW_RESULT_LABELS[answer.result]}, as per AI.`);
      onAssessed();
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Assess {control.code} by AI</DialogTitle>
          <DialogDescription>
            The ticked files are sent to {ai.provider}, with the text of the control.
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-80 space-y-2 overflow-y-auto">
          {files.map(({ title, readable, version }) => (
            <Label
              key={version.id}
              className="flex cursor-pointer items-start gap-3 rounded-md border p-3 font-normal"
            >
              <Checkbox
                checked={selected.includes(version.id)}
                disabled={!readable || ai.asking}
                onCheckedChange={(checked) =>
                  setSelected(
                    checked === true
                      ? [...selected, version.id]
                      : selected.filter((id) => id !== version.id),
                  )
                }
              />
              <span className="space-y-1">
                <span className="block font-medium">{title}</span>
                <span className="block break-all text-xs text-muted-foreground">
                  {version.fileName}, {formatSize(version.sizeBytes)}
                </span>
                {readable ? null : (
                  <span className="block text-xs text-muted-foreground">
                    The AI can&apos;t read this old Excel file. Upload it as .xlsx to include it.
                  </span>
                )}
              </span>
            </Label>
          ))}
        </div>
        <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          Untick files with patient records or other private details. The app sends the whole file
          and can&apos;t hide parts of it. Your choice is remembered for next time.
        </p>
        <p className="text-xs text-muted-foreground">
          Pictures inside Word and Excel files, such as signatures, are not sent. Upload a PDF if
          they matter.
        </p>
        <DialogFooter>
          {ai.asking ? (
            <CancelAiButton label="Reading the files" onCancel={ai.cancel} />
          ) : (
            <>
              <Button variant="outline" onClick={close}>
                Cancel
              </Button>
              <Button disabled={selected.length === 0} onClick={() => void assess()}>
                Send {selected.length} {selected.length === 1 ? 'file' : 'files'} and assess
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
