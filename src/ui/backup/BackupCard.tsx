import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { formatDateTime } from '../assessments/format';
import { CreateBackupDialog } from './CreateBackupDialog';
import { RestoreBackupDialog } from './RestoreBackupDialog';

/** Lets an administrator save all data to one file, and put it back. */
export function BackupCard({ onRestored }: { onRestored: () => void }) {
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(null);
  const [openDialog, setOpenDialog] = useState<'create' | 'restore' | null>(null);

  const loadStatus = async () => {
    const result = await window.netxscan.getBackupStatus();
    if (result.ok) {
      setLastBackupAt(result.lastBackupAt);
    } else {
      toast.error(result.error);
    }
  };

  useEffect(() => {
    void loadStatus();
  }, []);

  const close = () => setOpenDialog(null);

  return (
    <Card className="max-w-xl">
      <CardHeader>
        <CardTitle className="text-base">Backup</CardTitle>
        <CardDescription>
          Saves all data and uploaded documents to one file, protected with a password. Keep it away
          from this computer, such as on an external drive.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm">
          Last backup: {lastBackupAt ? formatDateTime(lastBackupAt) : 'none yet'}
        </p>
        <div className="flex gap-2">
          <Button onClick={() => setOpenDialog('create')}>Back up now</Button>
          <Button variant="outline" onClick={() => setOpenDialog('restore')}>
            Restore a backup
          </Button>
        </div>
      </CardContent>
      {openDialog === 'create' ? (
        <CreateBackupDialog
          onClose={close}
          onCreated={() => {
            close();
            void loadStatus();
          }}
        />
      ) : null}
      {openDialog === 'restore' ? (
        <RestoreBackupDialog onClose={close} onRestored={onRestored} />
      ) : null}
    </Card>
  );
}
