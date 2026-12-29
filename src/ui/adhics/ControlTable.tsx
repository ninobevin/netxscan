import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { AdhicsControl } from '../../shared/adhics-types';
import { CATEGORY_LABELS } from '../../shared/adhics-types';
import { ControlStatusBadge } from '../ControlStatusBadge';
import { ConfirmButton } from '../assessments/ConfirmButton';

type ControlTableProps = {
  controls: AdhicsControl[];
  editing: boolean;
  onOpen: (control: AdhicsControl) => void;
  onEdit: (control: AdhicsControl) => void;
  onDelete: (control: AdhicsControl) => void;
};

function countLabel(count: number, item: string): string {
  return `${count || 'No'} ${item}${count === 1 ? '' : 's'}`;
}

/** What the control has so far of the checks and documents that prove it. */
function proof(control: AdhicsControl): string {
  if (control.notApplicable) {
    return 'Not applicable';
  }
  const documents = countLabel(control.documentCount, 'document');
  if (!control.technical) {
    return documents;
  }
  const checks = countLabel(control.scripts.filter((check) => check.enabled).length, 'check');
  return control.needsEvidence ? `${checks}, ${documents.toLowerCase()}` : checks;
}

export function ControlTable({ controls, editing, onOpen, onEdit, onDelete }: ControlTableProps) {
  return (
    <Table className="table-fixed">
      <TableHeader>
        <TableRow>
          <TableHead>Control</TableHead>
          <TableHead className="w-28">Category</TableHead>
          <TableHead className="w-32">Type</TableHead>
          <TableHead className="w-44">Proven by</TableHead>
          <TableHead className="w-48">Result now</TableHead>
          <TableHead className="w-24">Findings</TableHead>
          <TableHead className={editing ? 'w-56' : 'w-20'}>
            <span className="sr-only">Actions</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {controls.map((control) => (
          <TableRow key={control.id} className={control.notApplicable ? 'opacity-60' : undefined}>
            <TableCell>
              <span className="font-medium">{control.code}</span> {control.title}
            </TableCell>
            <TableCell>{CATEGORY_LABELS[control.category]}</TableCell>
            <TableCell>
              <Badge variant={control.technical ? 'default' : 'secondary'}>
                {control.technical ? 'Technical' : 'Non-technical'}
              </Badge>
            </TableCell>
            <TableCell>
              {proof(control)}
              {control.review?.documentsChanged && !control.notApplicable ? (
                <p className="text-xs text-amber-900">Documents changed since the review</p>
              ) : null}
            </TableCell>
            <TableCell>
              {control.outcome ? (
                <>
                  <ControlStatusBadge status={control.outcome.status} />
                  <p className="mt-1 text-xs text-muted-foreground">{control.outcome.reason}</p>
                </>
              ) : (
                '—'
              )}
            </TableCell>
            <TableCell>{control.findingCount || 'None'}</TableCell>
            <TableCell>
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="outline" onClick={() => onOpen(control)}>
                  Open
                </Button>
                {editing ? (
                  <>
                    <Button size="sm" variant="outline" onClick={() => onEdit(control)}>
                      Edit
                    </Button>
                    <ConfirmButton
                      label="Delete"
                      size="sm"
                      variant="outline"
                      destructive
                      title={`Delete ${control.code}?`}
                      description="The control is removed from the list. This cannot be undone. If your facility does not need it, mark it Not applicable instead."
                      confirmLabel="Delete"
                      onConfirm={() => onDelete(control)}
                    />
                  </>
                ) : null}
              </div>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
