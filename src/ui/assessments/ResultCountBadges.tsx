import type { ResultCounts } from '../../shared/assessment-types';
import { ResultBadge } from './ResultBadge';

export function ResultCountBadges({ counts }: { counts: ResultCounts }) {
  return (
    <div className="flex flex-wrap gap-1">
      <ResultBadge result="pass" count={counts.pass} />
      <ResultBadge result="fail" count={counts.fail} />
      {counts.error > 0 ? <ResultBadge result="error" count={counts.error} /> : null}
      {counts.notAssessed > 0 ? <ResultBadge result={null} count={counts.notAssessed} /> : null}
    </div>
  );
}
