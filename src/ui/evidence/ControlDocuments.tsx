import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { ControlDocument, DocumentListResult } from '../../shared/evidence-types';
import { DOCUMENT_TYPE_LABELS } from '../../shared/evidence-types';
import { ConfirmButton } from '../assessments/ConfirmButton';
import { AddDocumentDialog } from './AddDocumentDialog';
import { DocumentVersionLine } from './DocumentVersionLine';

type ControlDocumentsProps = {
  controlId: number;
  isAdmin: boolean;
  /** Called after a document is added, replaced or removed. */
  onChange: () => void;
};

/** A control's current documents. Everyone can upload, and administrators can remove. */
export function ControlDocuments({ controlId, isAdmin, onChange }: ControlDocumentsProps) {
  const [documents, setDocuments] = useState<ControlDocument[] | null>(null);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    let current = true;
    setDocuments(null);
    void window.netxscan.listDocuments(controlId).then((result) => {
      if (!current) {
        return;
      }
      if (result.ok) {
        setDocuments(result.documents);
      } else {
        toast.error(result.error);
      }
    });
    return () => {
      current = false;
    };
  }, [controlId]);

  const changed = (next: ControlDocument[]) => {
    setDocuments(next);
    onChange();
  };

  const apply = async (request: Promise<DocumentListResult>, success: string) => {
    const result = await request;
    if (!result.ok) {
      toast.error(result.error);
    } else if (!result.cancelled) {
      toast.success(success);
      changed(result.documents);
    }
  };

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-4">
        <h3 className="text-sm font-semibold">Documents</h3>
        <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
          Upload document
        </Button>
      </div>
      {documents?.length === 0 ? (
        <p className="text-sm text-muted-foreground">No documents yet.</p>
      ) : null}
      {documents?.map((document) => {
        const [latest, ...earlier] = document.versions;
        return (
          <div key={document.id} className="space-y-1 rounded-md border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-sm font-medium">
                {document.title}
                <Badge variant="secondary">{DOCUMENT_TYPE_LABELS[document.type]}</Badge>
              </span>
              <span className="flex gap-2">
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
                    description="Its files are deleted. If an assessment used one of them, they are kept so that assessment can still open them."
                    confirmLabel="Remove"
                    onConfirm={() =>
                      void apply(
                        window.netxscan.removeDocument(document.id),
                        `${document.title} removed.`,
                      )
                    }
                  />
                ) : null}
              </span>
            </div>
            <DocumentVersionLine version={latest} />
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
      {adding ? (
        <AddDocumentDialog
          controlId={controlId}
          onClose={() => setAdding(false)}
          onAdded={(next) => {
            setAdding(false);
            changed(next);
          }}
        />
      ) : null}
    </section>
  );
}
