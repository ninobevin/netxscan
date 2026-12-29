import type { ReviewCounts } from '../../shared/assessment-types';
import { reviewedCount } from '../../shared/assessment-types';
import { ReviewBadge } from '../evidence/ReviewBadge';

/** Shows nothing when there was no control to review, such as in a one-device recheck. */
export function ReviewCountBadges({ counts }: { counts: ReviewCounts }) {
  if (reviewedCount(counts) + counts.notReviewed === 0) {
    return null;
  }
  return (
    <div className="flex flex-wrap gap-1">
      <ReviewBadge result="compliant" count={counts.compliant} />
      <ReviewBadge result="partial" count={counts.partial} />
      <ReviewBadge result="not_compliant" count={counts.notCompliant} />
      {counts.notReviewed > 0 ? <ReviewBadge result={null} count={counts.notReviewed} /> : null}
    </div>
  );
}
