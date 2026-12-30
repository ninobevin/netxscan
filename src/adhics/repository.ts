import { requireScriptNotInProgress } from '../assessment/repository';
import { getCurrentState } from '../compliance/state';
import { requireNoEvidence } from '../evidence/documents';
import { getDb } from '../db/client';
import type { ReviewResult } from '../shared/evidence-types';
import type {
  AdhicsControl,
  AdhicsDomain,
  AdhicsFamily,
  AdhicsFinding,
  AdhicsScript,
  ControlCategory,
  ControlStatus,
  FindingSeverity,
  FindingStatus,
  LeafControlOption,
  ScriptRunner,
  ScriptInput,
} from '../shared/adhics-types';
import { CATEGORY_LABELS } from '../shared/adhics-types';
import { serviceDependency } from './control-details';
import { mapNotApplicable } from './control-settings';

const LEAF_CODE = /^[A-Za-z]{1,8}\s+\d+\.\d+$/;
const FAMILY_CODE = /^[A-Za-z]{1,8}\s+\d+$/;
const STATUSES: ControlStatus[] = ['mapped', 'gap', 'not_assessed'];
const RUNNERS: ScriptRunner[] = ['winrm', 'nmap', 'manual'];
const FINDING_STATUSES: FindingStatus[] = ['open', 'acknowledged', 'closed'];
const SEVERITIES: FindingSeverity[] = ['critical', 'high', 'medium', 'low'];

function num(value: unknown): number {
  return Number(value);
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : String(value ?? '');
}

function asControlStatus(value: unknown): ControlStatus {
  return STATUSES.includes(value as ControlStatus) ? (value as ControlStatus) : 'not_assessed';
}

function asRunner(value: unknown): ScriptRunner {
  return RUNNERS.includes(value as ScriptRunner) ? (value as ScriptRunner) : 'winrm';
}

function asFindingStatus(value: unknown): FindingStatus {
  return FINDING_STATUSES.includes(value as FindingStatus)
    ? (value as FindingStatus)
    : 'open';
}

function asSeverity(value: unknown): FindingSeverity {
  return SEVERITIES.includes(value as FindingSeverity) ? (value as FindingSeverity) : 'medium';
}

function mapScript(row: Record<string, unknown>): AdhicsScript {
  return {
    id: num(row.id),
    controlId: num(row.control_id),
    controlCode: str(row.control_code ?? row.code ?? ''),
    name: str(row.name),
    description: str(row.description),
    runner: asRunner(row.runner),
    severity: asSeverity(row.severity),
    deviceTypeIds: str(row.device_type_ids).split(',').filter(Boolean).map(Number),
    enabled: Number(row.enabled) === 1,
    timeoutSec: num(row.timeout_sec),
    body: str(row.body),
    aiApproval: row.ai_approved_by
      ? { by: str(row.ai_approved_by), at: str(row.ai_approved_at) }
      : null,
  };
}

export function listAdhicsTree(): AdhicsDomain[] {
  const db = getDb();
  const domainRows = db
    .prepare('SELECT id, code, name FROM adhics_domains ORDER BY CAST(code AS INTEGER), code')
    .all();
  const familyRows = db
    .prepare(
      `SELECT f.id, f.domain_id, f.code, f.title,
              EXISTS (SELECT 1 FROM adhics_controls c WHERE c.family_id = f.id) AS has_controls
         FROM adhics_families f ORDER BY f.domain_id, f.code`,
    )
    .all();
  const controlRows = db
    .prepare(
      `SELECT c.*,
              (SELECT COUNT(*) FROM assessment_scripts s WHERE s.control_id = c.id) AS script_count,
              (SELECT COUNT(*) FROM current_documents d WHERE d.control_id = c.id)
                AS document_count,
              r.result AS review_result, r.documents_changed,
              (SELECT COUNT(*) FROM findings f
                 JOIN applicable_checks ac
                   ON ac.script_id = f.script_id AND ac.asset_id = f.asset_id
                 JOIN assessment_scripts s ON s.id = f.script_id
                WHERE s.control_id = c.id AND f.status != 'closed') AS finding_count
         FROM scoped_controls c
         LEFT JOIN current_reviews r ON r.control_id = c.id
         ORDER BY c.family_id, c.code`,
    )
    .all();
  const outcomes = new Map(
    getCurrentState().controls.map(({ code, status, reason }) => [code, { status, reason }]),
  );
  const scriptsByControl = new Map<number, AdhicsScript[]>();
  for (const script of listScripts()) {
    const list = scriptsByControl.get(script.controlId) ?? [];
    list.push(script);
    scriptsByControl.set(script.controlId, list);
  }

  const controlsByFamily = new Map<number, AdhicsControl[]>();
  for (const row of controlRows) {
    const id = num(row.id);
    const familyId = num(row.family_id);
    const control: AdhicsControl = {
      id,
      familyId,
      code: str(row.code),
      title: str(row.title),
      tags: str(row.tags),
      description: str(row.description),
      status: asControlStatus(row.status),
      category: row.category as ControlCategory,
      technical: Number(row.technical) === 1,
      needsEvidence: Number(row.needs_evidence) === 1,
      requirement: str(row.requirement),
      dependsOn: serviceDependency(str(row.code)),
      notApplicable: mapNotApplicable(row),
      scriptCount: num(row.script_count),
      findingCount: num(row.finding_count),
      documentCount: num(row.document_count),
      review: row.review_result
        ? {
            result: row.review_result as ReviewResult,
            documentsChanged: num(row.documents_changed) === 1,
          }
        : null,
      outcome: outcomes.get(str(row.code)) ?? null,
      scripts: scriptsByControl.get(id) ?? [],
    };
    const list = controlsByFamily.get(familyId) ?? [];
    list.push(control);
    controlsByFamily.set(familyId, list);
  }

  // Hide a family or domain when every control in it is outside the facility's categories.
  const familiesByDomain = new Map<number, AdhicsFamily[]>();
  const domainsWithFamilies = new Set<number>();
  for (const row of familyRows) {
    const id = num(row.id);
    const domainId = num(row.domain_id);
    domainsWithFamilies.add(domainId);
    if (Number(row.has_controls) === 1 && !controlsByFamily.has(id)) {
      continue;
    }
    const family: AdhicsFamily = {
      id,
      domainId,
      code: str(row.code),
      title: str(row.title),
      controls: controlsByFamily.get(id) ?? [],
    };
    const list = familiesByDomain.get(domainId) ?? [];
    list.push(family);
    familiesByDomain.set(domainId, list);
  }

  return domainRows
    .map((row) => ({
      id: num(row.id),
      code: str(row.code),
      name: str(row.name),
      families: familiesByDomain.get(num(row.id)) ?? [],
    }))
    .filter((domain) => domain.families.length > 0 || !domainsWithFamilies.has(domain.id));
}

/** Controls a check can belong to. */
export function listLeafControls(): LeafControlOption[] {
  return getDb()
    .prepare(
      `SELECT c.id, c.code, c.title, c.not_applicable_reason,
              'Domain ' || d.code || ' – ' || d.name AS domain_label
         FROM scoped_controls c
         JOIN adhics_families f ON f.id = c.family_id
         JOIN adhics_domains d ON d.id = f.domain_id
        WHERE c.technical = 1
         ORDER BY CAST(d.code AS INTEGER), c.code`,
    )
    .all()
    .map((row) => ({
      id: num(row.id),
      code: str(row.code),
      title: str(row.title),
      domainLabel: str(row.domain_label),
      notApplicable: row.not_applicable_reason !== null,
    }));
}

export function listScripts(): AdhicsScript[] {
  return getDb()
    .prepare(
      `SELECT s.id, s.control_id, c.code AS control_code, s.name, s.description, s.runner,
              s.severity, s.enabled, s.timeout_sec, s.body, s.ai_approved_by, s.ai_approved_at,
              (SELECT GROUP_CONCAT(t.category_id) FROM script_device_types t
                WHERE t.script_id = s.id) AS device_type_ids
         FROM assessment_scripts s
         JOIN scoped_controls c ON c.id = s.control_id
         ORDER BY c.code, s.name`,
    )
    .all()
    .map(mapScript);
}

export function saveDomain(input: { id?: number; code: string; name: string }): AdhicsDomain[] {
  const code = input.code.trim();
  const name = input.name.trim();
  if (!code || !name) {
    throw new Error('Domain code and name are required.');
  }
  const db = getDb();
  if (input.id) {
    db.prepare('UPDATE adhics_domains SET code = ?, name = ? WHERE id = ?').run(code, name, input.id);
  } else {
    db.prepare('INSERT INTO adhics_domains (code, name) VALUES (?, ?)').run(code, name);
  }
  return listAdhicsTree();
}

export function deleteDomain(id: number): AdhicsDomain[] {
  const child = getDb()
    .prepare('SELECT id FROM adhics_families WHERE domain_id = ? LIMIT 1')
    .get(id);
  if (child) {
    throw new Error('Cannot delete this domain while families still use it.');
  }
  getDb().prepare('DELETE FROM adhics_domains WHERE id = ?').run(id);
  return listAdhicsTree();
}

export function saveFamily(input: {
  id?: number;
  domainId: number;
  code: string;
  title: string;
}): AdhicsDomain[] {
  const code = input.code.trim();
  const title = input.title.trim();
  if (!FAMILY_CODE.test(code)) {
    throw new Error('Family code must look like CO 1.');
  }
  if (!title) {
    throw new Error('Family title is required.');
  }
  const db = getDb();
  const domain = db.prepare('SELECT id FROM adhics_domains WHERE id = ?').get(input.domainId);
  if (!domain) {
    throw new Error('Domain not found.');
  }
  if (input.id) {
    db.prepare('UPDATE adhics_families SET domain_id = ?, code = ?, title = ? WHERE id = ?').run(
      input.domainId,
      code,
      title,
      input.id,
    );
  } else {
    db.prepare('INSERT INTO adhics_families (domain_id, code, title) VALUES (?, ?, ?)').run(
      input.domainId,
      code,
      title,
    );
  }
  return listAdhicsTree();
}

export function deleteFamily(id: number): AdhicsDomain[] {
  const child = getDb()
    .prepare('SELECT id FROM adhics_controls WHERE family_id = ? LIMIT 1')
    .get(id);
  if (child) {
    throw new Error('Cannot delete this family while controls still use it.');
  }
  getDb().prepare('DELETE FROM adhics_families WHERE id = ?').run(id);
  return listAdhicsTree();
}

export function saveControl(input: {
  id?: number;
  familyId: number;
  code: string;
  title: string;
  tags: string;
  description: string;
  status: ControlStatus;
  category: ControlCategory;
}): AdhicsDomain[] {
  const code = input.code.trim();
  const title = input.title.trim();
  if (!LEAF_CODE.test(code)) {
    throw new Error('Control ID must be a dotted leaf such as CO 1.2.');
  }
  if (!title) {
    throw new Error('Control title is required.');
  }
  const db = getDb();
  const family = db.prepare('SELECT id FROM adhics_families WHERE id = ?').get(input.familyId);
  if (!family) {
    throw new Error('Family not found.');
  }
  if (!(input.category in CATEGORY_LABELS)) {
    throw new Error('Choose the control category.');
  }
  const status = asControlStatus(input.status);
  const tags = input.tags.trim();
  const description = input.description.trim();
  if (input.id) {
    db.prepare(
      `UPDATE adhics_controls
          SET family_id = ?, code = ?, title = ?, tags = ?, description = ?, status = ?, category = ?
        WHERE id = ?`,
    ).run(input.familyId, code, title, tags, description, status, input.category, input.id);
  } else {
    db.prepare(
      `INSERT INTO adhics_controls (family_id, code, title, tags, description, status, category)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(input.familyId, code, title, tags, description, status, input.category);
  }
  return listAdhicsTree();
}

export function deleteControl(id: number): AdhicsDomain[] {
  const child = getDb()
    .prepare('SELECT id FROM assessment_scripts WHERE control_id = ? LIMIT 1')
    .get(id);
  if (child) {
    throw new Error('Cannot delete this control while scripts still use it.');
  }
  requireNoEvidence(id);
  getDb().prepare('DELETE FROM adhics_controls WHERE id = ?').run(id);
  return listAdhicsTree();
}

function requireTechnicalControl(controlId: number): void {
  const row = getDb()
    .prepare('SELECT code, technical FROM adhics_controls WHERE id = ?')
    .get(controlId);
  if (!row) {
    throw new Error('Control not found.');
  }
  if (!LEAF_CODE.test(str(row.code))) {
    throw new Error('Checks can only be assigned to a dotted control such as CO 1.2.');
  }
  if (Number(row.technical) !== 1) {
    throw new Error(`${str(row.code)} is non-technical. Checks belong to technical controls.`);
  }
}

function saveDeviceTypes(scriptId: number, deviceTypeIds: number[]): void {
  const db = getDb();
  db.prepare('DELETE FROM script_device_types WHERE script_id = ?').run(scriptId);
  const insert = db.prepare(
    'INSERT INTO script_device_types (script_id, category_id) VALUES (?, ?)',
  );
  new Set(deviceTypeIds).forEach((id) => insert.run(scriptId, id));
}

/** `approvedAiBy` is who approved the script, when the AI just wrote it. */
export function saveScript(
  input: ScriptInput,
  approvedAiBy: string | null = null,
): AdhicsScript[] {
  const name = input.name.trim();
  if (!name) {
    throw new Error('Check name is required.');
  }
  if (!RUNNERS.includes(input.runner)) {
    throw new Error('Choose how the check is done.');
  }
  if (!SEVERITIES.includes(input.severity)) {
    throw new Error('Choose a severity.');
  }
  if (input.deviceTypeIds.length === 0) {
    throw new Error('Choose at least one device type.');
  }
  requireTechnicalControl(input.controlId);
  const values = [
    input.controlId,
    name,
    input.description.trim(),
    input.runner,
    input.severity,
    input.enabled ? 1 : 0,
    Math.max(1, Math.floor(input.timeoutSec) || 30),
    input.runner === 'manual' ? '' : input.body,
  ];
  const db = getDb();
  const save = db.transaction(() => {
    let id = input.id;
    if (id) {
      db.prepare(
        `UPDATE assessment_scripts
            SET control_id = ?, name = ?, description = ?, runner = ?, severity = ?, enabled = ?,
                timeout_sec = ?, body = ?
          WHERE id = ?`,
      ).run(...values, id);
      db.prepare('UPDATE findings SET title = ?, severity = ? WHERE script_id = ?').run(
        name,
        input.severity,
        id,
      );
    } else {
      id = db
        .prepare(
          `INSERT INTO assessment_scripts
             (control_id, name, description, runner, severity, enabled, timeout_sec, body)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(...values).lastInsertRowid;
    }
    saveDeviceTypes(id, input.deviceTypeIds);
    if (approvedAiBy || input.runner === 'manual') {
      const approvedAt = approvedAiBy && new Date().toISOString();
      db.prepare(
        'UPDATE assessment_scripts SET ai_approved_by = ?, ai_approved_at = ? WHERE id = ?',
      ).run(approvedAiBy, approvedAt, id);
    }
  });
  save(undefined);
  return listScripts();
}

export function deleteScript(id: number): AdhicsScript[] {
  requireScriptNotInProgress(id);
  getDb().prepare('DELETE FROM assessment_scripts WHERE id = ?').run(id);
  return listScripts();
}

export function listFindings(): AdhicsFinding[] {
  return getDb()
    .prepare(
      `SELECT f.id, f.script_id, c.id AS control_id, c.code AS control_code,
              'Domain ' || d.code || ' – ' || d.name AS domain_label,
              f.title, f.severity, f.status, f.asset_id, f.opened_at,
              COALESCE(a.name, a.hostname) AS hostname, a.ipv4, c.description
         FROM findings f
         JOIN applicable_checks ac ON ac.script_id = f.script_id AND ac.asset_id = f.asset_id
         JOIN assessment_scripts s ON s.id = f.script_id
         JOIN adhics_controls c ON c.id = s.control_id
         JOIN adhics_families fam ON fam.id = c.family_id
         JOIN adhics_domains d ON d.id = fam.domain_id
         JOIN assets a ON a.id = f.asset_id
         ORDER BY CAST(d.code AS INTEGER), c.code, f.id`,
    )
    .all()
    .map((row) => ({
      id: num(row.id),
      scriptId: num(row.script_id),
      controlId: num(row.control_id),
      controlCode: str(row.control_code),
      domainLabel: str(row.domain_label),
      title: str(row.title),
      severity: asSeverity(row.severity),
      status: asFindingStatus(row.status),
      assetId: num(row.asset_id),
      hostname: row.hostname === null || row.hostname === undefined ? null : str(row.hostname),
      ipv4: str(row.ipv4),
      openedAt: str(row.opened_at),
      description: str(row.description),
    }));
}

export function updateFindingStatus(id: number, status: FindingStatus): AdhicsFinding[] {
  if (!FINDING_STATUSES.includes(status)) {
    throw new Error('Invalid finding status.');
  }
  const row = getDb().prepare('SELECT id FROM findings WHERE id = ?').get(id);
  if (!row) {
    throw new Error('Finding not found.');
  }
  getDb().prepare('UPDATE findings SET status = ? WHERE id = ?').run(status, id);
  return listFindings();
}
