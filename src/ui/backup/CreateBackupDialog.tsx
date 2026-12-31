import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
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
import { BACKUP_PASSWORD_MIN_LENGTH } from '../../shared/backup-types';
import { useRunningTask } from '../tasks/use-running-task';
import { CancelTaskButton } from './CancelTaskButton';

type CreateBackupDialogProps = { onClose: () => void; onCreated: () => void };

export function CreateBackupDialog({ onClose, onCreated }: CreateBackupDialogProps) {
  const [password, setPassword] = useState('');
  const [repeated, setRepeated] = useState('');
  const [busy, setBusy] = useState(false);
  const task = useRunningTask();

  const create = async () => {
    setBusy(true);
    const result = await window.netxscan.createBackup(password);
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    if (result.path) {
      toast.success(`Backup saved to ${result.path}`);
      onCreated();
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Back up now</DialogTitle>
          <DialogDescription>
            Choose a password for this backup. It does not have to be your sign-in password.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="backup-password">Password</Label>
            <Input
              id="backup-password"
              type="password"
              autoComplete="new-password"
              disabled={busy}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              At least {BACKUP_PASSWORD_MIN_LENGTH} characters.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="backup-password-repeated">Repeat the password</Label>
            <Input
              id="backup-password-repeated"
              type="password"
              autoComplete="new-password"
              disabled={busy}
              value={repeated}
              onChange={(event) => setRepeated(event.target.value)}
            />
            {repeated && repeated !== password ? (
              <p className="text-xs text-destructive">The passwords are not the same.</p>
            ) : null}
          </div>
          <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            Write the password down somewhere safe. Without it, nobody can open the backup.
          </p>
        </div>
        <DialogFooter>
          {busy && task?.kind === 'backup' ? (
            <CancelTaskButton label="Backing up" />
          ) : (
            <>
              <Button variant="outline" disabled={busy} onClick={onClose}>
                Cancel
              </Button>
              <Button
                disabled={
                  busy || password.length < BACKUP_PASSWORD_MIN_LENGTH || password !== repeated
                }
                onClick={() => void create()}
              >
                Choose where to save
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
