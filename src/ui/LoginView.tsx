import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

import { PasswordRulesHint } from './PasswordRulesHint';
import { CompanyLogo } from './CompanyLogo';
import type { CompanyBranding } from '../shared/company-types';

const TITLES = {
  login: 'Sign in',
  code: 'Authenticator code',
  forgot: 'Forgot password',
};

type LoginViewProps = {
  onLoggedIn: () => void;
  branding: CompanyBranding;
};

export function LoginView({ onLoggedIn, branding }: LoginViewProps) {
  const [mode, setMode] = useState<'login' | 'code' | 'forgot'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [nextPassword, setNextPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [firstTimeSetup, setFirstTimeSetup] = useState(false);

  useEffect(() => {
    void window.netxscan.getSetupStatus().then((status) => {
      setFirstTimeSetup(status.firstTimeSetup);
    });
  }, []);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    const result = await window.netxscan.login(username, password, mode === 'code' ? code : '');
    setBusy(false);
    if (!result.ok) {
      setCode('');
      setMode(result.codeRequired ? 'code' : 'login');
      // Asking for the code is the next step, not an error.
      setError(result.codeRequired && mode === 'login' ? null : result.error);
      return;
    }
    onLoggedIn();
  };

  const onForgot = async (event: FormEvent) => {
    event.preventDefault();
    if (nextPassword !== confirmPassword) {
      setError('New passwords do not match.');
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    const result = await window.netxscan.forgotPassword(username, code, nextPassword);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setPassword('');
    setCode('');
    setNextPassword('');
    setConfirmPassword('');
    setMode('login');
    setMessage('Password updated. Sign in with your new password.');
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-health-canvas p-6">
      <form
        onSubmit={(event) => {
          void (mode === 'forgot' ? onForgot(event) : onSubmit(event));
        }}
        className="w-full max-w-sm space-y-4 rounded-2xl border border-health-border bg-health-surface p-8 shadow-sm"
      >
        <div>
          <CompanyLogo
            src={branding.logoDataUrl}
            className="mb-4 h-16 w-16 rounded-md border border-health-border bg-health-canvas object-contain p-1"
          />
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-health-accent">
            NetXScan
          </p>
          {branding.name.trim() ? (
            <p className="mt-1 text-sm text-health-subtle">{branding.name}</p>
          ) : null}
          <h1 className="mt-2 text-2xl font-semibold">{TITLES[mode]}</h1>
          {mode === 'forgot' ? (
            <p className="mt-1 text-sm text-health-subtle">
              Enter your username, Google Authenticator code, and a new password.
            </p>
          ) : mode === 'code' ? (
            <p className="mt-1 text-sm text-health-subtle">
              Enter the 6-digit code from Google Authenticator for {username}.
            </p>
          ) : firstTimeSetup ? (
            <p className="mt-1 text-sm text-health-subtle">
              First-time setup requires the default administrator account.
            </p>
          ) : null}
        </div>
        {mode === 'code' ? null : (
          <div className="space-y-2">
            <Label htmlFor="username">Username</Label>
            <Input
              id="username"
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
            />
          </div>
        )}
        {mode === 'login' ? (
          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </div>
        ) : (
          <div className="space-y-2">
            <Label htmlFor="totp">Authenticator code</Label>
            <Input
              id="totp"
              autoFocus={mode === 'code'}
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={(event) => setCode(event.target.value)}
            />
          </div>
        )}
        {mode === 'forgot' ? (
          <>
            <div className="space-y-2">
              <Label htmlFor="new-password">New password</Label>
              <Input
                id="new-password"
                type="password"
                autoComplete="new-password"
                value={nextPassword}
                onChange={(event) => setNextPassword(event.target.value)}
              />
              <PasswordRulesHint />
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirm-new-password">Confirm new password</Label>
              <Input
                id="confirm-new-password"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
              />
            </div>
          </>
        ) : null}
        {error ? <p className="text-sm text-health-danger">{error}</p> : null}
        {message ? <p className="text-sm text-muted-foreground">{message}</p> : null}
        <Button className="w-full" type="submit" disabled={busy}>
          {busy
            ? mode === 'forgot'
              ? 'Saving…'
              : 'Signing in…'
            : mode === 'forgot'
              ? 'Set new password'
              : 'Sign in'}
        </Button>
        <button
          type="button"
          className="w-full text-sm text-health-accent underline-offset-4 hover:underline"
          onClick={() => {
            setError(null);
            setMessage(null);
            setCode('');
            setMode(mode === 'login' ? 'forgot' : 'login');
          }}
        >
          {mode === 'login' ? 'Forgot password' : 'Back to sign in'}
        </button>
      </form>
    </div>
  );
}
