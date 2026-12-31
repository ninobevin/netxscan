import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { AssessedControl } from '../../shared/assessment-types';
import type { ControlReview } from '../../shared/evidence-types';
import { REVIEW_RESULT_LABELS, reviewerLabel } from '../../shared/evidence-types';
import { DocumentsChangedNote } from '../evidence/DocumentsChangedNote';
import { DocumentVersionLine } from '../evidence/DocumentVersionLine';
import { ReviewBadge } from '../evidence/ReviewBadge';
import { formatDateTime } from './format';

const FILTERS = {
  all: 'All controls',
  not_reviewed: 'Not reviewed',
  ...REVIEW_RESULT_LABELS,
};

type PoliciesAndEvidenceProps = {
  controls: AssessedControl[];
  finished: boolean;
};

/** The results of controls proven with documents. They are set on the ADHICS page, not here. */
export function PoliciesAndEvidence({ controls, finished }: PoliciesAndEvidenceProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [selectedId, setSelectedId] = useState(controls[0]?.controlId);

  const search = query.trim().toLowerCase();
  const shown = controls.filter(
    (control) =>
      (filter === 'all' || (control.review?.result ?? 'not_reviewed') === filter) &&
      `${control.code} ${control.title}`.toLowerCase().includes(search),
  );
  const selected = controls.find((control) => control.controlId === selectedId);

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {finished
          ? 'The results and files as they were when this assessment finished.'
          : 'These are the current results. Upload documents and set results on the ADHICS page. They are saved here when the assessment finishes.'}
      </p>
      <div className="grid items-start gap-4 lg:grid-cols-[20rem_1fr]">
        <Card>
          <CardContent className="space-y-2 p-3">
            <Input
              aria-label="Search controls"
              placeholder="Search controls"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <Select value={filter} onValueChange={setFilter}>
              <SelectTrigger aria-label="Show">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(FILTERS).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="max-h-[36rem] space-y-1 overflow-auto">
              {shown.map((control) => (
                <Button
                  key={control.controlId}
                  variant={control.controlId === selectedId ? 'secondary' : 'ghost'}
                  className="h-auto w-full flex-col items-start gap-1 whitespace-normal py-2 text-left"
                  aria-current={control.controlId === selectedId}
                  onClick={() => setSelectedId(control.controlId)}
                >
                  <span>
                    {control.code} {control.title}
                  </span>
                  <ReviewBadge
                    result={control.review?.result ?? null}
                    byAi={control.review?.byAi}
                  />
                </Button>
              ))}
              {shown.length === 0 ? (
                <p className="p-2 text-sm text-muted-foreground">No control matches.</p>
              ) : null}
            </div>
          </CardContent>
        </Card>
        {selected ? (
          <Card>
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-2">
                {selected.code} {selected.title}
                <ReviewBadge
                  result={selected.review?.result ?? null}
                  byAi={selected.review?.byAi}
                />
              </CardTitle>
              <CardDescription>
                {selected.technical
                  ? 'Technical control. This result covers only its documents.'
                  : 'Non-technical control, proven with documents.'}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <section className="space-y-2">
                <h3 className="text-sm font-semibold">What ADHICS requires</h3>
                <p className="max-h-48 overflow-y-auto whitespace-pre-line rounded-md bg-muted/50 p-3 text-sm">
                  {selected.requirement || 'No text for this control.'}
                </p>
              </section>
              {selected.review ? <ReviewDetails review={selected.review} /> : null}
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}

function ReviewDetails({ review }: { review: ControlReview }) {
  return (
    <section className="space-y-3">
      <h3 className="text-sm font-semibold">What the result is based on</h3>
      <p className="text-sm text-muted-foreground">
        Set by {reviewerLabel(review)}, {formatDateTime(review.reviewedAt)}
      </p>
      {review.documentsChanged ? <DocumentsChangedNote /> : null}
      {review.documents.length === 0 ? <p className="text-sm">No documents.</p> : null}
      {review.documents.map((document) => (
        <div key={document.id} className="rounded-md border p-3">
          <p className="text-sm font-medium">
            {document.title}
            {document.keptOut ? ' (not read by AI)' : ''}
          </p>
          <DocumentVersionLine version={document} />
        </div>
      ))}
      {review.note ? <p className="whitespace-pre-line text-sm">Note: {review.note}</p> : null}
    </section>
  );
}
