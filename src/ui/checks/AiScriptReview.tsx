import { TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { findChangingCommands } from './changing-commands';

type AiScriptReviewProps = {
  body: string;
  explanation: string;
  approved: boolean;
  onApprovedChange: (approved: boolean) => void;
  onDiscard: () => void;
};

/** Explains a script the AI wrote. It can be saved only after the administrator approves it. */
export function AiScriptReview({
  body,
  explanation,
  approved,
  onApprovedChange,
  onDiscard,
}: AiScriptReviewProps) {
  const changing = findChangingCommands(body);
  return (
    <div className="space-y-3 rounded-md border bg-muted/50 p-4 text-sm">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <p className="font-medium">Written by AI, not saved yet</p>
          <p>{explanation}</p>
        </div>
        <Button size="sm" variant="outline" onClick={onDiscard}>
          Discard
        </Button>
      </div>
      {changing.length > 0 ? (
        <p className="flex gap-2 text-destructive" role="alert">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>
            Check these commands, because they may change something:{' '}
            <span className="font-mono text-xs">{changing.join(', ')}</span>
          </span>
        </p>
      ) : null}
      <Label className="flex cursor-pointer items-start gap-2 font-normal leading-snug">
        <Checkbox
          checked={approved}
          onCheckedChange={(checked) => onApprovedChange(checked === true)}
        />
        I have read the script. It only reads settings, and it matches the description.
      </Label>
    </div>
  );
}
