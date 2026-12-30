import { updateOpenAssessments } from '../assessment/coverage';
import { getDb } from '../db/client';
import type { ControlCategory, NotApplicable } from '../shared/adhics-types';
import { LEVEL_LABELS } from '../shared/adhics-types';

export function getFacilityLevel(): ControlCategory {
  const row = getDb().prepare(`SELECT value FROM app_meta WHERE key = 'adhics_level'`).get();
  return row?.value as ControlCategory;
}

/** Controls outside the level are hidden, not deleted, and return if it is raised again. */
export function setFacilityLevel(level: ControlCategory): void {
  if (!(level in LEVEL_LABELS)) {
    throw new Error('Choose Basic, Transitional or Advanced.');
  }
  getDb().prepare(`UPDATE app_meta SET value = ? WHERE key = 'adhics_level'`).run(level);
}

/** How many controls each category has, whichever level is selected. */
export function countControlsByCategory(): Record<ControlCategory, number> {
  const counts: Record<ControlCategory, number> = { basic: 0, transitional: 0, advanced: 0 };
  getDb()
    .prepare('SELECT category, COUNT(*) AS n FROM adhics_controls GROUP BY category')
    .all()
    .forEach((row) => {
      counts[row.category as ControlCategory] = Number(row.n);
    });
  return counts;
}

export function requireControl(id: number): { code: string; title: string } {
  const row = getDb().prepare('SELECT code, title FROM adhics_controls WHERE id = ?').get(id);
  if (!row) {
    throw new Error('Control not found.');
  }
  return { code: String(row.code), title: String(row.title) };
}

/** Applies to new assessments. Those already started keep the settings they copied. */
export function saveControlSettings(input: {
  id: number;
  technical: boolean;
  needsEvidence: boolean;
}): void {
  requireControl(input.id);
  getDb()
    .prepare('UPDATE adhics_controls SET technical = ?, needs_evidence = ? WHERE id = ?')
    .run(input.technical ? 1 : 0, input.needsEvidence ? 1 : 0, input.id);
}

/** Marks a control Not applicable with a reason. A null reason makes it apply again. */
export function setNotApplicable(id: number, reason: string | null, username: string): void {
  requireControl(id);
  const text = reason === null ? null : reason.trim();
  if (text === '') {
    throw new Error('Enter the reason this control does not apply.');
  }
  const db = getDb();
  const save = db.transaction(() => {
    db.prepare(
      `UPDATE adhics_controls
          SET not_applicable_reason = ?, not_applicable_by = ?, not_applicable_at = ?
        WHERE id = ?`,
    ).run(text, text && username, text && new Date().toISOString(), id);
    updateOpenAssessments(id, text === null);
  });
  save(undefined);
}

export function mapNotApplicable(row: Record<string, unknown>): NotApplicable | null {
  if (row.not_applicable_reason === null) {
    return null;
  }
  return {
    reason: String(row.not_applicable_reason),
    markedBy: String(row.not_applicable_by),
    markedAt: String(row.not_applicable_at),
  };
}
