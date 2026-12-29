import { useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { ControlDocument, DocumentChangeResult } from '../../shared/evidence-types';
import { DOCUMENT_TYPE_LABELS } from '../../shared/evidence-types';
import { ConfirmButton } from '../assessments/ConfirmButton';
import { AddDocumentDialog } from './AddDocumentDialog';
import { DocumentControlsDialog } from './DocumentControlsDialog';
import { DocumentVersionLine } from './DocumentVersionLine';
import { ExistingDocumentDialog } from './ExistingDocumentDialog';

type ControlDocumentsProps = {
  controlId: number;
  documents: ControlDocument[];
  isAdmin: boolean;
  onChange: () => void;
};

function removeDescription(document: ControlDocument): string {
  return document.controls.length > 1
    ? 'It is removed from this control only. Its other controls keep it.'
    : 'Its files are deleted, unless a compliance result was based on one of them.';
}

/** Everyone can add and replace documents. Only administrators can remove them. */
export function ControlDocuments({
  controlId,
  documents,
  isAdmin,
  onChange,
}: ControlDocumentsProps) {
  const [dialog, setDialog] = useState<'upload' | 'existing' | null>(null);
  const [linking, setLinking] = useState<ControlDocument | null>(null);

  const apply = async (request: Promise<DocumentChangeResult>, success: string) => {
    const result = await request;
    if (!result.ok) {
      toast.error(result.error);
    } else if (!result.cancelled) {
      toast.success(success);
      onChange();
    }
  };

  const closeAfterChange = () => {
    setDialog(null);
    setLinking(null);
    onChange();
  };

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Documents</h3>
        <span className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => setDialog('existing')}>
            Use existing document
          </Button>
          <Button size="sm" onClick={() => setDialog('upload')}>
            Upload document
          </Button>
        </span>
      </div>
      {documents.length === 0 ? (
        <p className="text-sm text-muted-foreground">No documents yet.</p>
      ) : null}
      {documents.map((document) => {
        const [latest, ...earlier] = document.versions;
        return (
          <div key={document.id} className="space-y-1 rounded-md border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-sm font-medium">
                {document.title}
                <Badge variant="secondary">{DOCUMENT_TYPE_LABELS[document.type]}</Badge>
              </span>
              <span className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => setLinking(document)}>
                  Controls
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void apply(
                      window.netxscan.replaceDocument(document.id),
                      `${document.title} replaced.`,
                    )
                  }
                >
                  Replace
                </Button>
                {isAdmin ? (
                  <ConfirmButton
                    label="Remove"
                    size="sm"
                    variant="outline"
                    destructive
                    title={`Remove ${document.title}?`}
                    description={removeDescription(document)}
                    confirmLabel="Remove"
                    onConfirm={() =>
                      void apply(
                        window.netxscan.removeDocument(document.id, controlId),
                        `${document.title} removed.`,
                      )
                    }
                  />
                ) : null}
              </span>
            </div>
            <DocumentVersionLine version={latest} />
            <p className="text-xs text-muted-foreground">
              Used for {document.controls.map((control) => control.code).join(', ')}
            </p>
            {earlier.length > 0 ? (
              <details className="text-xs text-muted-foreground">
                <summary className="cursor-pointer">Earlier versions ({earlier.length})</summary>
                <div className="mt-1 space-y-1 pl-4">
                  {earlier.map((version) => (
                    <DocumentVersionLine key={version.id} version={version} />
                  ))}
                </div>
              </details>
            ) : null}
          </div>
        );
      })}
      {dialog === 'upload' ? (
        <AddDocumentDialog
          controlId={controlId}
          onClose={() => setDialog(null)}
          onAdded={closeAfterChange}
        />
      ) : null}
      {dialog === 'existing' ? (
        <ExistingDocumentDialog
          controlId={controlId}
          onClose={() => setDialog(null)}
          onAdded={closeAfterChange}
        />
      ) : null}
      {linking ? (
        <DocumentControlsDialog
          document={linking}
          isAdmin={isAdmin}
          onClose={() => setLinking(null)}
          onSaved={closeAfterChange}
        />
      ) : null}
    </section>
  );
}
