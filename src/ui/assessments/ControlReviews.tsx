import { useState } from 'react';
import { TriangleAlert } from 'lucide-react';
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
import { Separator } from '@/components/ui/separator';
import type { ControlReview, ReviewResult } from '../../shared/assessment-types';
import { REVIEW_RESULT_LABELS } from '../../shared/assessment-types';
import { ControlDocuments } from '../evidence/ControlDocuments';
import { DocumentVersionLine } from '../evidence/DocumentVersionLine';
import { formatDateTime } from './format';
import { ReviewBadge } from './ReviewBadge';
import { ReviewForm } from './ReviewForm';

const FILTERS = {
  all: 'All controls',
  not_reviewed: 'Not reviewed',
  ...REVIEW_RESULT_LABELS,
};

type ControlReviewsProps = {
  reviews: ControlReview[];
  finished: boolean;
  isAdmin: boolean;
  onReview: (reviewId: number, result: ReviewResult | null, note: string) => void;
  onMarkNotApplicable: (review: ControlReview) => void;
  onDocumentsChange: () => void;
};

/** The controls proven with documents. The list is on the left, and one control on the right. */
export function ControlReviews({
  reviews,
  finished,
  isAdmin,
  onReview,
  onMarkNotApplicable,
  onDocumentsChange,
}: ControlReviewsProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [selectedId, setSelectedId] = useState(reviews[0]?.id);

  const search = query.trim().toLowerCase();
  const shown = reviews.filter(
    (review) =>
      (filter === 'all' || (review.result ?? 'not_reviewed') === filter) &&
      `${review.code} ${review.title}`.toLowerCase().includes(search),
  );
  const selected = reviews.find((review) => review.id === selectedId);

  return (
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
            {shown.map((review) => (
              <Button
                key={review.id}
                variant={review.id === selectedId ? 'secondary' : 'ghost'}
                className="h-auto w-full flex-col items-start gap-1 whitespace-normal py-2 text-left"
                aria-current={review.id === selectedId}
                onClick={() => setSelectedId(review.id)}
              >
                <span>
                  {review.code} {review.title}
                </span>
                <ReviewBadge result={review.result} />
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
              <ReviewBadge result={selected.result} />
            </CardTitle>
            <CardDescription>
              {selected.technical
                ? 'Technical control. Review only the documents here. Its checks are under Devices.'
                : 'Non-technical control, proven with documents.'}
            </CardDescription>
            {selected.result ? (
              <p className="text-sm">
                Reviewed by {selected.reviewedBy}, {formatDateTime(selected.reviewedAt ?? '')}
              </p>
            ) : null}
            {selected.documentsChanged ? (
              <p className="flex gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                The documents changed after this review. Review them again to include the change.
              </p>
            ) : null}
          </CardHeader>
          <CardContent className="space-y-4">
            <section className="space-y-2">
              <h3 className="text-sm font-semibold">What ADHICS requires</h3>
              <p className="max-h-48 overflow-y-auto whitespace-pre-line rounded-md bg-muted/50 p-3 text-sm">
                {selected.requirement || 'No text for this control.'}
              </p>
            </section>
            <Separator />
            {finished ? (
              <RecordedReview review={selected} />
            ) : (
              <ControlDocuments
                controlId={selected.controlId}
                isAdmin={isAdmin}
                onChange={onDocumentsChange}
              />
            )}
            {!finished && isAdmin ? (
              <>
                <Separator />
                <ReviewForm
                  key={`${selected.id} ${selected.reviewedAt}`}
                  review={selected}
                  onSave={(result, note) => onReview(selected.id, result, note)}
                  onMarkNotApplicable={() => onMarkNotApplicable(selected)}
                />
              </>
            ) : null}
            {!finished && !isAdmin && selected.note ? (
              <p className="text-sm">Note: {selected.note}</p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

/** The documents and note as they were when the assessment finished. */
function RecordedReview({ review }: { review: ControlReview }) {
  return (
    <section className="space-y-3">
      <h3 className="text-sm font-semibold">Documents in this assessment</h3>
      {review.documents.length === 0 ? (
        <p className="text-sm text-muted-foreground">None.</p>
      ) : null}
      {review.documents.map((document) => (
        <div key={document.id} className="rounded-md border p-3">
          <p className="text-sm font-medium">{document.title}</p>
          <DocumentVersionLine version={document} />
        </div>
      ))}
      {review.note ? <p className="whitespace-pre-line text-sm">Note: {review.note}</p> : null}
    </section>
  );
}
