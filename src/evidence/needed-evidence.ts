import type { AiQuestion } from '../ai/ask-ai';
import { getDb } from '../db/client';
import type { DocumentType, NeededEvidence, NeededItem } from '../shared/evidence-types';
import { DOCUMENT_TYPE_LABELS } from '../shared/evidence-types';

export type EvidenceControl = { code: string; title: string; requirement: string };

const INSTRUCTIONS = `You help a small clinic prepare for an audit against the ADHICS health information security standard. For one control, list the documents the clinic should upload to prove that it meets the requirement.

- List only what the requirement needs, usually 2 to 6 items. Combine what one document can cover.
- Include proof that the rule is followed, such as signed forms or records, and not only the policy.
- Never ask for patient records.
- Write for staff who are not security experts. Details: what the document must contain, in one or two short sentences.
- type is 'policy' for policies and procedures, 'form' for forms people fill in, 'log' for records over time, and 'other' for anything else.`;

const SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: Object.keys(DOCUMENT_TYPE_LABELS) },
          title: { type: 'string', description: 'The document, in a few words.' },
          details: { type: 'string' },
        },
        required: ['type', 'title', 'details'],
        additionalProperties: false,
      },
    },
  },
  required: ['items'],
  additionalProperties: false,
};

export function controlText({ code, title, requirement }: EvidenceControl): string {
  return `ADHICS control: ${code} ${title}\n\nRequirement:\n${requirement}`;
}

export function neededEvidenceQuestion(control: EvidenceControl): Omit<AiQuestion, 'signal'> {
  return { instructions: INSTRUCTIONS, prompt: controlText(control), schema: SCHEMA };
}

function isNeededItem(value: unknown): value is NeededItem {
  const item = value as Partial<NeededItem> | null;
  return (
    typeof item?.title === 'string' &&
    typeof item.details === 'string' &&
    Object.hasOwn(DOCUMENT_TYPE_LABELS, item.type as DocumentType)
  );
}

export function readNeededItems(answer: unknown): NeededItem[] {
  const items = (answer as { items?: unknown } | null)?.items;
  if (!Array.isArray(items) || items.length === 0 || !items.every(isNeededItem)) {
    throw new Error('The AI did not return a usable list. Try again.');
  }
  return items.map(({ type, title, details }) => ({ type, title, details }));
}

/** The saved list, or null if nobody asked for it yet. */
export function getNeededEvidence(controlId: number): NeededEvidence | null {
  const row = getDb()
    .prepare('SELECT needed_evidence FROM adhics_controls WHERE id = ?')
    .get(controlId);
  return row?.needed_evidence ? (JSON.parse(String(row.needed_evidence)) as NeededEvidence) : null;
}

export function saveNeededEvidence(
  controlId: number,
  items: NeededItem[],
  username: string,
): NeededEvidence {
  const needed = { items, askedBy: username, askedAt: new Date().toISOString() };
  getDb()
    .prepare('UPDATE adhics_controls SET needed_evidence = ? WHERE id = ?')
    .run(JSON.stringify(needed), controlId);
  return needed;
}
