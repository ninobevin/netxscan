import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import type { ScriptRunner } from '../../shared/adhics-types';
import { METHOD_LABELS } from '../../shared/adhics-types';
import { ALL_METHODS } from '../../shared/assessment-types';

type CheckTypePickerProps = {
  selected: ScriptRunner[];
  onChange: (selected: ScriptRunner[]) => void;
};

export function CheckTypePicker({ selected, onChange }: CheckTypePickerProps) {
  const toggle = (method: ScriptRunner, checked: boolean) =>
    onChange(checked ? [...selected, method] : selected.filter((item) => item !== method));

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">Types of device checks to include</legend>
      {ALL_METHODS.map((method) => (
        <div key={method} className="flex items-center gap-2">
          <Checkbox
            id={`check-type-${method}`}
            checked={selected.includes(method)}
            onCheckedChange={(checked) => toggle(method, checked === true)}
          />
          <Label htmlFor={`check-type-${method}`} className="font-normal">
            {METHOD_LABELS[method]}
          </Label>
        </div>
      ))}
      {selected.length === 0 ? (
        <p className="text-sm text-destructive">Choose at least one type.</p>
      ) : null}
      {selected.length > 0 && selected.length < ALL_METHODS.length ? (
        <p className="text-sm text-muted-foreground">
          The other types are left out, and the assessment and its report will say so.
        </p>
      ) : null}
    </fieldset>
  );
}
