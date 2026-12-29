export type ReportKind = 'overall' | 'device' | 'assets' | 'findings' | 'compliance';

export type AssetListColumn = 'hostname' | 'macAddress' | 'device' | 'ipv4' | 'location';

export const ASSET_LIST_COLUMNS: Array<{ id: AssetListColumn; label: string }> = [
  { id: 'hostname', label: 'Hostname' },
  { id: 'macAddress', label: 'MAC address' },
  { id: 'device', label: 'Device type' },
  { id: 'ipv4', label: 'IP address' },
  { id: 'location', label: 'Location' },
];

export type ReportTableColumn = {
  key: string;
  label: string;
  /** How wide the column is in the PDF, compared with the others. 1 if not given. */
  width?: number;
};

export type ReportPreviewSection = {
  heading: string;
  columns: ReportTableColumn[];
  rows: Array<Record<string, string>>;
};

export type ReportPreview = {
  kind: ReportKind;
  title: string;
  subtitle: string;
  showSignature: boolean;
  preparedBy: {
    fullName: string;
    position: string;
  };
  sections: ReportPreviewSection[];
};

export type ReportQuery = {
  kind: ReportKind;
  branchId?: number | null;
  locationId?: number | null;
  categoryId?: number | null;
  columns?: AssetListColumn[];
  /**
   * A finished assessment. Without one, the overall and device reports show the current state,
   * and the findings report uses the latest assessment.
   */
  assessmentId?: number | null;
  /** For a device report: an asset, or a device of the chosen assessment. */
  deviceId?: number | null;
  outcome?: 'fail' | 'pass';
  status?: 'all' | 'open' | 'acknowledged' | 'closed';
};

export type ReportPreviewResult =
  | { ok: true; preview: ReportPreview }
  | { ok: false; error: string };

export type ReportSaveResult =
  | { ok: true; path: string }
  | { ok: true; cancelled: true }
  | { ok: false; error: string };
