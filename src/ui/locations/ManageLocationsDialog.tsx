import { useState, type FormEvent } from 'react';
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
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { Branch, Location, LocationListResult } from '../../shared/location-types';
import { ConfirmButton } from '../assessments/ConfirmButton';
import { showSaveSuccess } from '../show-save-success';

/** The branch or location being added or edited. It has an id only when it is being edited. */
type Draft =
  | { kind: 'branch'; id?: number; name: string }
  | { kind: 'location'; id?: number; name: string; branchId: number };

const NEW_BRANCH: Draft = { kind: 'branch', name: '' };

type ManageLocationsDialogProps = {
  branches: Branch[];
  locations: Location[];
  onLocationsChange: (branches: Branch[], locations: Location[]) => void;
  onClose: () => void;
};

export function ManageLocationsDialog({
  branches,
  locations,
  onLocationsChange,
  onClose,
}: ManageLocationsDialogProps) {
  const [draft, setDraft] = useState<Draft>(NEW_BRANCH);

  /** Shows the outcome of a change. Returns true if it was saved. */
  const finish = (result: LocationListResult, message: string): boolean => {
    if (!result.ok) {
      toast.error(result.error);
      return false;
    }
    onLocationsChange(result.branches, result.locations);
    showSaveSuccess(message);
    return true;
  };

  const save = async () => {
    const result =
      draft.kind === 'branch'
        ? await window.netxscan.saveBranch(draft)
        : await window.netxscan.saveLocation(draft);
    if (!finish(result, `${draft.name.trim()} saved.`)) {
      return;
    }
    // Stay on the same branch after adding a location, so several can be added in a row.
    const addedLocation = draft.kind === 'location' && draft.id === undefined;
    setDraft(addedLocation ? { ...draft, name: '' } : NEW_BRANCH);
  };

  const removeBranch = async (branch: Branch) => {
    if (finish(await window.netxscan.deleteBranch(branch.id), `${branch.name} deleted.`)) {
      setDraft(NEW_BRANCH);
    }
  };

  const removeLocation = async (location: Location) => {
    if (finish(await window.netxscan.deleteLocation(location.id), `${location.name} deleted.`)) {
      setDraft(NEW_BRANCH);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Branches and locations</DialogTitle>
          <DialogDescription>
            Add each branch first, then the locations inside it, such as Reception or Room 1.
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[45vh] space-y-3 overflow-y-auto">
          {branches.length === 0 ? (
            <p className="rounded-md border px-3 py-2 text-sm text-muted-foreground">
              No branches yet.
            </p>
          ) : null}
          {branches.map((branch) => (
            <BranchCard
              key={branch.id}
              branch={branch}
              locations={locations.filter((location) => location.branchId === branch.id)}
              onEdit={setDraft}
              onDeleteBranch={() => void removeBranch(branch)}
              onDeleteLocation={(location) => void removeLocation(location)}
            />
          ))}
        </div>
        <DraftForm
          key={`${draft.kind}-${draft.id ?? 'new'}`}
          draft={draft}
          branches={branches}
          onChange={setDraft}
          onSave={() => void save()}
          onCancel={() => setDraft(NEW_BRANCH)}
        />
      </DialogContent>
    </Dialog>
  );
}

type BranchCardProps = {
  branch: Branch;
  locations: Location[];
  onEdit: (draft: Draft) => void;
  onDeleteBranch: () => void;
  onDeleteLocation: (location: Location) => void;
};

function BranchCard({
  branch,
  locations,
  onEdit,
  onDeleteBranch,
  onDeleteLocation,
}: BranchCardProps) {
  return (
    <section aria-label={branch.name} className="rounded-md border text-sm">
      <div className="flex items-center gap-2 bg-muted/40 px-3 py-2">
        <h3 className="min-w-0 flex-1 truncate font-medium">{branch.name}</h3>
        <Button
          size="sm"
          variant="outline"
          onClick={() => onEdit({ kind: 'location', name: '', branchId: branch.id })}
        >
          Add location
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => onEdit({ kind: 'branch', id: branch.id, name: branch.name })}
        >
          Edit
        </Button>
        <ConfirmButton
          label="Delete"
          title={`Delete ${branch.name}?`}
          description="Only a branch without locations can be deleted."
          confirmLabel="Delete branch"
          variant="ghost"
          size="sm"
          destructive
          disabled={locations.length > 0}
          onConfirm={onDeleteBranch}
        />
      </div>
      <ul className="divide-y border-t">
        {locations.length === 0 ? (
          <li className="px-3 py-2 text-muted-foreground">No locations in this branch yet.</li>
        ) : null}
        {locations.map((location) => (
          <li key={location.id} className="flex items-center gap-2 py-1 pl-6 pr-3">
            <span className="min-w-0 flex-1 truncate">{location.name}</span>
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                onEdit({
                  kind: 'location',
                  id: location.id,
                  name: location.name,
                  branchId: location.branchId,
                })
              }
            >
              Edit
            </Button>
            <ConfirmButton
              label="Delete"
              title={`Delete ${location.fullName}?`}
              description="Devices in this location will be left without a location."
              confirmLabel="Delete location"
              variant="ghost"
              size="sm"
              destructive
              onConfirm={() => onDeleteLocation(location)}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

type DraftFormProps = {
  draft: Draft;
  branches: Branch[];
  onChange: (draft: Draft) => void;
  onSave: () => void;
  onCancel: () => void;
};

function DraftForm({ draft, branches, onChange, onSave, onCancel }: DraftFormProps) {
  const editing = draft.id !== undefined;
  const canCancel = editing || draft.kind === 'location';

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSave();
  };

  return (
    <form className="space-y-3 rounded-md border p-3" onSubmit={submit}>
      <p className="text-sm font-medium">
        {editing ? 'Edit' : 'New'} {draft.kind}
      </p>
      {draft.kind === 'location' ? (
        <div className="space-y-2">
          <Label htmlFor="draft-branch">Branch</Label>
          <Select
            value={String(draft.branchId)}
            onValueChange={(value) => onChange({ ...draft, branchId: Number(value) })}
          >
            <SelectTrigger id="draft-branch">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {branches.map((branch) => (
                <SelectItem key={branch.id} value={String(branch.id)}>
                  {branch.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}
      <div className="space-y-2">
        <Label htmlFor="draft-name">Name</Label>
        <Input
          id="draft-name"
          autoFocus={canCancel}
          value={draft.name}
          onChange={(event) => onChange({ ...draft, name: event.target.value })}
        />
      </div>
      <div className="flex gap-2">
        <Button type="submit" disabled={!draft.name.trim()}>
          {editing ? 'Save' : `Add ${draft.kind}`}
        </Button>
        {canCancel ? (
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}
