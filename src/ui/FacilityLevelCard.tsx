import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { ControlCategory, FacilityLevelResult } from '../shared/adhics-types';
import { LEVEL_LABELS } from '../shared/adhics-types';

const LEVELS: ControlCategory[] = ['basic', 'transitional', 'advanced'];

/** Lets an administrator choose which ADHICS categories the facility is assessed on. */
export function FacilityLevelCard({ isAdmin }: { isAdmin: boolean }) {
  const [facility, setFacility] = useState<Extract<FacilityLevelResult, { ok: true }> | null>(
    null,
  );

  const apply = async (request: Promise<FacilityLevelResult>, success?: string) => {
    const result = await request;
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setFacility(result);
    if (success) {
      toast.success(success);
    }
  };

  useEffect(() => {
    void apply(window.netxscan.getFacilityLevel());
  }, []);

  if (!facility) {
    return null;
  }

  /** Each level includes the categories before it. */
  const controlCount = (level: ControlCategory) =>
    LEVELS.slice(0, LEVELS.indexOf(level) + 1).reduce(
      (total, category) => total + facility.counts[category],
      0,
    );

  return (
    <Card className="max-w-xl">
      <CardHeader>
        <CardTitle className="text-base">ADHICS control categories</CardTitle>
        <CardDescription>
          Controls outside these categories are hidden, not deleted. Assessments already started
          keep the categories they started with.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        <Label htmlFor="facility-level">Categories for this facility</Label>
        <Select
          value={facility.level}
          disabled={!isAdmin}
          onValueChange={(value) =>
            void apply(
              window.netxscan.setFacilityLevel(value as ControlCategory),
              'Control categories updated.',
            )
          }
        >
          <SelectTrigger id="facility-level">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {LEVELS.map((level) => (
              <SelectItem key={level} value={level}>
                {LEVEL_LABELS[level]} ({controlCount(level)} controls)
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </CardContent>
    </Card>
  );
}
