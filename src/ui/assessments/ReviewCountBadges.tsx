import type { ReviewCounts } from '../../shared/assessment-types';
import { ReviewBadge } from './ReviewBadge';

/** Shows nothing when there was no control to review, such as in a one-device recheck. */
export function ReviewCountBadges({ counts }: { counts: ReviewCounts }) {
  if (counts.met + counts.notMet + counts.notReviewed === 0) {
    return null;
  }
  return (
    <div className="flex flex-wrap gap-1">
      <ReviewBadge result="met" count={counts.met} />
      <ReviewBadge result="not_met" count={counts.notMet} />
      {counts.notReviewed > 0 ? <ReviewBadge result={null} count={counts.notReviewed} /> : null}
    </div>
  );
}
