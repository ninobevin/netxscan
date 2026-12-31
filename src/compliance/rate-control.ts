import type { CheckResult } from '../shared/assessment-types';
import type { ControlOutcome } from '../shared/compliance-types';
import type { ReviewResult } from '../shared/evidence-types';

export type ControlEvidence = {
  technical: boolean;
  /** Only for technical controls. Non-technical ones always need documents. */
  needsEvidence: boolean;
  /** The result of each check on each device. Null when it was not checked. */
  checks: (CheckResult | null)[];
  /** True when an assessment left out some of the control's checks. */
  checksLeftOut: boolean;
  /** The result based on its documents. */
  review: ReviewResult | null;
  reviewByAi: boolean;
};

function count(amount: number, item: string): string {
  return `${amount} ${item}${amount === 1 ? '' : 's'}`;
}

/** Why the checks of a technical control are not finished, or null if they are. */
function missingChecks({ checks, checksLeftOut }: ControlEvidence): string | null {
  const open = checks.filter((result) => result !== 'pass' && result !== 'fail').length;
  if (open > 0) {
    return `${count(open, 'check')} without a result`;
  }
  if (checksLeftOut) {
    return 'Some types of checks were left out';
  }
  return checks.length === 0 ? 'No checks for these devices' : null;
}

/**
 * Works out the overall result of a control. One failed check on any device makes it Not
 * compliant. It is Compliant only when everything it needs was assessed.
 */
export function rateControl(evidence: ControlEvidence): ControlOutcome {
  const { technical, needsEvidence, checks, review, reviewByAi } = evidence;
  const asPerAi = reviewByAi ? ', as per AI' : '';
  const failed = technical ? checks.filter((result) => result === 'fail').length : 0;
  if (failed > 0) {
    return { status: 'not_compliant', reason: count(failed, 'failed check') };
  }
  const needsDocuments = !technical || needsEvidence;
  if (needsDocuments && review === 'not_compliant') {
    return { status: 'not_compliant', reason: `Documents are not compliant${asPerAi}` };
  }
  const missing = [
    ...(technical ? [missingChecks(evidence)] : []),
    ...(needsDocuments && review === null ? ['Documents not reviewed'] : []),
  ].filter((reason) => reason !== null);
  if (missing.length > 0) {
    return { status: 'incomplete', reason: missing.join('. ') };
  }
  if (needsDocuments && review === 'partial') {
    return { status: 'partial', reason: `Documents are partially compliant${asPerAi}` };
  }
  return {
    status: 'compliant',
    reason: needsDocuments && reviewByAi ? `Documents are compliant${asPerAi}` : '',
  };
}
