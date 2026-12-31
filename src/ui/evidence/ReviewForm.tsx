import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { ControlReview, ReviewResult } from '../../shared/evidence-types';
import { REVIEW_RESULT_LABELS } from '../../shared/evidence-types';

type ReviewFormProps = {
  review: ControlReview | null;
  onSave: (result: ReviewResult, note: string) => void;
};

export function ReviewForm({ review, onSave }: ReviewFormProps) {
  const [note, setNote] = useState(review && !review.byAi ? review.note : '');

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <Label htmlFor="review-note">Note</Label>
        <Textarea
          id="review-note"
          placeholder="What you checked, what is missing, or why a document is unrelated"
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
        <p className="text-xs text-muted-foreground">The note is saved when you choose a result.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(REVIEW_RESULT_LABELS) as ReviewResult[]).map((result) => (
          <Button
            key={result}
            size="sm"
            variant={review?.result === result ? 'default' : 'outline'}
            aria-pressed={review?.result === result}
            onClick={() => onSave(result, note)}
          >
            {REVIEW_RESULT_LABELS[result]}
          </Button>
        ))}
      </div>
    </div>
  );
}
