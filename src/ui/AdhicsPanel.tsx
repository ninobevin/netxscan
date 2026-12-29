import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import type {
  AdhicsControl,
  AdhicsDomain,
  AdhicsTreeResult,
  ControlCategory,
} from '../shared/adhics-types';
import { LEVEL_LABELS } from '../shared/adhics-types';
import type { Category } from '../shared/asset-types';
import type { PublicSession } from '../shared/auth-types';
import { CatalogEntryDialog, type CatalogEntry } from './adhics/CatalogEntryDialog';
import { ControlDialog } from './adhics/ControlDialog';
import { ControlTable } from './adhics/ControlTable';
import { ConfirmButton } from './assessments/ConfirmButton';

type AdhicsPanelProps = {
  session: PublicSession;
  onOpenScripts: (controlCode: string) => void;
};

const FILTERS: Record<string, { label: string; matches: (control: AdhicsControl) => boolean }> = {
  all: { label: 'All controls', matches: () => true },
  technical: { label: 'Technical', matches: (control) => control.technical },
  nonTechnical: { label: 'Non-technical', matches: (control) => !control.technical },
  notCompliant: {
    label: 'Not compliant',
    matches: (control) => control.outcome?.status === 'not_compliant',
  },
  noChecks: {
    label: 'Technical without checks',
    matches: (control) =>
      control.technical &&
      !control.notApplicable &&
      !control.scripts.some((check) => check.enabled),
  },
  noDocuments: {
    label: 'Without documents',
    matches: (control) =>
      (!control.technical || control.needsEvidence) &&
      !control.notApplicable &&
      control.documentCount === 0,
  },
  notReviewed: {
    label: 'Documents to review',
    matches: (control) =>
      (!control.technical || control.needsEvidence) &&
      !control.notApplicable &&
      control.documentCount > 0 &&
      (control.review === null || control.review.documentsChanged),
  },
  notApplicable: {
    label: 'Not applicable',
    matches: (control) => control.notApplicable !== null,
  },
  mayNotApply: {
    label: 'May not apply',
    matches: (control) => control.dependsOn !== null && !control.notApplicable,
  },
};

function controlsOf(domains: AdhicsDomain[]): AdhicsControl[] {
  return domains.flatMap((domain) => domain.families.flatMap((family) => family.controls));
}

function countLabel(count: number): string {
  return count === 1 ? '1 control' : `${count} controls`;
}

/** Keeps the matching controls, and only the domains and families that have any. */
function filterDomains(
  domains: AdhicsDomain[],
  matches: (control: AdhicsControl) => boolean,
): AdhicsDomain[] {
  return domains
    .map((domain) => ({
      ...domain,
      families: domain.families
        .map((family) => ({ ...family, controls: family.controls.filter(matches) }))
        .filter((family) => family.controls.length > 0),
    }))
    .filter((domain) => domain.families.length > 0);
}

export function AdhicsPanel({ session, onOpenScripts }: AdhicsPanelProps) {
  const isAdmin = session.role === 'administrator';
  const [domains, setDomains] = useState<AdhicsDomain[]>([]);
  const [deviceTypes, setDeviceTypes] = useState<Category[]>([]);
  const [level, setLevel] = useState<ControlCategory | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [expanded, setExpanded] = useState<string[]>([]);
  const [editing, setEditing] = useState(false);
  const [entry, setEntry] = useState<CatalogEntry | null>(null);
  const [openedId, setOpenedId] = useState<number | null>(null);

  const load = useCallback(async () => {
    const [tree, types, facility] = await Promise.all([
      window.netxscan.getAdhicsTree(),
      window.netxscan.listCategories(),
      window.netxscan.getFacilityLevel(),
    ]);
    if (!tree.ok || !types.ok || !facility.ok) {
      toast.error('The ADHICS controls could not be loaded.');
      return;
    }
    setDomains(tree.domains);
    setDeviceTypes(types.categories);
    setLevel(facility.level);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async (request: Promise<AdhicsTreeResult>, success: string) => {
    const result = await request;
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setDomains(result.domains);
    toast.success(success);
  };

  const search = query.trim().toLowerCase();
  const filtering = search !== '' || filter !== 'all';
  const shown = filtering
    ? filterDomains(
        domains,
        (control) =>
          FILTERS[filter].matches(control) &&
          `${control.code} ${control.title}`.toLowerCase().includes(search),
      )
    : domains;
  const allControls = controlsOf(domains);
  const opened = allControls.find((control) => control.id === openedId);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex-row flex-wrap items-start justify-between gap-4 space-y-0">
          <div className="space-y-1.5">
            <CardTitle className="text-lg">ADHICS controls</CardTitle>
            <CardDescription>
              {level
                ? `${countLabel(allControls.length)}: ${LEVEL_LABELS[level]}. ${
                    isAdmin ? 'Change the categories in Settings.' : ''
                  }`
                : 'Loading…'}
            </CardDescription>
          </div>
          {isAdmin ? (
            <div className="flex items-center gap-2">
              <Switch id="edit-list" checked={editing} onCheckedChange={setEditing} />
              <Label htmlFor="edit-list">Edit the list</Label>
            </div>
          ) : null}
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          <Input
            className="max-w-xs"
            aria-label="Search controls"
            placeholder="Search by number or title"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <Select value={filter} onValueChange={setFilter}>
            <SelectTrigger className="w-60" aria-label="Show">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(FILTERS).map(([value, { label }]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {editing ? (
            <Button variant="outline" onClick={() => setEntry({ kind: 'domain' })}>
              Add domain
            </Button>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0 px-6">
          {level && shown.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No control matches.</p>
          ) : null}
          <Accordion
            type="multiple"
            value={filtering ? shown.map((domain) => String(domain.id)) : expanded}
            onValueChange={filtering ? undefined : setExpanded}
          >
            {shown.map((domain) => (
              <AccordionItem
                key={domain.id}
                value={String(domain.id)}
                className="last:border-b-0"
              >
                <AccordionTrigger className="gap-3">
                  <span className="flex-1 text-base">
                    {domain.code}. {domain.name}
                  </span>
                  <Badge variant="secondary">{countLabel(controlsOf([domain]).length)}</Badge>
                </AccordionTrigger>
                <AccordionContent className="space-y-6">
                  {editing ? (
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setEntry({ kind: 'family', domainId: domain.id })}
                      >
                        Add family
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setEntry({ kind: 'domain', item: domain })}
                      >
                        Edit domain
                      </Button>
                      <ConfirmButton
                        label="Delete domain"
                        size="sm"
                        variant="outline"
                        destructive
                        title={`Delete domain ${domain.code}?`}
                        description="A domain can only be deleted when it has no families."
                        confirmLabel="Delete"
                        onConfirm={() =>
                          void save(
                            window.netxscan.deleteAdhicsDomain(domain.id),
                            'Domain deleted.',
                          )
                        }
                      />
                    </div>
                  ) : null}
                  {domain.families.map((family) => (
                    <section key={family.id} className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold">
                          {family.code} {family.title}
                        </h3>
                        {editing ? (
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setEntry({ kind: 'control', familyId: family.id })}
                            >
                              Add control
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                setEntry({ kind: 'family', domainId: domain.id, item: family })
                              }
                            >
                              Edit family
                            </Button>
                            <ConfirmButton
                              label="Delete family"
                              size="sm"
                              variant="outline"
                              destructive
                              title={`Delete ${family.code}?`}
                              description="A family can only be deleted when it has no controls."
                              confirmLabel="Delete"
                              onConfirm={() =>
                                void save(
                                  window.netxscan.deleteAdhicsFamily(family.id),
                                  'Family deleted.',
                                )
                              }
                            />
                          </div>
                        ) : null}
                      </div>
                      <ControlTable
                        controls={family.controls}
                        editing={editing}
                        onOpen={(control) => setOpenedId(control.id)}
                        onEdit={(control) =>
                          setEntry({ kind: 'control', familyId: family.id, item: control })
                        }
                        onDelete={(control) =>
                          void save(
                            window.netxscan.deleteAdhicsControl(control.id),
                            `${control.code} deleted.`,
                          )
                        }
                      />
                    </section>
                  ))}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </CardContent>
      </Card>

      {opened ? (
        <ControlDialog
          control={opened}
          deviceTypes={deviceTypes}
          isAdmin={isAdmin}
          onSave={(request, success) => void save(request, success)}
          onOpenChecks={onOpenScripts}
          onEvidenceChange={() => void load()}
          onClose={() => setOpenedId(null)}
        />
      ) : null}
      {entry ? (
        <CatalogEntryDialog
          entry={entry}
          onClose={() => setEntry(null)}
          onSaved={(next) => {
            setDomains(next);
            setEntry(null);
          }}
        />
      ) : null}
    </div>
  );
}
