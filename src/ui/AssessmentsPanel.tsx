import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { PublicSession } from '../shared/auth-types';
import type {
  AssessmentDetail,
  AssessmentSummary,
  StartAssessmentInput,
} from '../shared/assessment-types';
import type { RunningTask } from '../shared/task-types';
import { AssessmentDetailView } from './assessments/AssessmentDetailView';
import { AssessmentList } from './assessments/AssessmentList';
import { CurrentResults } from './assessments/CurrentResults';
import { RecheckDialog } from './assessments/RecheckDialog';
import { StartFullDialog } from './assessments/StartFullDialog';

type AssessmentsPanelProps = {
  session: PublicSession;
  task: RunningTask | null;
};

export function AssessmentsPanel({ session, task }: AssessmentsPanelProps) {
  const canEdit = session.role === 'administrator';
  const [assessments, setAssessments] = useState<AssessmentSummary[]>([]);
  const [opened, setOpened] = useState<AssessmentDetail | null>(null);
  const [recheckOpen, setRecheckOpen] = useState(false);
  const [startOpen, setStartOpen] = useState(false);

  const load = useCallback(async () => {
    const result = await window.netxscan.listAssessments();
    if (result.ok) {
      setAssessments(result.assessments);
    } else {
      toast.error(result.error);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const open = async (id: number) => {
    const result = await window.netxscan.getAssessment(id);
    if (result.ok) {
      setOpened(result.assessment);
    } else {
      toast.error(result.error);
    }
  };

  const start = async (input: StartAssessmentInput) => {
    const result = await window.netxscan.startAssessment(input);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setRecheckOpen(false);
    setStartOpen(false);
    setOpened(result.assessment);
  };

  if (opened) {
    return (
      <AssessmentDetailView
        assessment={opened}
        canEdit={canEdit}
        task={task}
        onChange={setOpened}
        onBack={() => {
          setOpened(null);
          void load();
        }}
      />
    );
  }

  return (
    <Tabs defaultValue="assessments">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TabsList>
          <TabsTrigger value="assessments">Assessments</TabsTrigger>
          <TabsTrigger value="current">Current results</TabsTrigger>
        </TabsList>
        {canEdit ? (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setRecheckOpen(true)}>
              Recheck one device
            </Button>
            <Button onClick={() => setStartOpen(true)}>Start full assessment</Button>
          </div>
        ) : null}
      </div>
      <TabsContent value="assessments">
        <AssessmentList
          assessments={assessments}
          canEdit={canEdit}
          onOpen={(id) => void open(id)}
        />
      </TabsContent>
      <TabsContent value="current">
        <CurrentResults />
      </TabsContent>
      <RecheckDialog
        open={recheckOpen}
        onOpenChange={setRecheckOpen}
        onStart={(assetId, scope, methods) =>
          void start({ type: 'device', assetId, scope, methods })
        }
      />
      {startOpen ? (
        <StartFullDialog
          onClose={() => setStartOpen(false)}
          onStart={(methods) => void start({ type: 'full', methods })}
        />
      ) : null}
    </Tabs>
  );
}
