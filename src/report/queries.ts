import { listAssets } from '../assets/repository';
import { listAssessments } from '../assessment/repository';
import { getActiveSession } from '../auth/session';
import { getDb } from '../db/client';
import type {
  AssetListColumn,
  ReportPreview,
  ReportPreviewSection,
  ReportQuery,
} from '../shared/report-types';
import { ASSET_LIST_COLUMNS } from '../shared/report-types';

function str(value: unknown): string {
  return typeof value === 'string' ? value : String(value ?? '');
}

function preparedBy() {
  const session = getActiveSession();
  return {
    fullName: session?.fullName.trim() || session?.username || 'IT incharge',
    position: session?.position.trim() || '',
  };
}

export function buildAssetListPreview(query: ReportQuery): ReportPreview {
  const allowed = new Set(ASSET_LIST_COLUMNS.map((item) => item.id));
  const columns = (query.columns?.filter((id) => allowed.has(id)) ??
    ASSET_LIST_COLUMNS.map((item) => item.id)) as AssetListColumn[];
  const order = columns.length > 0 ? columns : ASSET_LIST_COLUMNS.map((item) => item.id);
  const labels = Object.fromEntries(ASSET_LIST_COLUMNS.map((item) => [item.id, item.label]));
  let assets = listAssets();
  if (query.locationId) {
    assets = assets.filter((asset) => asset.locationId === query.locationId);
  }
  if (query.categoryId) {
    assets = assets.filter((asset) => asset.categoryId === query.categoryId);
  }
  const rows = assets.map((asset) => ({
    hostname: asset.hostname || '—',
    macAddress: asset.macAddress || '—',
    device: asset.categoryName || '—',
    ipv4: asset.ipv4,
    location: asset.locationName || '—',
  }));
  const section: ReportPreviewSection = {
    heading: '',
    columns: order.map((id) => ({ key: id, label: labels[id] })),
    rows,
  };
  return {
    kind: 'assets',
    title: 'Asset List',
    subtitle: '',
    showSignature: true,
    preparedBy: preparedBy(),
    sections: [section],
  };
}

export function buildAssessmentFindingsPreview(query: ReportQuery): ReportPreview {
  const outcome = query.outcome === 'pass' ? 'pass' : 'fail';
  const finished = listAssessments().filter((item) => item.finishedAt !== null);
  const assessment = query.assessmentId
    ? finished.find((item) => item.id === query.assessmentId)
    : finished[0];
  if (!assessment) {
    return {
      kind: 'findings',
      title: outcome === 'fail' ? 'Findings (failed)' : 'Findings (passed)',
      subtitle: '',
      showSignature: true,
      preparedBy: preparedBy(),
      sections: [],
    };
  }
  const rows = getDb()
    .prepare(
      `SELECT r.control_code, r.control_title, r.check_name,
              d.hostname, d.ipv4, d.location_name AS location
         FROM assessment_results r
         JOIN assessment_devices d ON d.id = r.assessment_device_id
        WHERE d.assessment_id = ? AND r.result = ?
        ORDER BY r.control_code, r.check_name, d.hostname, d.ipv4`,
    )
    .all(assessment.id, outcome);

  const grouped = new Map<string, ReportPreviewSection>();
  for (const row of rows) {
    const code = str(row.control_code);
    const title = str(row.control_title);
    const key = `${code} ${title}`;
    if (!grouped.has(key)) {
      grouped.set(key, {
        heading: key,
        columns: [
          { key: 'check', label: 'Check' },
          { key: 'hostname', label: 'Hostname' },
          { key: 'ipv4', label: 'IP' },
          { key: 'location', label: 'Location' },
        ],
        rows: [],
      });
    }
    grouped.get(key)?.rows.push({
      check: str(row.check_name),
      hostname: str(row.hostname) || '—',
      ipv4: str(row.ipv4) || '—',
      location: str(row.location) || '—',
    });
  }

  const started = assessment.startedAt.replace('T', ' ').replace(/\.\d+Z$/, ' UTC');
  return {
    kind: 'findings',
    title: outcome === 'fail' ? 'Findings (failed)' : 'Findings (passed)',
    subtitle: `Assessment ${assessment.seriesNumber} · ${started}`,
    showSignature: true,
    preparedBy: preparedBy(),
    sections: [...grouped.values()],
  };
}

export function buildCompliancePreview(query: ReportQuery): ReportPreview {
  const status = query.status && query.status !== 'all' ? query.status : null;
  const sql = status
    ? `SELECT f.id, c.code AS control_code, c.title AS control_title, f.title AS finding_title,
              f.status, COALESCE(a.hostname, '') AS hostname, COALESCE(a.ipv4, '') AS ipv4,
              COALESCE(loc.name, '') AS location
         FROM findings f
         JOIN assessment_scripts s ON s.id = f.script_id
         JOIN adhics_controls c ON c.id = s.control_id
         JOIN assets a ON a.id = f.asset_id
         LEFT JOIN locations loc ON loc.id = a.location_id
        WHERE f.status = ?
        ORDER BY c.code, f.id`
    : `SELECT f.id, c.code AS control_code, c.title AS control_title, f.title AS finding_title,
              f.status, COALESCE(a.hostname, '') AS hostname, COALESCE(a.ipv4, '') AS ipv4,
              COALESCE(loc.name, '') AS location
         FROM findings f
         JOIN assessment_scripts s ON s.id = f.script_id
         JOIN adhics_controls c ON c.id = s.control_id
         JOIN assets a ON a.id = f.asset_id
         LEFT JOIN locations loc ON loc.id = a.location_id
        ORDER BY c.code, f.id`;
  const rows = status ? getDb().prepare(sql).all(status) : getDb().prepare(sql).all();

  const grouped = new Map<string, ReportPreviewSection>();
  for (const row of rows) {
    const code = str(row.control_code);
    const title = str(row.control_title);
    const key = `${code} ${title}`;
    if (!grouped.has(key)) {
      grouped.set(key, {
        heading: key,
        columns: [
          { key: 'hostname', label: 'Hostname' },
          { key: 'ipv4', label: 'IP' },
          { key: 'location', label: 'Location' },
          { key: 'status', label: 'Status' },
          { key: 'finding', label: 'Finding' },
        ],
        rows: [],
      });
    }
    grouped.get(key)?.rows.push({
      hostname: str(row.hostname) || '—',
      ipv4: str(row.ipv4) || '—',
      location: str(row.location) || '—',
      status: str(row.status),
      finding: str(row.finding_title),
    });
  }

  const label =
    query.status && query.status !== 'all'
      ? `Compliance monitoring (${query.status})`
      : 'Compliance monitoring';
  return {
    kind: 'compliance',
    title: label,
    subtitle: query.status && query.status !== 'all' ? `Status: ${query.status}` : 'All statuses',
    showSignature: true,
    preparedBy: preparedBy(),
    sections: [...grouped.values()],
  };
}

export function buildReportPreview(query: ReportQuery): ReportPreview {
  if (query.kind === 'assets') {
    return buildAssetListPreview(query);
  }
  if (query.kind === 'findings') {
    return buildAssessmentFindingsPreview(query);
  }
  return buildCompliancePreview(query);
}
