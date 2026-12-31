import { LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** Shows that the AI is working, and cancels it. */
export function CancelAiButton({ label, onCancel }: { label: string; onCancel: () => void }) {
  return (
    <Button size="sm" variant="outline" onClick={onCancel}>
      <LoaderCircle className="animate-spin" aria-hidden />
      {label}… Cancel
    </Button>
  );
}
