import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import type { RunOverview, WindowsLogin } from '../../shared/run-types';
import { WindowsLoginFields } from '../WindowsLoginFields';

type RunChecksDialogProps = {
  assessmentId: number;
  onClose: () => void;
  onRun: (login: WindowsLogin) => void;
};

/** Shows what will run and what is skipped, and asks for a Windows login if scripts need one. */
export function RunChecksDialog({ assessmentId, onClose, onRun }: RunChecksDialogProps) {
  const [overview, setOverview] = useState<RunOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [login, setLogin] = useState<WindowsLogin>({ username: '', password: '' });

  useEffect(() => {
    void window.netxscan.getRunOverview(assessmentId).then((result) => {
      if (result.ok) {
        setOverview(result.overview);
      } else {
        setError(result.error);
      }
    });
    void window.netxscan.getWindowsIdentity().then((result) => {
      if (result.ok) {
        setLogin((current) => ({ ...current, username: current.username || result.username }));
      }
    });
  }, [assessmentId]);

  const total = overview ? overview.scripts + overview.nmapChecks : 0;
  const needsLogin = overview !== null && overview.scripts > 0;
  const ready = total > 0 && (!needsLogin || Boolean(login.username.trim() && login.password));

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Run checks</DialogTitle>
          <DialogDescription>
            NetXScan runs the checks that have no Pass or Fail yet and saves the results. Nothing
            runs on a device that is offline. Manual checks are still marked by hand.
          </DialogDescription>
        </DialogHeader>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        {!overview && !error ? <Skeleton className="h-24 w-full" /> : null}
        {overview ? (
          <div className="space-y-4 text-sm">
            <p className="font-medium">
              {total === 0
                ? 'There is nothing to run.'
                : `${overview.scripts} Windows scripts and ${overview.nmapChecks} nmap checks will run.`}
            </p>
            <SkippedDevices
              title="Windows scripts are skipped, because it is not known if these are in the domain. Run Check accessibility in Inventory first, or set it there:"
              names={overview.domainNotKnown}
            />
            <SkippedDevices
              title="Windows scripts are skipped, because these are not in the domain:"
              names={overview.notInDomain}
            />
            {needsLogin ? (
              <>
                <WindowsLoginFields login={login} onChange={setLogin} />
                <p className="text-xs text-muted-foreground">
                  Use an account that is an administrator on the PCs. It is used only for this run
                  and is not saved.
                </p>
              </>
            ) : null}
          </div>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!ready} onClick={() => onRun(login)}>
            Run checks
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SkippedDevices({ title, names }: { title: string; names: string[] }) {
  if (names.length === 0) {
    return null;
  }
  return (
    <div className="rounded-md border p-3">
      <p>{title}</p>
      <p className="mt-1 max-h-24 overflow-auto text-muted-foreground">{names.join(', ')}</p>
    </div>
  );
}
