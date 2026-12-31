import { Sparkles } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import type { AdhicsControl } from '../../shared/adhics-types';
import type { ControlDocument, ControlReview, ReviewResult } from '../../shared/evidence-types';
import { REVIEW_RESULT_LABELS, reviewerLabel } from '../../shared/evidence-types';
import { formatDateTime } from '../assessments/format';
import { useAi } from '../ai/use-ai';
import { AiAssessDialog } from './AiAssessDialog';
import { ControlDocuments } from './ControlDocuments';
import { DocumentsChangedNote } from './DocumentsChangedNote';
import { EarlierReviews } from './EarlierReviews';
import { NeededEvidenceList } from './NeededEvidenceList';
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
  const [earlier, setEarlier] = useState<ControlReview[]>([]);
  const [assessing, setAssessing] = useState(false);
  const ai = useAi();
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
    setEarlier(controlReview.earlier);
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

  const keptOut = (review?.documents ?? [])
    .filter((document) => document.keptOut)
    .map((document) => document.title);
  const provenWithDocuments = !control.technical || control.needsEvidence;
  const usesAi = !control.technical && !control.notApplicable;
  return (
    <>
      {usesAi ? <NeededEvidenceList controlId={control.id} isAdmin={isAdmin} /> : null}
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
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                Compliance result
                <ReviewBadge result={review?.result ?? null} byAi={review?.byAi} />
              </h3>
              {usesAi && ai.provider ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={documents.length === 0}
                  onClick={() => setAssessing(true)}
                >
                  <Sparkles aria-hidden />
                  Assess by AI
                </Button>
              ) : null}
            </div>
            {control.technical ? (
              <p className="text-sm text-muted-foreground">
                This covers only the documents. The checks have their own results.
              </p>
            ) : null}
            {review ? (
              <p className="text-sm text-muted-foreground">
                Set by {reviewerLabel(review)}, {formatDateTime(review.reviewedAt)}
              </p>
            ) : null}
            {review?.byAi ? (
              <p className="text-sm text-muted-foreground">
                AI can be wrong. An administrator can change this result.
                {keptOut.length > 0 ? ` Not read by AI: ${keptOut.join(', ')}.` : ''}
              </p>
            ) : null}
            {review?.note && (review.byAi || !isAdmin) ? (
              <p className="whitespace-pre-line rounded-md bg-muted/50 p-3 text-sm">
                {review.note}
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
            <EarlierReviews reviews={earlier} />
          </section>
        </>
      ) : null}
      {assessing ? (
        <AiAssessDialog
          control={control}
          documents={documents}
          ai={ai}
          onClose={() => setAssessing(false)}
          onAssessed={() => {
            setAssessing(false);
            changed();
          }}
        />
      ) : null}
    </>
  );
}
