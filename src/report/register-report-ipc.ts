import { BrowserWindow, app, dialog, ipcMain } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { requireAppSession } from '../auth/session';
import { getCompanyProfile } from '../company/repository';
import { getCompanyLogoBytes } from '../company/logo';
import { errorMessage } from '../ipc/error-message';
import { asBody, asNumber, asString } from '../ipc/payload';
import { ipcChannels } from '../shared/ipc-channels';
import type { AssetListColumn, ReportKind, ReportQuery } from '../shared/report-types';
import { buildReportPdf } from './build-pdf';
import { buildReportPreview } from './queries';

const REPORT_KINDS: ReportKind[] = ['overall', 'device', 'assets', 'findings', 'compliance'];

function parseQuery(payload: unknown): ReportQuery {
  const body = asBody(payload);
  const kindRaw = asString(body.kind);
  const kind = REPORT_KINDS.find((item) => item === kindRaw) ?? 'findings';
  const columns = Array.isArray(body.columns)
    ? (body.columns.filter((item) => typeof item === 'string') as AssetListColumn[])
    : undefined;
  const outcome = asString(body.outcome) === 'pass' ? 'pass' : 'fail';
  const statusRaw = asString(body.status);
  const status =
    statusRaw === 'open' || statusRaw === 'acknowledged' || statusRaw === 'closed' || statusRaw === 'all'
      ? statusRaw
      : 'all';
  return {
    kind,
    branchId: asNumber(body.branchId) ?? null,
    locationId: asNumber(body.locationId) ?? null,
    categoryId: asNumber(body.categoryId) ?? null,
    columns,
    assessmentId: asNumber(body.assessmentId) ?? null,
    deviceId: asNumber(body.deviceId) ?? null,
    outcome,
    status,
  };
}

async function savePdf(query: ReportQuery) {
  const company = getCompanyProfile();
  const preview = buildReportPreview(query);
  const logo = getCompanyLogoBytes();
  const bytes = await buildReportPdf(preview, {
    name: company.name,
    address: company.address,
    logo,
  });
  const parent = BrowserWindow.getFocusedWindow();
  const options = {
    title: 'Save report',
    defaultPath: path.join(app.getPath('documents'), `${preview.title.replace(/[^\w]+/g, '-').toLowerCase()}.pdf`),
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
  };
  const chosen = parent
    ? await dialog.showSaveDialog(parent, options)
    : await dialog.showSaveDialog(options);
  if (chosen.canceled || !chosen.filePath) {
    return { ok: true as const, cancelled: true as const };
  }
  fs.writeFileSync(chosen.filePath, Buffer.from(bytes));
  return { ok: true as const, path: chosen.filePath };
}

export function registerReportIpc(): void {
  ipcMain.handle(ipcChannels.reportPreview, (_event, payload: unknown) => {
    try {
      requireAppSession();
      return { ok: true, preview: buildReportPreview(parseQuery(payload)) };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });

  ipcMain.handle(ipcChannels.reportSavePdf, async (_event, payload: unknown) => {
    try {
      requireAppSession();
      return await savePdf(parseQuery(payload));
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });
}
