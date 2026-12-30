import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { Asset } from '../../shared/asset-types';

const OPTIONS: Array<{ value: string; inDomain: boolean | null; label: string }> = [
  { value: 'yes', inDomain: true, label: 'Yes' },
  { value: 'no', inDomain: false, label: 'No' },
  { value: 'unknown', inDomain: null, label: 'Not known' },
];

function optionFor(inDomain: boolean | null) {
  return OPTIONS.find((option) => option.inDomain === inDomain) ?? OPTIONS[2];
}

export function domainLabel(inDomain: boolean | null): string {
  return optionFor(inDomain).label;
}

type DomainSelectProps = {
  asset: Asset;
  canEdit: boolean;
  onChange: (inDomain: boolean | null) => void;
};

/** Whether a device is in the Windows domain. Windows scripts run only on those that are. */
export function DomainSelect({ asset, canEdit, onChange }: DomainSelectProps) {
  const { value, label } = optionFor(asset.inDomain);
  if (!canEdit) {
    return label;
  }
  return (
    <Select
      value={value}
      onValueChange={(next) =>
        onChange(OPTIONS.find((option) => option.value === next)?.inDomain ?? null)
      }
    >
      <SelectTrigger className="h-8 w-[115px]" aria-label={`${asset.ipv4} is in the domain`}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {OPTIONS.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
