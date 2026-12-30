import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { NOT_CHECKED_REASON_LABELS } from '../../shared/assessment-types';
import { formatScore, type DeviceCompliance } from '../../shared/compliance-types';
import { SaveReportButton } from '../reports/SaveReportButton';
import { formatDateTime } from './format';
import { ResultCountBadges } from './ResultCountBadges';

/** The newest result of each check on a device. */
export function DeviceScoreCard({
  assetId,
  current,
}: {
  assetId: number;
  current: DeviceCompliance['current'];
}) {
  const assessed = current.pass + current.fail;
  const hasChecks = assessed + current.error + current.notAssessed > 0;
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0 p-4">
        <div className="space-y-1.5">
          <CardTitle className="text-sm">Checks now</CardTitle>
          <CardDescription>The newest result of each check on this device.</CardDescription>
        </div>
        <SaveReportButton
          query={{ kind: 'device', deviceId: assetId }}
          label="Save PDF"
          size="sm"
          disabled={!hasChecks}
        />
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-4 p-4 pt-0">
        {hasChecks ? (
          <>
            <span className="text-2xl font-semibold">
              {formatScore({ achieved: current.pass, total: assessed })}
            </span>
            <ResultCountBadges counts={current} />
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            No checks apply to this device. Set its device type in Inventory.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

export function DeviceHistoryCard({ assessments }: Pick<DeviceCompliance, 'assessments'>) {
  return (
    <Card>
      <CardHeader className="p-4">
        <CardTitle className="text-sm">Assessment history</CardTitle>
        <CardDescription>Finished assessments that covered this device.</CardDescription>
      </CardHeader>
      {assessments.length === 0 ? (
        <CardContent className="p-4 pt-0 text-sm text-muted-foreground">
          This device has not been in a finished assessment yet.
        </CardContent>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Assessment</TableHead>
              <TableHead>Finished</TableHead>
              <TableHead>Results</TableHead>
              <TableHead>
                <span className="sr-only">Report</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {assessments.map((assessment) => (
              // A merged device can be in one assessment twice.
              <TableRow key={assessment.deviceId}>
                <TableCell>
                  <div className="font-medium">{assessment.seriesNumber}</div>
                  <div className="text-xs text-muted-foreground">
                    {assessment.type === 'full' ? 'Full assessment' : 'Device recheck'}
                  </div>
                </TableCell>
                <TableCell>{formatDateTime(assessment.finishedAt)}</TableCell>
                <TableCell>
                  <ResultCountBadges counts={assessment.counts} />
                  {assessment.notCheckedReason ? (
                    <div className="mt-1 text-xs text-muted-foreground">
                      {NOT_CHECKED_REASON_LABELS[assessment.notCheckedReason]}
                    </div>
                  ) : null}
                </TableCell>
                <TableCell className="text-right">
                  <SaveReportButton
                    query={{
                      kind: 'device',
                      assessmentId: assessment.id,
                      deviceId: assessment.deviceId,
                    }}
                    label="Save PDF"
                    size="sm"
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Card>
  );
}
