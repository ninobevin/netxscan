import type { ComplianceSummaryResult, DeviceComplianceResult } from './compliance-types';
import type {
  ControlReviewResult,
  DocumentChangeResult,
  AiAssessmentResult,
  DocumentListResult,
  NeededEvidenceResult,
  DocumentType,
  ReviewResult,
} from './evidence-types';
import type {
  LoginResult,
  PublicSession,
  TotpBeginResult,
  UserListResult,
  UserProfile,
  UserRole,
} from './auth-types';
import type {
  AccessibilityResult,
  AssetListResult,
  CategoryListResult,
  HostSubnetResult,
  OkError,
  WinrmProgress,
} from './asset-types';
import type {
  AddToAssetsResult,
  FoundHost,
  ScanDetailResult,
  ScanListResult,
  ScanMode,
} from './scan-types';
import type { RunChecksResult, RunOverviewResult, WindowsLogin } from './run-types';
import type { RunningTask } from './task-types';
import type { LocationListResult } from './location-types';
import type {
  CompanyBrandingResult,
  CompanyLogoResult,
  CompanyProfile,
  CompanyResult,
} from './company-types';
import type {
  BackupStatusResult,
  CreateBackupResult,
  RestoreBackupResult,
} from './backup-types';
import type { ReportPreviewResult, ReportQuery, ReportSaveResult } from './report-types';
import type {
  AdhicsFindingListResult,
  AdhicsScriptListResult,
  AdhicsTreeResult,
  ControlCategory,
  ControlStatus,
  FacilityLevelResult,
  FindingStatus,
  LeafControlOption,
  ScriptInput,
} from './adhics-types';
import type {
  AiProvider,
  AiSettingsResult,
  ScriptRequest,
  WriteScriptResult,
} from './ai-types';
import type {
  AssessmentDetailResult,
  AssessmentListResult,
  CurrentResultListResult,
  ManualResult,
  NotCheckedReason,
  ResultHistoryResult,
  StartAssessmentInput,
  StartOverviewResult,
} from './assessment-types';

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
  getRunningTask: () => Promise<
    { ok: true; task: RunningTask | null } | { ok: false; error: string }
  >;
  cancelRunningTask: () => Promise<OkError>;
  onTaskStatus: (listener: (task: RunningTask | null) => void) => () => void;
  getHostSubnet: () => Promise<HostSubnetResult>;
  /** Runs a scan and saves it. */
  runScan: (target: string, mode: ScanMode) => Promise<ScanDetailResult>;
  onScanHostFound: (listener: (host: FoundHost) => void) => () => void;
  listScans: () => Promise<ScanListResult>;
  /** Compares it with the newest similar scan unless `compareWithId` is given. */
  getScan: (id: number, compareWithId?: number) => Promise<ScanDetailResult>;
  addScanToAssets: (scanId: number, ipv4s: string[]) => Promise<AddToAssetsResult>;
  /** Records that a device of a scan is one already in the inventory. */
  linkScanToAsset: (scanId: number, ipv4: string, assetId: number) => Promise<OkError>;
  listAssets: () => Promise<AssetListResult>;
  updateAsset: (
    id: number,
    input: { categoryId?: number | null; name?: string | null; inDomain?: boolean | null },
  ) => Promise<AssetListResult>;
  /** Joins two inventory entries of one device, and deletes the second. */
  mergeAssets: (keepId: number, removeId: number) => Promise<AssetListResult>;
  /** Forgets a wrong MAC address or hardware ID of a device. */
  removeAssetIdentifier: (id: number, value: string) => Promise<AssetListResult>;
  setAssetsLocation: (ids: number[], locationId: number | null) => Promise<AssetListResult>;
  deleteAssets: (ids: number[]) => Promise<AssetListResult>;
  listCategories: () => Promise<CategoryListResult>;
  addCategory: (name: string, icon: string) => Promise<CategoryListResult>;
  updateCategory: (id: number, name: string, icon: string) => Promise<CategoryListResult>;
  deleteCategory: (id: number) => Promise<CategoryListResult>;
  listLocations: () => Promise<LocationListResult>;
  saveLocation: (input: {
    id?: number;
    branchId: number;
    name: string;
  }) => Promise<LocationListResult>;
  deleteLocation: (id: number) => Promise<LocationListResult>;
  saveBranch: (input: { id?: number; name: string }) => Promise<LocationListResult>;
  deleteBranch: (id: number) => Promise<LocationListResult>;
  getCompany: () => Promise<CompanyResult>;
  getCompanyBranding: () => Promise<CompanyBrandingResult>;
  updateCompany: (profile: CompanyProfile) => Promise<CompanyResult>;
  chooseCompanyLogo: () => Promise<CompanyLogoResult>;
  clearCompanyLogo: () => Promise<CompanyResult>;
  getBackupStatus: () => Promise<BackupStatusResult>;
  /** Asks where to save, then writes all data to one file encrypted with this password. */
  createBackup: (password: string) => Promise<CreateBackupResult>;
  /** Asks for a backup file, then replaces all data with it and signs everyone out. */
  restoreBackup: (password: string) => Promise<RestoreBackupResult>;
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
    category: ControlCategory;
  }) => Promise<AdhicsTreeResult>;
  deleteAdhicsControl: (id: number) => Promise<AdhicsTreeResult>;
  getFacilityLevel: () => Promise<FacilityLevelResult>;
  setFacilityLevel: (level: ControlCategory) => Promise<FacilityLevelResult>;
  saveControlSettings: (input: {
    id: number;
    technical: boolean;
    needsEvidence: boolean;
  }) => Promise<AdhicsTreeResult>;
  setNotApplicable: (id: number, reason: string | null) => Promise<AdhicsTreeResult>;
  listAssessmentScripts: () => Promise<AdhicsScriptListResult>;
  saveAssessmentScript: (input: ScriptInput) => Promise<AdhicsScriptListResult>;
  deleteAssessmentScript: (id: number) => Promise<AdhicsScriptListResult>;
  getAiSettings: () => Promise<AiSettingsResult>;
  /** Checks that the key works, then saves it. An empty key keeps the saved one. */
  saveAiSettings: (input: {
    provider: AiProvider;
    model: string;
    apiKey: string;
  }) => Promise<AiSettingsResult>;
  removeAiKey: () => Promise<AiSettingsResult>;
  /** Returns a script to review. It is not saved. */
  writeScriptWithAi: (request: ScriptRequest) => Promise<WriteScriptResult>;
  listAssessments: () => Promise<AssessmentListResult>;
  getAssessment: (id: number) => Promise<AssessmentDetailResult>;
  getStartOverview: () => Promise<StartOverviewResult>;
  startAssessment: (input: StartAssessmentInput) => Promise<AssessmentDetailResult>;
  recordResult: (
    resultId: number,
    result: ManualResult | null,
  ) => Promise<AssessmentDetailResult>;
  setNotCheckedReason: (
    deviceId: number,
    reason: NotCheckedReason | null,
  ) => Promise<AssessmentDetailResult>;
  getRunOverview: (assessmentId: number) => Promise<RunOverviewResult>;
  /** Runs the scripts and nmap checks that have no Pass or Fail yet. The login is not saved. */
  runChecks: (assessmentId: number, login: WindowsLogin) => Promise<RunChecksResult>;
  finishAssessment: (id: number) => Promise<AssessmentDetailResult>;
  discardAssessment: (id: number) => Promise<AssessmentListResult>;
  listDocuments: (controlId: number) => Promise<DocumentListResult>;
  listAllDocuments: () => Promise<DocumentListResult>;
  /** Asks for a file, then adds it to the control. */
  addDocument: (input: {
    controlId: number;
    title: string;
    type: DocumentType;
  }) => Promise<DocumentChangeResult>;
  /** Asks for a file, then adds it as a new version. */
  replaceDocument: (id: number) => Promise<DocumentChangeResult>;
  /** Sets which controls a document is evidence for. Only an administrator can take one away. */
  setDocumentControls: (id: number, controlIds: number[]) => Promise<DocumentChangeResult>;
  /** Removes a document from one control. */
  removeDocument: (id: number, controlId: number) => Promise<DocumentChangeResult>;
  openDocument: (versionId: number) => Promise<OkError>;
  getControlReview: (controlId: number) => Promise<ControlReviewResult>;
  saveControlReview: (
    controlId: number,
    input: { result: ReviewResult; note: string },
  ) => Promise<ControlReviewResult>;
  /** What to upload for a control, as written by the AI earlier. */
  getNeededEvidence: (controlId: number) => Promise<NeededEvidenceResult>;
  /** Asks the AI for that list and saves it. */
  askNeededEvidence: (controlId: number) => Promise<NeededEvidenceResult>;
  /** Sends only these files to the AI, and saves its result. */
  assessEvidence: (controlId: number, versionIds: number[]) => Promise<AiAssessmentResult>;
  /** The current scores, and how many controls have each result. */
  getComplianceSummary: () => Promise<ComplianceSummaryResult>;
  /** The current results of one device, and the assessments it was in. */
  getDeviceCompliance: (assetId: number) => Promise<DeviceComplianceResult>;
  listCurrentResults: () => Promise<CurrentResultListResult>;
  listResultHistory: (assetId: number, scriptId: number) => Promise<ResultHistoryResult>;
  listFindings: () => Promise<AdhicsFindingListResult>;
  updateFindingStatus: (id: number, status: FindingStatus) => Promise<AdhicsFindingListResult>;
  getReportPreview: (query: ReportQuery) => Promise<ReportPreviewResult>;
  saveComplianceReport: (query: ReportQuery) => Promise<ReportSaveResult>;
  checkAccessibility: (
    ids: number[],
    username: string,
    password: string,
  ) => Promise<AccessibilityResult>;
  getWindowsIdentity: () => Promise<{ ok: true; username: string } | { ok: false; error: string }>;
  onWinrmProgress: (listener: (event: WinrmProgress) => void) => () => void;
};

declare global {
  interface Window {
    netxscan: NetXScanApi;
  }
}

export {};
