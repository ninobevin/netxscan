import { useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { CATEGORY_ICON_ALLOWLIST } from '../../shared/asset-types';
import type { CatalogResult, DeviceRule } from '../../shared/asset-types';
import { CategoryIcon } from '../CategoryIcon';
import { catalogStore, takeCatalog } from '../store/app-store';
import { useStore } from '../store/create-store';
import { SimpleSelect } from '../common/controls';

async function mutate(action: Promise<CatalogResult>, success: string): Promise<boolean> {
  const error = takeCatalog(await action);
  if (error) {
    toast.error(error);
    return false;
  }
  toast.success(success);
  return true;
}

type DialogProps = { open: boolean; onOpenChange: (open: boolean) => void };

export function DeviceTypesDialog({ open, onOpenChange }: DialogProps) {
  const categories = useStore(catalogStore, (catalog) => catalog?.categories) ?? [];
  const [editId, setEditId] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('Tag');

  const reset = () => {
    setEditId(null);
    setName('');
    setIcon('Tag');
  };
  const submit = async () => {
    if (await mutate(window.netxscan.saveCategory({ id: editId ?? undefined, name, icon }), editId ? 'Device type saved.' : 'Device type added.')) {
      reset();
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Device types</DialogTitle>
          <DialogDescription>Built-in types can be renamed but not deleted.</DialogDescription>
        </DialogHeader>
        <div className="max-h-72 space-y-1 overflow-y-auto">
          {categories.map((category) => (
            <div key={category.id} className="flex items-center gap-2 rounded-md px-2 py-1 hover:bg-muted/60">
              <CategoryIcon name={category.icon} />
              <span className="flex-1 text-sm">{category.name}</span>
              {category.builtin ? <span className="text-xs text-muted-foreground">built-in</span> : null}
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Edit ${category.name}`}
                onClick={() => {
                  setEditId(category.id);
                  setName(category.name);
                  setIcon(category.icon);
                }}
              >
                <Pencil />
              </Button>
              {!category.builtin ? (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Delete ${category.name}`}
                  onClick={() => void mutate(window.netxscan.deleteCategory(category.id), 'Device type deleted.')}
                >
                  <Trash2 />
                </Button>
              ) : null}
            </div>
          ))}
        </div>
        <form
          className="flex flex-wrap items-end gap-2 border-t pt-3"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="flex-1 space-y-1">
            <Label htmlFor="type-name" className="text-xs text-muted-foreground">
              {editId ? 'Edit name' : 'New device type'}
            </Label>
            <Input id="type-name" value={name} onChange={(event) => setName(event.target.value)} />
          </div>
          <SimpleSelect
            id="type-icon"
            label="Icon"
            className="w-[150px]"
            value={icon}
            onChange={setIcon}
            options={CATEGORY_ICON_ALLOWLIST.map((value) => ({ value, label: value }))}
          />
          <Button type="submit" disabled={!name.trim()}>
            {editId ? 'Save' : 'Add'}
          </Button>
          {editId ? (
            <Button type="button" variant="ghost" onClick={reset}>
              Cancel
            </Button>
          ) : null}
        </form>
      </DialogContent>
    </Dialog>
  );
}

type RuleDraft = Omit<DeviceRule, 'id'> & { id?: number };

const EMPTY_RULE: RuleDraft = {
  priority: 60,
  vendorRegex: '',
  hostnameRegex: '',
  ttlClass: null,
  categoryId: 0,
  confidence: 'medium',
};

export function RulesDialog({ open, onOpenChange }: DialogProps) {
  const catalog = useStore(catalogStore, (state) => state);
  const rules = catalog?.rules ?? [];
  const categories = catalog?.categories ?? [];
  const [draft, setDraft] = useState<RuleDraft>(EMPTY_RULE);
  const nameOf = (id: number) => categories.find((category) => category.id === id)?.name ?? '?';

  const submit = async () => {
    if (await mutate(window.netxscan.saveRule(draft), draft.id ? 'Rule saved.' : 'Rule added.')) {
      setDraft(EMPTY_RULE);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>Identification rules</DialogTitle>
          <DialogDescription>
            Suggest a device type from the MAC vendor, hostname and ping TTL. Patterns are case-insensitive regular
            expressions; the matching rule with the highest priority wins. AD computers use WinRM hardware data first.
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-80 overflow-y-auto rounded-md border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-muted text-left text-xs">
              <tr>
                <th className="px-2 py-1.5">Prio</th>
                <th className="px-2 py-1.5">Vendor pattern</th>
                <th className="px-2 py-1.5">Hostname pattern</th>
                <th className="px-2 py-1.5">TTL</th>
                <th className="px-2 py-1.5">Device type</th>
                <th className="px-2 py-1.5">Confidence</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rules.map((rule) => (
                <tr key={rule.id} className="border-t">
                  <td className="px-2 py-1">{rule.priority}</td>
                  <td className="max-w-[220px] truncate px-2 py-1 font-mono text-xs" title={rule.vendorRegex}>
                    {rule.vendorRegex || '—'}
                  </td>
                  <td className="px-2 py-1 font-mono text-xs">{rule.hostnameRegex || '—'}</td>
                  <td className="px-2 py-1">{rule.ttlClass ?? '—'}</td>
                  <td className="px-2 py-1">{nameOf(rule.categoryId)}</td>
                  <td className="px-2 py-1">{rule.confidence}</td>
                  <td className="whitespace-nowrap px-1">
                    <Button variant="ghost" size="icon" aria-label="Edit rule" onClick={() => setDraft(rule)}>
                      <Pencil />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Delete rule"
                      onClick={() => void mutate(window.netxscan.deleteRule(rule.id), 'Rule deleted.')}
                    >
                      <Trash2 />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <form
          className="grid gap-2 border-t pt-3 sm:grid-cols-[70px_1fr_1fr_120px_170px_110px_auto] sm:items-end"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="space-y-1">
            <Label htmlFor="rule-prio" className="text-xs text-muted-foreground">
              Prio
            </Label>
            <Input
              id="rule-prio"
              type="number"
              min={0}
              max={100}
              value={draft.priority}
              onChange={(event) => setDraft({ ...draft, priority: Number(event.target.value) })}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="rule-vendor" className="text-xs text-muted-foreground">
              Vendor pattern
            </Label>
            <Input id="rule-vendor" className="font-mono" placeholder="hikvision|dahua" value={draft.vendorRegex} onChange={(event) => setDraft({ ...draft, vendorRegex: event.target.value })} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="rule-host" className="text-xs text-muted-foreground">
              Hostname pattern
            </Label>
            <Input id="rule-host" className="font-mono" placeholder="\bnvr" value={draft.hostnameRegex} onChange={(event) => setDraft({ ...draft, hostnameRegex: event.target.value })} />
          </div>
          <SimpleSelect
            id="rule-ttl"
            label="TTL"
            className="w-full"
            value={draft.ttlClass ?? 'any'}
            onChange={(value) => setDraft({ ...draft, ttlClass: value === 'any' ? null : (value as DeviceRule['ttlClass']) })}
            options={[
              { value: 'any', label: 'Any' },
              { value: 'windows', label: 'Windows (~128)' },
              { value: 'unix', label: 'Linux/embedded (~64)' },
              { value: 'network', label: 'Network gear (~255)' },
            ]}
          />
          <SimpleSelect
            id="rule-type"
            label="Device type"
            className="w-full"
            value={draft.categoryId ? String(draft.categoryId) : ''}
            placeholder="Choose…"
            onChange={(value) => setDraft({ ...draft, categoryId: Number(value) })}
            options={categories.map((category) => ({ value: String(category.id), label: category.name }))}
          />
          <SimpleSelect
            id="rule-confidence"
            label="Confidence"
            className="w-full"
            value={draft.confidence}
            onChange={(value) => setDraft({ ...draft, confidence: value as DeviceRule['confidence'] })}
            options={[
              { value: 'high', label: 'High' },
              { value: 'medium', label: 'Medium' },
              { value: 'low', label: 'Low' },
            ]}
          />
          <div className="flex gap-1">
            <Button type="submit" disabled={!draft.categoryId}>
              {draft.id ? 'Save' : 'Add'}
            </Button>
            {draft.id ? (
              <Button type="button" variant="ghost" onClick={() => setDraft(EMPTY_RULE)}>
                Cancel
              </Button>
            ) : null}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
