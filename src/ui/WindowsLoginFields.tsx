import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { WindowsLogin } from '../shared/run-types';

type WindowsLoginFieldsProps = {
  login: WindowsLogin;
  onChange: (login: WindowsLogin) => void;
};

/** The Windows username and password for a task. They are never saved. */
export function WindowsLoginFields({ login, onChange }: WindowsLoginFieldsProps) {
  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <Label htmlFor="winrm-user">Windows username</Label>
        <Input
          id="winrm-user"
          value={login.username}
          onChange={(event) => onChange({ ...login, username: event.target.value })}
          autoComplete="username"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="winrm-password">Windows password</Label>
        <Input
          id="winrm-password"
          type="password"
          value={login.password}
          onChange={(event) => onChange({ ...login, password: event.target.value })}
          autoComplete="current-password"
        />
      </div>
    </div>
  );
}
