import { useEffect, useState } from 'react';
import { toast } from 'sonner';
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
import { AI_PROVIDERS, type AiProvider, type AiSettings } from '../shared/ai-types';
import { ConfirmButton } from './assessments/ConfirmButton';

/** Lets an administrator turn on AI help by saving a key. Everything else works without it. */
export function AiSettingsCard() {
  const [settings, setSettings] = useState<AiSettings | null>(null);
  const [apiKey, setApiKey] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void window.netxscan.getAiSettings().then((result) => {
      if (result.ok) {
        setSettings(result.settings);
      } else {
        toast.error(result.error);
      }
    });
  }, []);

  if (!settings) {
    return null;
  }

  const provider = AI_PROVIDERS[settings.provider];

  const save = async () => {
    setBusy(true);
    const result = await window.netxscan.saveAiSettings({
      provider: settings.provider,
      model: settings.model,
      apiKey,
    });
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setSettings(result.settings);
    setApiKey('');
    toast.success('The key works. AI settings saved.');
  };

  const removeKey = async () => {
    const result = await window.netxscan.removeAiKey();
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setSettings(result.settings);
    toast.success('API key removed.');
  };

  return (
    <Card className="max-w-xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          AI assistant
          <Badge variant={settings.hasKey ? 'default' : 'secondary'}>
            {settings.hasKey ? 'On' : 'Off'}
          </Badge>
        </CardTitle>
        <CardDescription>
          Writes scripts for checks, lists the documents a control needs, and assesses uploaded
          documents. It never gets details of your devices, and gets only the files a person
          chooses.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="ai-provider">Provider</Label>
          <Select
            value={settings.provider}
            onValueChange={(value) => {
              const next = value as AiProvider;
              setSettings({ ...settings, provider: next, model: AI_PROVIDERS[next].models[0].id });
            }}
          >
            <SelectTrigger id="ai-provider">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(AI_PROVIDERS).map(([id, { label }]) => (
                <SelectItem key={id} value={id}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="ai-model">Model</Label>
          <Select
            value={settings.model}
            onValueChange={(model) => setSettings({ ...settings, model })}
          >
            <SelectTrigger id="ai-model">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {provider.models.map((model) => (
                <SelectItem key={model.id} value={model.id}>
                  {model.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="ai-key">API key</Label>
          <Input
            id="ai-key"
            type="password"
            autoComplete="off"
            placeholder={settings.hasKey ? 'A key is saved. Enter a new one to replace it.' : ''}
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            Create one at {provider.keyPage}. It is stored encrypted for this Windows account and is
            not shown again. The provider charges for use.
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            disabled={busy || (!settings.hasKey && !apiKey.trim())}
            onClick={() => void save()}
          >
            {busy ? 'Checking the key…' : 'Save'}
          </Button>
          {settings.hasKey ? (
            <ConfirmButton
              label="Remove key"
              variant="outline"
              destructive
              title="Remove the API key?"
              description="Scripts already approved stay and keep working. New scripts and results are done by hand."
              confirmLabel="Remove"
              onConfirm={() => void removeKey()}
            />
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
