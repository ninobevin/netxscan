import { contextBridge, ipcRenderer } from 'electron';
import { ipcChannels } from './shared/ipc-channels';
import type { NetXScanApi } from './shared/preload-api';

/** Subscribe to a push channel; returns the unsubscribe function. */
function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const wrapped = (_event: unknown, payload: T) => {
    listener(payload);
  };
  ipcRenderer.on(channel, wrapped);
  return () => {
    ipcRenderer.removeListener(channel, wrapped);
  };
}

const api: NetXScanApi = Object.freeze({
  ping: () => ipcRenderer.invoke(ipcChannels.ping),
  getAppVersion: () => ipcRenderer.invoke(ipcChannels.getAppVersion),
  login: (username, password) =>
    ipcRenderer.invoke(ipcChannels.login, { username, password }),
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
  onSessionChanged: (listener) => subscribe(ipcChannels.sessionChanged, listener),
  runScan: (request) => ipcRenderer.invoke(ipcChannels.scanRun, request),
  onScanProgress: (listener) => subscribe(ipcChannels.scanProgress, listener),
  addScanToAssets: (ipv4s) => ipcRenderer.invoke(ipcChannels.scanAddToAssets, { ipv4s }),
  cancelJob: (job) => ipcRenderer.invoke(ipcChannels.jobCancel, { job }),
  onJobProgress: (listener) => subscribe(ipcChannels.jobProgress, listener),
  listAssets: () => ipcRenderer.invoke(ipcChannels.assetList),
  onAssetsChanged: (listener) => subscribe(ipcChannels.assetsChanged, listener),
  bulkUpdateAssets: (input) => ipcRenderer.invoke(ipcChannels.assetBulkUpdate, input),
  setAssetMac: (id, mac) => ipcRenderer.invoke(ipcChannels.assetSetMac, { id, mac }),
  deleteAssets: (ids) => ipcRenderer.invoke(ipcChannels.assetDelete, { ids }),
  refreshAssetStatus: (ids) => ipcRenderer.invoke(ipcChannels.assetRefreshStatus, { ids }),
  getCatalog: () => ipcRenderer.invoke(ipcChannels.catalogGet),
  saveBranch: (input) => ipcRenderer.invoke(ipcChannels.branchSave, input),
  deleteBranch: (id) => ipcRenderer.invoke(ipcChannels.branchDelete, { id }),
  setBranchSubnets: (branchId, subnets) =>
    ipcRenderer.invoke(ipcChannels.branchSetSubnets, { branchId, subnets }),
  saveLocation: (input) => ipcRenderer.invoke(ipcChannels.locationSave, input),
  deleteLocation: (id) => ipcRenderer.invoke(ipcChannels.locationDelete, { id }),
  saveCategory: (input) => ipcRenderer.invoke(ipcChannels.categorySave, input),
  deleteCategory: (id) => ipcRenderer.invoke(ipcChannels.categoryDelete, { id }),
  saveRule: (input) => ipcRenderer.invoke(ipcChannels.ruleSave, input),
  deleteRule: (id) => ipcRenderer.invoke(ipcChannels.ruleDelete, { id }),
  listCategories: () => ipcRenderer.invoke(ipcChannels.categoryList),
  listLocations: () => ipcRenderer.invoke(ipcChannels.locationList),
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
  listAssessmentScripts: () => ipcRenderer.invoke(ipcChannels.scriptList),
  saveAssessmentScript: (input) => ipcRenderer.invoke(ipcChannels.scriptSave, input),
  deleteAssessmentScript: (id) => ipcRenderer.invoke(ipcChannels.scriptDelete, { id }),
  setScriptResult: (id, result) =>
    ipcRenderer.invoke(ipcChannels.scriptSetResult, { id, result }),
  listFindings: () => ipcRenderer.invoke(ipcChannels.findingList),
  updateFindingStatus: (id, status) =>
    ipcRenderer.invoke(ipcChannels.findingUpdateStatus, { id, status }),
  listReportBatches: () => ipcRenderer.invoke(ipcChannels.reportBatches),
  getReportPreview: (query) => ipcRenderer.invoke(ipcChannels.reportPreview, query),
  saveComplianceReport: (query) => ipcRenderer.invoke(ipcChannels.reportSavePdf, query),
  scanActiveDirectory: () => ipcRenderer.invoke(ipcChannels.adScan),
  checkAccessibility: (ids) => ipcRenderer.invoke(ipcChannels.assetsCheckAccessibility, { ids }),
  getWindowsIdentity: () => ipcRenderer.invoke(ipcChannels.assetsWindowsIdentity),
});

contextBridge.exposeInMainWorld('netxscan', api);
