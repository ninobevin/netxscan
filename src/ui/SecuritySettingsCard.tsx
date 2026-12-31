import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  SECURITY_LIMITS,
  type SecurityNumber,
  type SecuritySettings,
} from '../shared/security-types';
import { showSaveSuccess } from './show-save-success';

type FieldProps = {
  settings: SecuritySettings;
  onChange: (settings: SecuritySettings) => void;
};

function NumberField({
  settings,
  onChange,
  name,
  hint,
}: FieldProps & { name: SecurityNumber; hint: string }) {
  const { label, min, max } = SECURITY_LIMITS[name];
  const value = settings[name];
  return (
    <div className="flex items-start justify-between gap-6">
      <div>
        <Label htmlFor={`security-${name}`}>{label}</Label>
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      </div>
      <Input
        id={`security-${name}`}
        type="number"
        className="w-24 shrink-0"
        min={min}
        max={max}
        value={Number.isNaN(value) ? '' : value}
        onChange={(event) => onChange({ ...settings, [name]: event.target.valueAsNumber })}
      />
    </div>
  );
}

function SwitchField({
  settings,
  onChange,
  name,
  label,
  hint,
}: FieldProps & {
  name: 'requireComplexity' | 'codeAtSignIn';
  label: string;
  hint: string;
}) {
  return (
    <div className="flex items-start justify-between gap-6">
      <div>
        <Label htmlFor={`security-${name}`}>{label}</Label>
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      </div>
      <Switch
        id={`security-${name}`}
        checked={settings[name]}
        onCheckedChange={(checked) => onChange({ ...settings, [name]: checked })}
      />
    </div>
  );
}

/** Lets an administrator set the password rules and how sign-in is protected. */
export function SecuritySettingsCard() {
  const [settings, setSettings] = useState<SecuritySettings | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void window.netxscan.getSecuritySettings().then((result) => {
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

  const save = async () => {
    setBusy(true);
    const result = await window.netxscan.saveSecuritySettings(settings);
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setSettings(result.settings);
    showSaveSuccess('Security settings saved.');
  };

  const field = { settings, onChange: setSettings };

  return (
    <Card className="max-w-xl">
      <CardHeader>
        <CardTitle className="text-base">Security</CardTitle>
        <CardDescription>
          Rules for signing in to NetXScan. A password that does not meet them must be changed at
          the next sign-in.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <section className="space-y-4">
          <h4 className="text-sm font-semibold">Passwords</h4>
          <NumberField {...field} name="minLength" hint="ADHICS asks for at least 12." />
          <SwitchField
            {...field}
            name="requireComplexity"
            label="Require a mix of characters"
            hint="An uppercase letter, a lowercase letter, a number and a special character. ADHICS asks for all four."
          />
          <NumberField
            {...field}
            name="blockedPrevious"
            hint="ADHICS asks for at least 3. The current password can never be reused."
          />
          <NumberField
            {...field}
            name="maxAgeDays"
            hint="ADHICS asks for regular changes. 0 means never."
          />
        </section>
        <section className="space-y-4">
          <h4 className="text-sm font-semibold">Signing in</h4>
          <SwitchField
            {...field}
            name="codeAtSignIn"
            label="Ask for the authenticator code"
            hint="Users enter their password, then the code from their phone. Keep two administrators, so one can reset the other’s authenticator if a phone is lost."
          />
          <NumberField
            {...field}
            name="maxFailedAttempts"
            hint="Counts wrong passwords and codes. ADHICS asks for a lock after 5."
          />
          <NumberField
            {...field}
            name="lockMinutes"
            hint="An administrator can unlock an account earlier by setting a new password."
          />
          <NumberField
            {...field}
            name="idleMinutes"
            hint="ADHICS asks for this. It waits for a running scan or check. 0 means never."
          />
        </section>
        <Button disabled={busy} onClick={() => void save()}>
          Save security settings
        </Button>
      </CardContent>
    </Card>
  );
}
