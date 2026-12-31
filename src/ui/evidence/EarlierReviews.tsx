import type { ControlReview } from '../../shared/evidence-types';
import { reviewerLabel } from '../../shared/evidence-types';
import { formatDateTime } from '../assessments/format';
import { ReviewBadge } from './ReviewBadge';

/** The results a control had before the current one, newest first. */
export function EarlierReviews({ reviews }: { reviews: ControlReview[] }) {
  if (reviews.length === 0) {
    return null;
  }
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-muted-foreground">
        Earlier results ({reviews.length})
      </summary>
      <ul className="mt-2 space-y-2">
        {reviews.map((review) => (
          <li key={review.reviewedAt} className="space-y-1 rounded-md border p-3">
            <ReviewBadge result={review.result} byAi={review.byAi} />
            <p className="text-xs text-muted-foreground">
              Set by {reviewerLabel(review)}, {formatDateTime(review.reviewedAt)}
            </p>
            {review.note ? <p className="whitespace-pre-line">{review.note}</p> : null}
          </li>
        ))}
      </ul>
    </details>
  );
}
