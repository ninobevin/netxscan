import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

type SelectOrAddProps = {
  id: string;
  label: string;
  placeholder: string;
  options: Array<{ id: number; name: string }>;
  value: number | null;
  onChange: (id: number) => void;
  /** Saves a new option. Returns false if it could not be saved. */
  onAdd: (name: string) => Promise<boolean>;
  disabled?: boolean;
};

/** A list to choose from, with a New button for a name that is not in it yet. */
export function SelectOrAdd({
  id,
  label,
  placeholder,
  options,
  value,
  onChange,
  onAdd,
  disabled = false,
}: SelectOrAddProps) {
  const [newName, setNewName] = useState<string | null>(null);

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (await onAdd(newName ?? '')) {
      setNewName(null);
    }
  };

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {newName === null ? (
        <div className="flex gap-2">
          <Select
            value={value === null ? '' : String(value)}
            onValueChange={(next) => onChange(Number(next))}
            disabled={disabled || options.length === 0}
          >
            <SelectTrigger id={id}>
              <SelectValue placeholder={placeholder} />
            </SelectTrigger>
            <SelectContent>
              {options.map((option) => (
                <SelectItem key={option.id} value={String(option.id)}>
                  {option.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            disabled={disabled}
            aria-label={`New ${label.toLowerCase()}`}
            onClick={() => setNewName('')}
          >
            New
          </Button>
        </div>
      ) : (
        <form className="flex gap-2" onSubmit={(event) => void add(event)}>
          <Input
            id={id}
            autoFocus
            placeholder={`New ${label.toLowerCase()} name`}
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
          />
          <Button type="submit" disabled={!newName.trim()}>
            Add
          </Button>
          <Button type="button" variant="ghost" onClick={() => setNewName(null)}>
            Cancel
          </Button>
        </form>
      )}
    </div>
  );
}
