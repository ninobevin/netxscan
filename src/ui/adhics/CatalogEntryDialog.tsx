import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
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
import { Textarea } from '@/components/ui/textarea';
import type {
  AdhicsControl,
  AdhicsDomain,
  AdhicsFamily,
  AdhicsTreeResult,
  ControlCategory,
  ControlStatus,
} from '../../shared/adhics-types';
import { CATEGORY_LABELS } from '../../shared/adhics-types';

/** What is being added or edited. Without an item, a new one is added. */
export type CatalogEntry =
  | { kind: 'domain'; item?: AdhicsDomain }
  | { kind: 'family'; domainId: number; item?: AdhicsFamily }
  | { kind: 'control'; familyId: number; item?: AdhicsControl };

const CODE_EXAMPLES = { domain: '5', family: 'CO 1', control: 'CO 1.2' };

const STATUS_LABELS: Record<ControlStatus, string> = {
  mapped: 'Mapped',
  gap: 'Gap',
  not_assessed: 'Not assessed',
};

type CatalogEntryDialogProps = {
  entry: CatalogEntry;
  onClose: () => void;
  onSaved: (domains: AdhicsDomain[]) => void;
};

export function CatalogEntryDialog({ entry, onClose, onSaved }: CatalogEntryDialogProps) {
  const control = entry.kind === 'control' ? entry.item : undefined;
  const [code, setCode] = useState(entry.item?.code ?? '');
  const [title, setTitle] = useState(
    (entry.kind === 'domain' ? entry.item?.name : entry.item?.title) ?? '',
  );
  const [tags, setTags] = useState(control?.tags ?? '');
  const [description, setDescription] = useState(control?.description ?? '');
  const [status, setStatus] = useState<ControlStatus>(control?.status ?? 'not_assessed');
  const [category, setCategory] = useState<ControlCategory>(control?.category ?? 'basic');

  const save = (): Promise<AdhicsTreeResult> => {
    const id = entry.item?.id;
    switch (entry.kind) {
      case 'domain':
        return window.netxscan.saveAdhicsDomain({ id, code, name: title });
      case 'family':
        return window.netxscan.saveAdhicsFamily({ id, domainId: entry.domainId, code, title });
      case 'control':
        return window.netxscan.saveAdhicsControl({
          id,
          familyId: entry.familyId,
          code,
          title,
          tags,
          description,
          status,
          category,
        });
    }
  };

  const submit = async () => {
    const result = await save();
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(`${code.trim()} saved.`);
    onSaved(result.domains);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {entry.item ? 'Edit' : 'Add'} {entry.kind}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="entry-code">Number</Label>
            <Input
              id="entry-code"
              placeholder={CODE_EXAMPLES[entry.kind]}
              value={code}
              onChange={(event) => setCode(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="entry-title">{entry.kind === 'domain' ? 'Name' : 'Title'}</Label>
            <Input
              id="entry-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>
          {entry.kind === 'control' ? (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="entry-category">Category</Label>
                  <Select
                    value={category}
                    onValueChange={(value) => setCategory(value as ControlCategory)}
                  >
                    <SelectTrigger id="entry-category">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
                        <SelectItem key={value} value={value}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="entry-status">Status</Label>
                  <Select
                    value={status}
                    onValueChange={(value) => setStatus(value as ControlStatus)}
                  >
                    <SelectTrigger id="entry-status">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(STATUS_LABELS).map(([value, label]) => (
                        <SelectItem key={value} value={value}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="entry-tags">Tags</Label>
                <Input
                  id="entry-tags"
                  placeholder="T,S"
                  value={tags}
                  onChange={(event) => setTags(event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="entry-description">Notes</Label>
                <Textarea
                  id="entry-description"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                />
              </div>
            </>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void submit()}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
