import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Separator } from '@/components/ui/separator';
import type { AdhicsControl } from '../../shared/adhics-types';
import type { ControlDocument, ControlReview, ReviewResult } from '../../shared/evidence-types';
import { REVIEW_RESULT_LABELS } from '../../shared/evidence-types';
import { formatDateTime } from '../assessments/format';
import { ControlDocuments } from './ControlDocuments';
import { DocumentsChangedNote } from './DocumentsChangedNote';
import { ReviewBadge } from './ReviewBadge';
import { ReviewForm } from './ReviewForm';

type ControlEvidenceProps = {
  control: AdhicsControl;
  isAdmin: boolean;
  /** Called after the documents or the result change. */
  onChange: () => void;
};

/** A control's documents, and the compliance result an administrator gives them. */
export function ControlEvidence({ control, isAdmin, onChange }: ControlEvidenceProps) {
  const [documents, setDocuments] = useState<ControlDocument[]>([]);
  const [review, setReview] = useState<ControlReview | null>(null);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    const [documentList, controlReview] = await Promise.all([
      window.netxscan.listDocuments(control.id),
      window.netxscan.getControlReview(control.id),
    ]);
    if (!documentList.ok || !controlReview.ok) {
      toast.error('Could not load the documents.');
      return;
    }
    setDocuments(documentList.documents);
    setReview(controlReview.review);
    setLoaded(true);
  }, [control.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const changed = () => {
    void load();
    onChange();
  };

  const save = async (result: ReviewResult, note: string) => {
    const saved = await window.netxscan.saveControlReview(control.id, { result, note });
    if (!saved.ok) {
      toast.error(saved.error);
      return;
    }
    toast.success(`${control.code} marked ${REVIEW_RESULT_LABELS[result]}.`);
    changed();
  };

  if (!loaded) {
    return null;
  }

  const provenWithDocuments = !control.technical || control.needsEvidence;
  return (
    <>
      <ControlDocuments
        controlId={control.id}
        documents={documents}
        isAdmin={isAdmin}
        onChange={changed}
      />
      {provenWithDocuments && !control.notApplicable ? (
        <>
          <Separator />
          <section className="space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              Compliance result <ReviewBadge result={review?.result ?? null} />
            </h3>
            {control.technical ? (
              <p className="text-sm text-muted-foreground">
                This covers only the documents. The checks have their own results.
              </p>
            ) : null}
            {review ? (
              <p className="text-sm text-muted-foreground">
                Set by {review.reviewedBy}, {formatDateTime(review.reviewedAt)}
              </p>
            ) : null}
            {review?.documentsChanged ? <DocumentsChangedNote /> : null}
            {isAdmin ? (
              <ReviewForm
                key={review?.reviewedAt}
                review={review}
                onSave={(result, note) => void save(result, note)}
              />
            ) : null}
            {!isAdmin && review?.note ? (
              <p className="whitespace-pre-line text-sm">Note: {review.note}</p>
            ) : null}
          </section>
        </>
      ) : null}
    </>
  );
}
