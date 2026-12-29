import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { ControlReview, ReviewResult } from '../../shared/assessment-types';

type ReviewFormProps = {
  review: ControlReview;
  onSave: (result: ReviewResult | null, note: string) => void;
  onMarkNotApplicable: () => void;
};

export function ReviewForm({ review, onSave, onMarkNotApplicable }: ReviewFormProps) {
  const [note, setNote] = useState(review.note);

  const decision = (result: ReviewResult, label: string) => (
    <Button
      variant={review.result === result ? 'default' : 'outline'}
      aria-pressed={review.result === result}
      onClick={() => onSave(result, note)}
    >
      {label}
    </Button>
  );

  return (
    <section className="space-y-3">
      <div className="space-y-2">
        <Label htmlFor="review-note">Note</Label>
        <Textarea
          id="review-note"
          placeholder="What you checked, or what is missing"
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
        <p className="text-xs text-muted-foreground">
          The note is saved when you choose Met or Not met.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {decision('met', 'Met')}
        {decision('not_met', 'Not met')}
        {review.result ? (
          <Button variant="ghost" onClick={() => onSave(null, '')}>
            Clear
          </Button>
        ) : null}
        <Button variant="ghost" onClick={onMarkNotApplicable}>
          Not applicable
        </Button>
      </div>
    </section>
  );
}
