import { getActiveSession } from '../auth/session';
import type { ControlCategory, ScriptRunner } from '../shared/adhics-types';
import { LEVEL_LABELS } from '../shared/adhics-types';
import type { NotApplicableControl } from '../shared/assessment-types';
import { limitedMethodsLabel } from '../shared/assessment-types';
import type { ReportPreviewSection } from '../shared/report-types';

export function preparedBy() {
  const session = getActiveSession();
  return {
    fullName: session?.fullName.trim() || session?.username || 'IT incharge',
    position: session?.position.trim() || '',
  };
}

export function formatUtc(iso: string): string {
  return iso.replace('T', ' ').replace(/\.\d+Z$/, ' UTC');
}

/** Lists the controls left out, because ADHICS asks for a justification for each one. */
export function notApplicableSections(controls: NotApplicableControl[]): ReportPreviewSection[] {
  if (controls.length === 0) {
    return [];
  }
  return [
    {
      heading: 'Not applicable controls',
      columns: [
        { key: 'control', label: 'Control' },
        { key: 'reason', label: 'Reason' },
        { key: 'markedBy', label: 'Marked by' },
        { key: 'markedAt', label: 'Date' },
      ],
      rows: controls.map((item) => ({
        control: `${item.code} ${item.title}`,
        reason: item.reason,
        markedBy: item.markedBy,
        markedAt: formatUtc(item.markedAt),
      })),
    },
  ];
}

/** Names the control categories, and the check types if some were left out. */
export function coverageLabels(state: {
  level: ControlCategory | null;
  methods: ScriptRunner[];
}): string[] {
  const limitedMethods = limitedMethodsLabel(state.methods);
  return [
    ...(state.level ? [`${LEVEL_LABELS[state.level]} controls`] : []),
    ...(limitedMethods ? [limitedMethods] : []),
  ];
}
