import { contextBridge, ipcRenderer } from 'electron';
import { ipcChannels } from './shared/ipc-channels';
import type { NetXScanApi } from './shared/preload-api';
import type { FoundHost } from './shared/scan-types';
import type { WinrmProgress } from './shared/asset-types';
import type { RunningTask } from './shared/task-types';

const api: NetXScanApi = Object.freeze({
  ping: () => ipcRenderer.invoke(ipcChannels.ping),
  getAppVersion: () => ipcRenderer.invoke(ipcChannels.getAppVersion),
  login: (username, password, code) =>
    ipcRenderer.invoke(ipcChannels.login, { username, password, code }),
  logout: () => ipcRenderer.invoke(ipcChannels.logout),
  getSession: () => ipcRenderer.invoke(ipcChannels.getSession),
  getSetupStatus: () => ipcRenderer.invoke(ipcChannels.setupStatus),
  updateProfile: (profile) => ipcRenderer.invoke(ipcChannels.profileUpdate, profile),
  changePassword: (currentPassword, nextPassword) =>
    ipcRenderer.invoke(ipcChannels.changePassword, { currentPassword, nextPassword }),
  beginTotpSetup: () => ipcRenderer.invoke(ipcChannels.totpBegin),
  confirmTotpSetup: (code) => ipcRenderer.invoke(ipcChannels.totpConfirm, { code }),
  forgotPassword: (username, authenticatorCode, nextPassword) =>
    ipcRenderer.invoke(ipcChannels.forgotPassword, {
      username,
      code: authenticatorCode,
      password: nextPassword,
    }),
  listUsers: () => ipcRenderer.invoke(ipcChannels.userList),
  addUser: (username, password, role) =>
    ipcRenderer.invoke(ipcChannels.userAdd, { username, password, role }),
  updateUser: (id, input) => ipcRenderer.invoke(ipcChannels.userUpdate, { id, ...input }),
  deleteUser: (id) => ipcRenderer.invoke(ipcChannels.userDelete, { id }),
  resetAuthenticator: (id) => ipcRenderer.invoke(ipcChannels.userResetAuthenticator, { id }),
  getSecuritySettings: () => ipcRenderer.invoke(ipcChannels.securityGetSettings),
  saveSecuritySettings: (settings) =>
    ipcRenderer.invoke(ipcChannels.securitySaveSettings, settings),
  getRunningTask: () => ipcRenderer.invoke(ipcChannels.taskCurrent),
  cancelRunningTask: () => ipcRenderer.invoke(ipcChannels.taskCancel),
  onTaskStatus: (listener) => {
    const wrapped = (_event: unknown, task: RunningTask | null) => {
      listener(task);
    };
    ipcRenderer.on(ipcChannels.taskStatus, wrapped);
    return () => {
      ipcRenderer.removeListener(ipcChannels.taskStatus, wrapped);
    };
  },
  getHostSubnet: () => ipcRenderer.invoke(ipcChannels.scanHostSubnet),
  runScan: (target, mode) =>
    ipcRenderer.invoke(ipcChannels.scanRun, { target, mode }),
  onScanHostFound: (listener) => {
    const wrapped = (_event: unknown, host: FoundHost) => {
      listener(host);
    };
    ipcRenderer.on(ipcChannels.scanHostFound, wrapped);
    return () => {
      ipcRenderer.removeListener(ipcChannels.scanHostFound, wrapped);
    };
  },
  listScans: () => ipcRenderer.invoke(ipcChannels.scanList),
  getScan: (id, compareWithId) => ipcRenderer.invoke(ipcChannels.scanGet, { id, compareWithId }),
  addScanToAssets: (scanId, ipv4s) =>
    ipcRenderer.invoke(ipcChannels.scanAddToAssets, { scanId, ipv4s }),
  linkScanToAsset: (scanId, ipv4, assetId) =>
    ipcRenderer.invoke(ipcChannels.scanLinkToAsset, { scanId, ipv4, assetId }),
  listAssets: () => ipcRenderer.invoke(ipcChannels.assetList),
  updateAsset: (id, input) =>
    ipcRenderer.invoke(ipcChannels.assetUpdate, { id, ...input }),
  mergeAssets: (keepId, removeId) =>
    ipcRenderer.invoke(ipcChannels.assetMerge, { keepId, removeId }),
  removeAssetIdentifier: (id, value) =>
    ipcRenderer.invoke(ipcChannels.assetRemoveIdentifier, { id, value }),
  setAssetsLocation: (ids, locationId) =>
    ipcRenderer.invoke(ipcChannels.assetSetLocation, { ids, locationId }),
  deleteAssets: (ids) => ipcRenderer.invoke(ipcChannels.assetDelete, { ids }),
  listCategories: () => ipcRenderer.invoke(ipcChannels.categoryList),
  addCategory: (name, icon) =>
    ipcRenderer.invoke(ipcChannels.categoryAdd, { name, icon }),
  updateCategory: (id, name, icon) =>
    ipcRenderer.invoke(ipcChannels.categoryUpdate, { id, name, icon }),
  deleteCategory: (id) => ipcRenderer.invoke(ipcChannels.categoryDelete, { id }),
  listLocations: () => ipcRenderer.invoke(ipcChannels.locationList),
  saveLocation: (input) => ipcRenderer.invoke(ipcChannels.locationSave, input),
  deleteLocation: (id) => ipcRenderer.invoke(ipcChannels.locationDelete, { id }),
  saveBranch: (input) => ipcRenderer.invoke(ipcChannels.branchSave, input),
  deleteBranch: (id) => ipcRenderer.invoke(ipcChannels.branchDelete, { id }),
  getCompany: () => ipcRenderer.invoke(ipcChannels.companyGet),
  getCompanyBranding: () => ipcRenderer.invoke(ipcChannels.companyBranding),
  updateCompany: (profile) => ipcRenderer.invoke(ipcChannels.companyUpdate, profile),
  chooseCompanyLogo: () => ipcRenderer.invoke(ipcChannels.companySetLogo),
  clearCompanyLogo: () => ipcRenderer.invoke(ipcChannels.companyClearLogo),
  getAdhicsTree: () => ipcRenderer.invoke(ipcChannels.adhicsTree),
  listLeafControls: () => ipcRenderer.invoke(ipcChannels.adhicsLeafList),
  saveAdhicsDomain: (input) => ipcRenderer.invoke(ipcChannels.adhicsSaveDomain, input),
  deleteAdhicsDomain: (id) => ipcRenderer.invoke(ipcChannels.adhicsDeleteDomain, { id }),
  saveAdhicsFamily: (input) => ipcRenderer.invoke(ipcChannels.adhicsSaveFamily, input),
  deleteAdhicsFamily: (id) => ipcRenderer.invoke(ipcChannels.adhicsDeleteFamily, { id }),
  saveAdhicsControl: (input) => ipcRenderer.invoke(ipcChannels.adhicsSaveControl, input),
  deleteAdhicsControl: (id) => ipcRenderer.invoke(ipcChannels.adhicsDeleteControl, { id }),
  getFacilityLevel: () => ipcRenderer.invoke(ipcChannels.adhicsGetLevel),
  setFacilityLevel: (level) => ipcRenderer.invoke(ipcChannels.adhicsSetLevel, { level }),
  saveControlSettings: (input) =>
    ipcRenderer.invoke(ipcChannels.adhicsSaveControlSettings, input),
  setNotApplicable: (id, reason) =>
    ipcRenderer.invoke(ipcChannels.adhicsSetNotApplicable, { id, reason }),
  listAssessmentScripts: () => ipcRenderer.invoke(ipcChannels.scriptList),
  saveAssessmentScript: (input) => ipcRenderer.invoke(ipcChannels.scriptSave, input),
  deleteAssessmentScript: (id) => ipcRenderer.invoke(ipcChannels.scriptDelete, { id }),
  getAiSettings: () => ipcRenderer.invoke(ipcChannels.aiGetSettings),
  saveAiSettings: (input) => ipcRenderer.invoke(ipcChannels.aiSaveSettings, input),
  removeAiKey: () => ipcRenderer.invoke(ipcChannels.aiRemoveKey),
  writeScriptWithAi: (request) => ipcRenderer.invoke(ipcChannels.aiWriteScript, request),
  listAssessments: () => ipcRenderer.invoke(ipcChannels.assessmentList),
  getAssessment: (id) => ipcRenderer.invoke(ipcChannels.assessmentGet, { id }),
  getStartOverview: () => ipcRenderer.invoke(ipcChannels.assessmentStartOverview),
  startAssessment: (input) => ipcRenderer.invoke(ipcChannels.assessmentStart, input),
  recordResult: (resultId, result) =>
    ipcRenderer.invoke(ipcChannels.assessmentRecordResult, { resultId, result }),
  setNotCheckedReason: (deviceId, reason) =>
    ipcRenderer.invoke(ipcChannels.assessmentSetNotCheckedReason, { deviceId, reason }),
  getRunOverview: (assessmentId) =>
    ipcRenderer.invoke(ipcChannels.runOverview, { assessmentId }),
  runChecks: (assessmentId, login) =>
    ipcRenderer.invoke(ipcChannels.runStart, { assessmentId, ...login }),
  finishAssessment: (id) => ipcRenderer.invoke(ipcChannels.assessmentFinish, { id }),
  discardAssessment: (id) => ipcRenderer.invoke(ipcChannels.assessmentDiscard, { id }),
  listDocuments: (controlId) => ipcRenderer.invoke(ipcChannels.documentList, { controlId }),
  listAllDocuments: () => ipcRenderer.invoke(ipcChannels.documentListAll),
  addDocument: (input) => ipcRenderer.invoke(ipcChannels.documentAdd, input),
  replaceDocument: (id) => ipcRenderer.invoke(ipcChannels.documentReplace, { id }),
  setDocumentControls: (id, controlIds) =>
    ipcRenderer.invoke(ipcChannels.documentSetControls, { id, controlIds }),
  removeDocument: (id, controlId) =>
    ipcRenderer.invoke(ipcChannels.documentRemove, { id, controlId }),
  openDocument: (versionId) => ipcRenderer.invoke(ipcChannels.documentOpen, { versionId }),
  getControlReview: (controlId) => ipcRenderer.invoke(ipcChannels.reviewGet, { controlId }),
  saveControlReview: (controlId, input) =>
    ipcRenderer.invoke(ipcChannels.reviewSave, { controlId, ...input }),
  getNeededEvidence: (controlId) =>
    ipcRenderer.invoke(ipcChannels.neededEvidenceGet, { controlId }),
  askNeededEvidence: (controlId) =>
    ipcRenderer.invoke(ipcChannels.neededEvidenceAsk, { controlId }),
  assessEvidence: (controlId, versionIds) =>
    ipcRenderer.invoke(ipcChannels.evidenceAssess, { controlId, versionIds }),
  getComplianceSummary: () => ipcRenderer.invoke(ipcChannels.complianceSummary),
  getDeviceCompliance: (assetId) =>
    ipcRenderer.invoke(ipcChannels.complianceDevice, { assetId }),
  listCurrentResults: () => ipcRenderer.invoke(ipcChannels.assessmentCurrentResults),
  listResultHistory: (assetId, scriptId) =>
    ipcRenderer.invoke(ipcChannels.assessmentResultHistory, { assetId, scriptId }),
  listFindings: () => ipcRenderer.invoke(ipcChannels.findingList),
  updateFindingStatus: (id, status) =>
    ipcRenderer.invoke(ipcChannels.findingUpdateStatus, { id, status }),
  getReportPreview: (query) => ipcRenderer.invoke(ipcChannels.reportPreview, query),
  saveComplianceReport: (query) => ipcRenderer.invoke(ipcChannels.reportSavePdf, query),
  checkAccessibility: (ids, username, password) =>
    ipcRenderer.invoke(ipcChannels.assetsCheckAccessibility, { ids, username, password }),
  getWindowsIdentity: () => ipcRenderer.invoke(ipcChannels.assetsWindowsIdentity),
  onWinrmProgress: (listener) => {
    const wrapped = (_event: unknown, progress: WinrmProgress) => {
      listener(progress);
    };
    ipcRenderer.on(ipcChannels.assetsWinrmProgress, wrapped);
    return () => {
      ipcRenderer.removeListener(ipcChannels.assetsWinrmProgress, wrapped);
    };
  },
});

contextBridge.exposeInMainWorld('netxscan', api);
