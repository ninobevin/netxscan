import { LoaderCircle, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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
import { Textarea } from '@/components/ui/textarea';
import type {
  AdhicsScript,
  FindingSeverity,
  LeafControlOption,
  ScriptInput,
  ScriptRunner,
} from '../../shared/adhics-types';
import { METHOD_LABELS } from '../../shared/adhics-types';
import type { Category } from '../../shared/asset-types';
import { CategoryIcon } from '../CategoryIcon';
import { defaultNmapBody, defaultWinrmBody } from '../script-templates';
import { AiScriptReview } from './AiScriptReview';
import { useAiScript } from './use-ai-script';

const METHOD_HELP: Record<ScriptRunner, string> = {
  winrm: 'For Windows computers joined to the domain.',
  nmap: 'Checks what the device shows on the network, such as open ports.',
  manual: 'A person looks at the device and records Pass or Fail.',
};

const SEVERITY_LABELS: Record<FindingSeverity, string> = {
  critical: 'Critical',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

function startingBody(method: ScriptRunner, controlCode: string): string {
  if (method === 'manual') {
    return '';
  }
  return method === 'nmap' ? defaultNmapBody(controlCode) : defaultWinrmBody(controlCode);
}

type CheckDialogProps = {
  initial: ScriptInput;
  controls: LeafControlOption[];
  deviceTypes: Category[];
  onClose: () => void;
  onSaved: (checks: AdhicsScript[]) => void;
};

export function CheckDialog({
  initial,
  controls,
  deviceTypes,
  onClose,
  onSaved,
}: CheckDialogProps) {
  const [draft, setDraft] = useState(initial);
  /** Set while the script is one the AI just wrote and nobody has saved. */
  const [aiScript, setAiScript] = useState<{
    explanation: string;
    previousBody: string;
    approved: boolean;
  } | null>(null);
  const ai = useAiScript();
  const codeOf = (controlId: number) =>
    controls.find((control) => control.id === controlId)?.code ?? '';

  /** Changes the control or method, and keeps the script only if someone wrote it by hand. */
  const change = (next: ScriptInput) => {
    const untouched =
      aiScript !== null ||
      draft.body.trim() === '' ||
      draft.body === startingBody(draft.runner, codeOf(draft.controlId));
    setAiScript(null);
    setDraft(
      untouched ? { ...next, body: startingBody(next.runner, codeOf(next.controlId)) } : next,
    );
  };

  const toggleDeviceType = (id: number, selected: boolean) =>
    setDraft({
      ...draft,
      deviceTypeIds: selected
        ? [...draft.deviceTypeIds, id]
        : draft.deviceTypeIds.filter((item) => item !== id),
    });

  const writeWithAi = async () => {
    const { controlId, name, description, runner } = draft;
    if (runner === 'manual') {
      return;
    }
    const script = await ai.write({ controlId, name, description, runner });
    if (script) {
      setAiScript({
        explanation: script.explanation,
        previousBody: aiScript?.previousBody ?? draft.body,
        approved: false,
      });
      setDraft((current) => ({ ...current, body: script.body }));
    }
  };

  const discardAiScript = () => {
    setDraft({ ...draft, body: aiScript?.previousBody ?? '' });
    setAiScript(null);
  };

  const editBody = (body: string) => {
    setDraft({ ...draft, body });
    setAiScript(aiScript && { ...aiScript, approved: false });
  };

  const save = async () => {
    const result = await window.netxscan.saveAssessmentScript({
      ...draft,
      approvedAi: aiScript !== null,
    });
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(`${draft.name.trim()} saved.`);
    onSaved(result.scripts);
  };

  const canAskAi =
    ai.hasKey &&
    codeOf(draft.controlId) !== '' &&
    draft.name.trim() !== '' &&
    draft.description.trim() !== '';

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{draft.id ? 'Edit check' : 'New check'}</DialogTitle>
          <DialogDescription>
            A check gives Pass, Fail or Error for each device it applies to.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="check-control">Technical control</Label>
            <Select
              value={codeOf(draft.controlId) ? String(draft.controlId) : ''}
              disabled={ai.writing}
              onValueChange={(value) => change({ ...draft, controlId: Number(value) })}
            >
              <SelectTrigger id="check-control">
                <SelectValue placeholder="Choose a control" />
              </SelectTrigger>
              <SelectContent>
                {controls.map((control) => (
                  <SelectItem key={control.id} value={String(control.id)}>
                    {control.code} {control.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="check-name">Name</Label>
            <Input
              id="check-name"
              placeholder="Antivirus is on"
              value={draft.name}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="check-method">How it is checked</Label>
              <Select
                value={draft.runner}
                disabled={ai.writing}
                onValueChange={(value) => change({ ...draft, runner: value as ScriptRunner })}
              >
                <SelectTrigger id="check-method">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(METHOD_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{METHOD_HELP[draft.runner]}</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="check-severity">Severity if it fails</Label>
              <Select
                value={draft.severity}
                onValueChange={(value) =>
                  setDraft({ ...draft, severity: value as FindingSeverity })
                }
              >
                <SelectTrigger id="check-severity">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(SEVERITY_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Device types</legend>
            <p className="text-xs text-muted-foreground">
              Other devices do not get this check, and it does not count against them.
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {deviceTypes.map((type) => (
                <Label
                  key={type.id}
                  className="flex cursor-pointer items-center gap-2 rounded-md border p-2 font-normal"
                >
                  <Checkbox
                    checked={draft.deviceTypeIds.includes(type.id)}
                    onCheckedChange={(checked) => toggleDeviceType(type.id, checked === true)}
                  />
                  <CategoryIcon name={type.icon} className="h-4 w-4" />
                  {type.name}
                </Label>
              ))}
            </div>
          </fieldset>
          <div className="space-y-2">
            <Label htmlFor="check-description">
              {draft.runner === 'manual' ? 'How to check it' : 'Description'}
            </Label>
            <Textarea
              id="check-description"
              placeholder="What to look at, and what counts as a Pass"
              value={draft.description}
              onChange={(event) => setDraft({ ...draft, description: event.target.value })}
            />
          </div>
          {draft.runner !== 'manual' ? (
            <>
              <div className="space-y-2">
                <div className="flex items-end justify-between gap-4">
                  <Label htmlFor="check-body">Script</Label>
                  {ai.writing ? (
                    <Button size="sm" variant="outline" onClick={ai.cancel}>
                      <LoaderCircle className="animate-spin" aria-hidden />
                      Writing… Cancel
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!canAskAi}
                      onClick={() => void writeWithAi()}
                    >
                      <Sparkles aria-hidden />
                      Write with AI
                    </Button>
                  )}
                </div>
                {canAskAi ? null : (
                  <p className="text-xs text-muted-foreground">
                    {ai.hasKey
                      ? 'To use AI, choose a control and enter a name and description first.'
                      : 'To use AI, save an API key in Settings first.'}
                  </p>
                )}
                {aiScript ? (
                  <AiScriptReview
                    body={draft.body}
                    explanation={aiScript.explanation}
                    approved={aiScript.approved}
                    onApprovedChange={(approved) => setAiScript({ ...aiScript, approved })}
                    onDiscard={discardAiScript}
                  />
                ) : null}
                <Textarea
                  id="check-body"
                  className="min-h-56 font-mono text-xs md:text-xs"
                  value={draft.body}
                  disabled={ai.writing}
                  onChange={(event) => editBody(event.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  <code>{'{{ComputerName}}'}</code> is replaced with the device. The script must
                  return JSON with a result of pass, fail or error and a short summary. It runs when
                  an administrator clicks Run checks in an assessment, so read it first.
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="check-timeout">Stop after (seconds)</Label>
                <Input
                  id="check-timeout"
                  className="w-32"
                  type="number"
                  min={1}
                  value={draft.timeoutSec}
                  onChange={(event) =>
                    setDraft({ ...draft, timeoutSec: Number(event.target.value) })
                  }
                />
              </div>
            </>
          ) : null}
          <div className="flex items-center gap-2">
            <Switch
              id="check-enabled"
              checked={draft.enabled}
              onCheckedChange={(enabled) => setDraft({ ...draft, enabled })}
            />
            <Label htmlFor="check-enabled">Include in new assessments</Label>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={ai.writing || (aiScript !== null && !aiScript.approved)}
            onClick={() => void save()}
          >
            {aiScript ? 'Approve and save' : 'Save'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
