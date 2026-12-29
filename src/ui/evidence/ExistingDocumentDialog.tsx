import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import type { ControlDocument } from '../../shared/evidence-types';

type ExistingDocumentDialogProps = {
  controlId: number;
  onClose: () => void;
  onAdded: () => void;
};

/** Adds a document that was already uploaded for another control. */
export function ExistingDocumentDialog({
  controlId,
  onClose,
  onAdded,
}: ExistingDocumentDialogProps) {
  const [documents, setDocuments] = useState<ControlDocument[]>([]);
  const [query, setQuery] = useState('');

  useEffect(() => {
    void window.netxscan.listAllDocuments().then((result) => {
      if (result.ok) {
        setDocuments(result.documents);
      } else {
        toast.error(result.error);
      }
    });
  }, []);

  const add = async (document: ControlDocument) => {
    const controlIds = [...document.controls.map((control) => control.id), controlId];
    const result = await window.netxscan.setDocumentControls(document.id, controlIds);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(`${document.title} added.`);
    onAdded();
  };

  const search = query.trim().toLowerCase();
  const shown = documents.filter(
    (document) =>
      !document.controls.some((control) => control.id === controlId) &&
      document.title.toLowerCase().includes(search),
  );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Use an existing document</DialogTitle>
          <DialogDescription>Documents already uploaded for other controls.</DialogDescription>
        </DialogHeader>
        <Input
          aria-label="Search documents"
          placeholder="Search documents"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="max-h-80 space-y-2 overflow-y-auto">
          {shown.map((document) => (
            <div
              key={document.id}
              className="flex items-center justify-between gap-4 rounded-md border p-3"
            >
              <div>
                <p className="text-sm font-medium">{document.title}</p>
                <p className="text-xs text-muted-foreground">
                  Used for {document.controls.map((control) => control.code).join(', ')}
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                aria-label={`Use ${document.title}`}
                onClick={() => void add(document)}
              >
                Use
              </Button>
            </div>
          ))}
          {shown.length === 0 ? (
            <p className="text-sm text-muted-foreground">No other documents.</p>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
