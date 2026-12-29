import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { ControlDocument, DocumentType } from '../../shared/evidence-types';
import { DOCUMENT_TYPE_LABELS } from '../../shared/evidence-types';

type AddDocumentDialogProps = {
  controlId: number;
  onClose: () => void;
  onAdded: (documents: ControlDocument[]) => void;
};

export function AddDocumentDialog({ controlId, onClose, onAdded }: AddDocumentDialogProps) {
  const [title, setTitle] = useState('');
  const [type, setType] = useState<DocumentType>('policy');
  const [busy, setBusy] = useState(false);

  const add = async () => {
    setBusy(true);
    const result = await window.netxscan.addDocument({ controlId, title, type });
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    if (!result.cancelled) {
      toast.success('Document uploaded.');
      onAdded(result.documents);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Upload a document</DialogTitle>
          <DialogDescription>PDF, Word, Excel, PNG or JPEG, up to 25 MB.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="document-type">Type</Label>
            <Select value={type} onValueChange={(value) => setType(value as DocumentType)}>
              <SelectTrigger id="document-type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(DOCUMENT_TYPE_LABELS).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="document-title">Title</Label>
            <Input
              id="document-title"
              placeholder="Leave blank to use the file name"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>
          <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            Do not upload patient records. Files are saved on this computer and are not encrypted by
            NetXScan.
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy} onClick={() => void add()}>
            Choose file and upload
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
