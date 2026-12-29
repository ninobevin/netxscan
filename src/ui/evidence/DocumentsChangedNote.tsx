import { TriangleAlert } from 'lucide-react';

export function DocumentsChangedNote() {
  return (
    <p className="flex gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
      The documents changed after this result. An administrator should review them again.
    </p>
  );
}
