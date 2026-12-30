import { useEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type {
  AssessmentDetail,
  AssessmentDetailResult,
  AssessmentDevice,
} from '../../shared/assessment-types';
import { LEVEL_LABELS } from '../../shared/adhics-types';
import {
  limitedMethodsLabel,
  NOT_CHECKED_REASON_LABELS,
  reviewedCount,
} from '../../shared/assessment-types';
import type { WindowsLogin } from '../../shared/run-types';
import type { RunningTask } from '../../shared/task-types';
import { NotApplicableDialog, type NotApplicableTarget } from '../adhics/NotApplicableDialog';
import { SaveReportButton } from '../reports/SaveReportButton';
import { ConfirmButton } from './ConfirmButton';
import { DeviceChecks } from './DeviceChecks';
import { deviceLabel, formatDateTime } from './format';
import { NotApplicableCard } from './NotApplicableCard';
import { PoliciesAndEvidence } from './PoliciesAndEvidence';
import { ReviewCountBadges } from './ReviewCountBadges';
import { ResultCountBadges } from './ResultCountBadges';
import { RunChecksDialog } from './RunChecksDialog';
import { showRunResult } from '../tasks/show-run-result';

type AssessmentDetailViewProps = {
  assessment: AssessmentDetail;
  canEdit: boolean;
  task: RunningTask | null;
  onChange: (assessment: AssessmentDetail) => void;
  onBack: () => void;
};

const RELOAD_DELAY_MS = 500;

function deviceProgress(device: AssessmentDevice): string {
  if (device.checks.length === 0) {
    return 'No checks to do';
  }
  const done = device.checks.filter((check) => check.result !== null).length;
  const reason = device.notCheckedReason
    ? `, ${NOT_CHECKED_REASON_LABELS[device.notCheckedReason].toLowerCase()}`
    : '';
  return `${done} of ${device.checks.length} checked${reason}`;
}

export function AssessmentDetailView({
  assessment,
  canEdit,
  task,
  onChange,
  onBack,
}: AssessmentDetailViewProps) {
  const [query, setQuery] = useState('');
  const [deviceId, setDeviceId] = useState(assessment.devices[0]?.id);

  const [runOpen, setRunOpen] = useState(false);
  const [marking, setMarking] = useState<NotApplicableTarget | null>(null);

  const running = task?.kind === 'checks';
  const editable = canEdit && !assessment.finishedAt;
  const selected = assessment.devices.find((device) => device.id === deviceId);
  const search = query.trim().toLowerCase();
  const devices = assessment.devices.filter((device) =>
    `${device.hostname ?? ''} ${device.ipv4}`.toLowerCase().includes(search),
  );

  const limitedMethods = limitedMethodsLabel(assessment.methods);
  const { pass, fail, error, notAssessed } = assessment.counts;
  const done = pass + fail + error;
  const total = done + notAssessed;
  const { notReviewed } = assessment.reviewCounts;
  const reviewed = reviewedCount(assessment.reviewCounts);
  const reviewTotal = reviewed + notReviewed;

  const apply = async (request: Promise<AssessmentDetailResult>, success?: string) => {
    const result = await request;
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    onChange(result.assessment);
    if (success) {
      toast.success(success);
    }
  };

  const runChecks = async (login: WindowsLogin) => {
    setRunOpen(false);
    const result = await window.netxscan.runChecks(assessment.id, login);
    showRunResult(result);
    if (result.ok) {
      onChange(result.assessment);
    }
  };

  // Show new results while the checks run.
  const reload = useRef(() => undefined as void);
  reload.current = () => void apply(window.netxscan.getAssessment(assessment.id));
  const checksDone = running ? task.done : null;
  useEffect(() => {
    if (checksDone === null) {
      return undefined;
    }
    const timer = window.setTimeout(() => reload.current(), RELOAD_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [checksDone]);

  const setNotApplicable = async (controlId: number, reason: string | null, success: string) => {
    const result = await window.netxscan.setNotApplicable(controlId, reason);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    await apply(window.netxscan.getAssessment(assessment.id), success);
  };

  const discard = async () => {
    const result = await window.netxscan.discardAssessment(assessment.id);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(`${assessment.seriesNumber} discarded.`);
    onBack();
  };

  const missing = [
    ...(notAssessed > 0 ? [`${notAssessed} of ${total} checks have no result.`] : []),
    ...(notReviewed > 0
      ? [`${notReviewed} of ${reviewTotal} controls have no compliance result.`]
      : []),
  ];
  const finishDescription = [
    ...missing,
    'A finished assessment cannot be changed. Failed checks will open findings.',
  ].join(' ');

  return (
    <div className="space-y-4">
      <Button variant="ghost" size="sm" onClick={onBack}>
        <ArrowLeft /> All assessments
      </Button>
      <Card>
        <CardHeader className="flex-row flex-wrap items-start justify-between gap-4 space-y-0">
          <div className="space-y-1.5">
            <CardTitle className="flex items-center gap-2 text-lg">
              {assessment.seriesNumber}
              <Badge variant={assessment.finishedAt ? 'secondary' : 'default'}>
                {assessment.finishedAt ? 'Finished' : 'In progress'}
              </Badge>
            </CardTitle>
            <CardDescription>
              {assessment.type === 'full' ? 'Full assessment' : 'Device recheck'} started{' '}
              {formatDateTime(assessment.startedAt)} by {assessment.startedBy}
              {assessment.finishedAt ? `, finished ${formatDateTime(assessment.finishedAt)}` : ''}
              {assessment.level ? `. ${LEVEL_LABELS[assessment.level]} controls` : ''}
            </CardDescription>
            {limitedMethods ? <p className="text-sm font-medium">{limitedMethods}</p> : null}
          </div>
          {editable ? (
            <div className="flex gap-2">
              <Button variant="outline" disabled={task !== null} onClick={() => setRunOpen(true)}>
                Run checks
              </Button>
              <ConfirmButton
                label="Discard"
                disabled={running}
                variant="outline"
                destructive
                title={`Discard ${assessment.seriesNumber}?`}
                description="Its results will be deleted. This cannot be undone."
                confirmLabel="Discard assessment"
                onConfirm={() => void discard()}
              />
              <ConfirmButton
                label="Finish"
                disabled={done === 0 || running}
                title={`Finish ${assessment.seriesNumber}?`}
                description={finishDescription}
                confirmLabel="Finish assessment"
                onConfirm={() =>
                  void apply(
                    window.netxscan.finishAssessment(assessment.id),
                    `${assessment.seriesNumber} finished.`,
                  )
                }
              />
            </div>
          ) : null}
          {assessment.finishedAt && assessment.type === 'full' ? (
            <SaveReportButton
              query={{ kind: 'overall', assessmentId: assessment.id }}
              label="Save overall PDF"
            />
          ) : null}
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>
              {done} of {total} checks done
            </span>
            <ResultCountBadges counts={assessment.counts} />
          </div>
          <Progress value={total > 0 ? (done / total) * 100 : 0} aria-label="Checks done" />
          {reviewTotal > 0 ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-sm">
                <span>
                  {reviewed} of {reviewTotal} controls have a compliance result
                </span>
                <ReviewCountBadges counts={assessment.reviewCounts} />
              </div>
              <Progress
                value={(reviewed / reviewTotal) * 100}
                aria-label="Controls with a result"
              />
            </>
          ) : null}
        </CardContent>
      </Card>
      <Tabs defaultValue="devices">
        {assessment.controls.length > 0 ? (
          <TabsList>
            <TabsTrigger value="devices">Devices</TabsTrigger>
            <TabsTrigger value="documents">Policies and evidence</TabsTrigger>
          </TabsList>
        ) : null}
        <TabsContent value="devices">
          <div className="grid items-start gap-4 lg:grid-cols-[18rem_1fr]">
            <Card>
              <CardContent className="space-y-2 p-3">
                <Input
                  aria-label="Search devices"
                  placeholder="Search devices"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
                <div className="max-h-[32rem] space-y-1 overflow-auto">
                  {devices.map((device) => (
                    <Button
                      key={device.id}
                      variant={device.id === deviceId ? 'secondary' : 'ghost'}
                      className="h-auto w-full flex-col items-start gap-0.5 py-2"
                      aria-current={device.id === deviceId}
                      onClick={() => setDeviceId(device.id)}
                    >
                      <span>{deviceLabel(device)}</span>
                      <span className="text-xs font-normal text-muted-foreground">
                        {deviceProgress(device)}
                      </span>
                    </Button>
                  ))}
                  {devices.length === 0 ? (
                    <p className="p-2 text-sm text-muted-foreground">No device matches.</p>
                  ) : null}
                </div>
              </CardContent>
            </Card>
            {selected ? (
              <DeviceChecks
                device={selected}
                assessmentId={assessment.finishedAt ? assessment.id : null}
                limitedMethods={limitedMethods}
                editable={editable}
                onRecord={(resultId, result) =>
                  void apply(window.netxscan.recordResult(resultId, result))
                }
                onMarkNotApplicable={(check) =>
                  setMarking({
                    id: check.controlId,
                    code: check.controlCode,
                    title: check.controlTitle,
                    dependsOn: check.dependsOn,
                  })
                }
                onReasonChange={(id, reason) =>
                  void apply(window.netxscan.setNotCheckedReason(id, reason))
                }
              />
            ) : null}
          </div>
        </TabsContent>
        <TabsContent value="documents">
          <PoliciesAndEvidence
            controls={assessment.controls}
            finished={assessment.finishedAt !== null}
          />
        </TabsContent>
      </Tabs>
      {assessment.notApplicable.length > 0 ? (
        <NotApplicableCard
          controls={assessment.notApplicable}
          editable={editable}
          onApplyAgain={(control) =>
            void setNotApplicable(control.controlId, null, `${control.code} applies again.`)
          }
        />
      ) : null}
      {runOpen ? (
        <RunChecksDialog
          assessmentId={assessment.id}
          onClose={() => setRunOpen(false)}
          onRun={(login) => void runChecks(login)}
        />
      ) : null}
      <NotApplicableDialog
        control={marking}
        onClose={() => setMarking(null)}
        onConfirm={(controlId, reason) => {
          setMarking(null);
          void setNotApplicable(controlId, reason, 'Control marked Not applicable.');
        }}
      />
    </div>
  );
}
