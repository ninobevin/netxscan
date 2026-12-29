import type { ControlCategory } from '../shared/adhics-types';
import details from './control-details.json';

type ControlDetails = {
  code: string;
  category: ControlCategory;
  /** Proposed starting value. ADHICS does not say which controls are technical. */
  technical: boolean;
  /** Proposed starting value. False when passing checks prove the whole technical control. */
  needsEvidence: boolean;
  /** A service the control depends on. Without it, the control may not apply. */
  dependsOn?: string;
  requirement: string;
};

/** From the ADHICS V2 standard (DOH/SD/ICSO/ADHICS/V2/2024). */
export const CONTROL_DETAILS = details as ControlDetails[];

const DEPENDS_ON = new Map(CONTROL_DETAILS.map((item) => [item.code, item.dependsOn ?? null]));

export function serviceDependency(code: string): string | null {
  return DEPENDS_ON.get(code) ?? null;
}
