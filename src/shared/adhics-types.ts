import type { ControlOutcome } from './compliance-types';
import type { ControlReview } from './evidence-types';
export type ControlStatus = 'mapped' | 'gap' | 'not_assessed';
/** Each ADHICS category includes the ones before it. */
export type ControlCategory = 'basic' | 'transitional' | 'advanced';
export type ScriptRunner = 'winrm' | 'nmap' | 'manual';
export type FindingStatus = 'open' | 'acknowledged' | 'closed';
export type FindingSeverity = 'critical' | 'high' | 'medium' | 'low';

export const CATEGORY_LABELS: Record<ControlCategory, string> = {
  basic: 'Basic',
  transitional: 'Transitional',
  advanced: 'Advanced',
};

/** The categories a facility uses, named by the highest one. */
export const LEVEL_LABELS: Record<ControlCategory, string> = {
  basic: 'Basic',
  transitional: 'Basic and Transitional',
  advanced: 'Basic, Transitional and Advanced',
};

export const METHOD_LABELS: Record<ScriptRunner, string> = {
  winrm: 'WinRM script',
  nmap: 'Nmap network check',
  manual: 'Manual check',
};

export type NotApplicable = {
  reason: string;
  markedBy: string;
  markedAt: string;
};

export type AdhicsScript = {
  id: number;
  controlId: number;
  controlCode: string;
  name: string;
  description: string;
  runner: ScriptRunner;
  severity: FindingSeverity;
  deviceTypeIds: number[];
  enabled: boolean;
  timeoutSec: number;
  body: string;
  /** Who approved the script the AI wrote. Null when a person wrote it. */
  aiApproval: { by: string; at: string } | null;
};

/** `approvedAi` is true when the script was just written by the AI and approved. */
export type ScriptInput = Omit<AdhicsScript, 'id' | 'controlCode' | 'aiApproval'> & {
  id?: number;
  approvedAi?: boolean;
};

export type AdhicsControl = {
  id: number;
  familyId: number;
  code: string;
  title: string;
  tags: string;
  description: string;
  status: ControlStatus;
  category: ControlCategory;
  technical: boolean;
  needsEvidence: boolean;
  /** Text from the ADHICS standard. Empty for a control the facility added. */
  requirement: string;
  /** A service the control depends on, such as Telehealth. */
  dependsOn: string | null;
  notApplicable: NotApplicable | null;
  scriptCount: number;
  findingCount: number;
  documentCount: number;
  /** The result based on its documents. Null when it was not reviewed. */
  review: Pick<ControlReview, 'result' | 'documentsChanged'> | null;
  /** The overall result now, from its checks and documents. Null when it is Not applicable. */
  outcome: ControlOutcome | null;
  scripts: AdhicsScript[];
};

export type AdhicsFamily = {
  id: number;
  domainId: number;
  code: string;
  title: string;
  controls: AdhicsControl[];
};

export type AdhicsDomain = {
  id: number;
  code: string;
  name: string;
  families: AdhicsFamily[];
};

export type AdhicsFinding = {
  id: number;
  scriptId: number;
  controlId: number;
  controlCode: string;
  domainLabel: string;
  title: string;
  severity: FindingSeverity;
  status: FindingStatus;
  assetId: number;
  hostname: string | null;
  ipv4: string;
  openedAt: string;
  description: string;
};

export type OkError = { ok: true } | { ok: false; error: string };

export type AdhicsTreeResult =
  | { ok: true; domains: AdhicsDomain[] }
  | { ok: false; error: string };

export type AdhicsScriptListResult =
  | { ok: true; scripts: AdhicsScript[] }
  | { ok: false; error: string };

export type AdhicsFindingListResult =
  | { ok: true; findings: AdhicsFinding[] }
  | { ok: false; error: string };

export type LeafControlOption = {
  id: number;
  code: string;
  title: string;
  domainLabel: string;
  notApplicable: boolean;
};

export type FacilityLevelResult =
  | { ok: true; level: ControlCategory; counts: Record<ControlCategory, number> }
  | { ok: false; error: string };
