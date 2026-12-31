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
import type { RestoredBackup } from '../../shared/backup-types';
import { useRunningTask } from '../tasks/use-running-task';
import { CancelTaskButton } from './CancelTaskButton';

type RestoreBackupDialogProps = { onClose: () => void; onRestored: () => void };

/** Stays on the sign-in screen until it is closed. */
function showRestored({ previousDataFolder, aiKeyRemoved }: RestoredBackup): void {
  const aiKey = aiKeyRemoved
    ? ' Enter the AI key again in Settings, because it only works on the PC that saved it.'
    : '';
  toast.success('Backup restored. Sign in with an account from the backup.', {
    description: `The earlier data is in ${previousDataFolder}.${aiKey}`,
    duration: Infinity,
    closeButton: true,
  });
}

export function RestoreBackupDialog({ onClose, onRestored }: RestoreBackupDialogProps) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const task = useRunningTask();

  const restore = async () => {
    setBusy(true);
    const result = await window.netxscan.restoreBackup(password);
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    if (result.restored) {
      showRestored(result.restored);
      onRestored();
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Restore a backup</DialogTitle>
          <DialogDescription>
            Replaces everything in NetXScan with the data in the backup. The data you have now is
            kept in a separate folder on this computer.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="restore-password">Password of the backup</Label>
            <Input
              id="restore-password"
              type="password"
              autoComplete="off"
              disabled={busy}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </div>
          <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            User accounts are replaced too. You will be signed out, and need a password and
            authenticator that worked when the backup was made.
          </p>
        </div>
        <DialogFooter>
          {busy && task?.kind === 'backup' ? (
            <CancelTaskButton label="Restoring" />
          ) : (
            <>
              <Button variant="outline" disabled={busy} onClick={onClose}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                disabled={busy || !password}
                onClick={() => void restore()}
              >
                Choose backup and restore
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
