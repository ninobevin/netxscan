import { Button } from '@/components/ui/button';
import type { Asset } from '../../shared/asset-types';
import { deviceLabel } from '../assessments/format';

type DuplicateHintProps = {
  asset: Asset;
  assets: Asset[];
  /** Null when the user may not merge devices. */
  onMerge: ((ids: number[]) => void) | null;
};

/** Says when another inventory entry is the same device, and offers to merge them. */
export function DuplicateHint({ asset, assets, onMerge }: DuplicateHintProps) {
  const other = assets.find((item) => item.id === asset.duplicateOfId);
  if (!other) {
    return null;
  }
  return (
    <p className="text-xs text-amber-800">
      Same device as {deviceLabel(other)} ({other.ipv4}).{' '}
      {onMerge ? (
        <Button
          variant="link"
          className="h-auto p-0 text-xs"
          onClick={() => onMerge([asset.id, other.id])}
        >
          Merge
        </Button>
      ) : null}
    </p>
  );
}
