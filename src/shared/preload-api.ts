import type {
  LoginResult,
  PublicSession,
  TotpBeginResult,
  UserListResult,
  UserProfile,
  UserRole,
} from './auth-types';
import type {
  AdScanResult,
  AddToAssetsResult,
  AssetBulkUpdate,
  AssetListResult,
  AssetsChanged,
  CatalogResult,
  CategoryListResult,
  DeviceRule,
  JobKind,
  JobProgress,
  LocationListResult,
  OkError,
  ScanProgress,
  ScanRequest,
  ScanRunResult,
} from './asset-types';
import type {
  CompanyBrandingResult,
  CompanyLogoResult,
  CompanyProfile,
  CompanyResult,
} from './company-types';
import type { ReportPreviewResult, ReportQuery, ReportSaveResult, BatchListResult } from './report-types';
import type {
  AdhicsFindingListResult,
  AdhicsScriptListResult,
  AdhicsTreeResult,
  ControlStatus,
  FindingStatus,
  LeafControlOption,
  ScriptResult,
  ScriptRunner,
} from './adhics-types';

export type NetXScanApi = {
  ping: () => Promise<string>;
  getAppVersion: () => Promise<string>;
  login: (username: string, password: string) => Promise<LoginResult>;
  logout: () => Promise<void>;
  getSession: () => Promise<PublicSession | null>;
  getSetupStatus: () => Promise<{ firstTimeSetup: boolean }>;
  updateProfile: (profile: UserProfile) => Promise<LoginResult>;
  changePassword: (currentPassword: string, nextPassword: string) => Promise<LoginResult>;
  beginTotpSetup: () => Promise<TotpBeginResult>;
  confirmTotpSetup: (code: string) => Promise<LoginResult>;
  forgotPassword: (
    username: string,
    authenticatorCode: string,
    nextPassword: string,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  listUsers: () => Promise<UserListResult>;
  addUser: (username: string, password: string, role: UserRole) => Promise<UserListResult>;
  updateUser: (
    id: number,
    input: { username: string; role: UserRole; password?: string },
  ) => Promise<UserListResult>;
  deleteUser: (id: number) => Promise<UserListResult>;
  onSessionChanged: (listener: (session: PublicSession | null) => void) => () => void;
  runScan: (request: ScanRequest) => Promise<ScanRunResult>;
  onScanProgress: (listener: (progress: ScanProgress) => void) => () => void;
  addScanToAssets: (ipv4s: string[]) => Promise<AddToAssetsResult>;
  cancelJob: (job: JobKind) => Promise<OkError>;
  onJobProgress: (listener: (progress: JobProgress) => void) => () => void;
  listAssets: () => Promise<AssetListResult>;
  onAssetsChanged: (listener: (change: AssetsChanged) => void) => () => void;
  bulkUpdateAssets: (input: AssetBulkUpdate) => Promise<OkError>;
  setAssetMac: (id: number, mac: string) => Promise<OkError>;
  deleteAssets: (ids: number[]) => Promise<OkError>;
  refreshAssetStatus: (
    ids: number[],
  ) => Promise<{ ok: true; online: number; offline: number; cancelled: boolean } | { ok: false; error: string }>;
  getCatalog: () => Promise<CatalogResult>;
  saveBranch: (input: { id?: number; name: string; notes: string }) => Promise<CatalogResult>;
  deleteBranch: (id: number) => Promise<CatalogResult>;
  setBranchSubnets: (
    branchId: number,
    subnets: Array<{ cidr: string; label: string; defaultLocationId: number | null }>,
  ) => Promise<CatalogResult>;
  saveLocation: (input: { id?: number; branchId: number; name: string }) => Promise<CatalogResult>;
  deleteLocation: (id: number) => Promise<CatalogResult>;
  saveCategory: (input: { id?: number; name: string; icon: string }) => Promise<CatalogResult>;
  deleteCategory: (id: number) => Promise<CatalogResult>;
  saveRule: (input: Omit<DeviceRule, 'id'> & { id?: number }) => Promise<CatalogResult>;
  deleteRule: (id: number) => Promise<CatalogResult>;
  listCategories: () => Promise<CategoryListResult>;
  listLocations: () => Promise<LocationListResult>;
  getCompany: () => Promise<CompanyResult>;
  getCompanyBranding: () => Promise<CompanyBrandingResult>;
  updateCompany: (profile: CompanyProfile) => Promise<CompanyResult>;
  chooseCompanyLogo: () => Promise<CompanyLogoResult>;
  clearCompanyLogo: () => Promise<CompanyResult>;
  getAdhicsTree: () => Promise<AdhicsTreeResult>;
  listLeafControls: () => Promise<{ ok: true; controls: LeafControlOption[] } | { ok: false; error: string }>;
  saveAdhicsDomain: (input: { id?: number; code: string; name: string }) => Promise<AdhicsTreeResult>;
  deleteAdhicsDomain: (id: number) => Promise<AdhicsTreeResult>;
  saveAdhicsFamily: (input: {
    id?: number;
    domainId: number;
    code: string;
    title: string;
  }) => Promise<AdhicsTreeResult>;
  deleteAdhicsFamily: (id: number) => Promise<AdhicsTreeResult>;
  saveAdhicsControl: (input: {
    id?: number;
    familyId: number;
    code: string;
    title: string;
    tags: string;
    description: string;
    status: ControlStatus;
  }) => Promise<AdhicsTreeResult>;
  deleteAdhicsControl: (id: number) => Promise<AdhicsTreeResult>;
  listAssessmentScripts: () => Promise<AdhicsScriptListResult>;
  saveAssessmentScript: (input: {
    id?: number;
    controlId: number;
    name: string;
    runner: ScriptRunner;
    enabled: boolean;
    timeoutSec: number;
    body: string;
  }) => Promise<AdhicsScriptListResult>;
  deleteAssessmentScript: (id: number) => Promise<AdhicsScriptListResult>;
  setScriptResult: (id: number, result: ScriptResult) => Promise<AdhicsScriptListResult>;
  listFindings: () => Promise<AdhicsFindingListResult>;
  updateFindingStatus: (id: number, status: FindingStatus) => Promise<AdhicsFindingListResult>;
  listReportBatches: () => Promise<BatchListResult>;
  getReportPreview: (query: ReportQuery) => Promise<ReportPreviewResult>;
  saveComplianceReport: (query: ReportQuery) => Promise<ReportSaveResult>;
  scanActiveDirectory: () => Promise<AdScanResult>;
  checkAccessibility: (ids: number[]) => Promise<{ ok: true; cancelled: boolean } | { ok: false; error: string }>;
  getWindowsIdentity: () => Promise<{ ok: true; username: string } | { ok: false; error: string }>;
};

declare global {
  interface Window {
    netxscan: NetXScanApi;
  }
}

export {};
