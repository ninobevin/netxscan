import { ipcMain } from 'electron';
import { requireAppSession, requireRole } from '../auth/session';
import { errorMessage } from '../ipc/error-message';
import { asBody, asNumber, asString } from '../ipc/payload';
import { ipcChannels } from '../shared/ipc-channels';
import type {
  ControlCategory,
  ControlStatus,
  FindingSeverity,
  FindingStatus,
  ScriptRunner,
} from '../shared/adhics-types';
import {
  countControlsByCategory,
  getFacilityLevel,
  saveControlSettings,
  setFacilityLevel,
  setNotApplicable,
} from './control-settings';
import {
  deleteControl,
  deleteDomain,
  deleteFamily,
  deleteScript,
  listAdhicsTree,
  listFindings,
  listLeafControls,
  listScripts,
  saveControl,
  saveDomain,
  saveFamily,
  saveScript,
  updateFindingStatus,
} from './repository';

function wrapTree(fn: () => ReturnType<typeof listAdhicsTree>) {
  try {
    requireRole('administrator');
    return { ok: true as const, domains: fn() };
  } catch (error) {
    return { ok: false as const, error: errorMessage(error) };
  }
}

function facilityLevel() {
  return { ok: true as const, level: getFacilityLevel(), counts: countControlsByCategory() };
}

export function registerAdhicsIpc(): void {
  ipcMain.handle(ipcChannels.adhicsTree, () => {
    try {
      requireAppSession();
      return { ok: true, domains: listAdhicsTree() };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });

  ipcMain.handle(ipcChannels.adhicsLeafList, () => {
    try {
      requireAppSession();
      return { ok: true, controls: listLeafControls() };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });

  ipcMain.handle(ipcChannels.adhicsSaveDomain, (_event, payload: unknown) => {
    const input = asBody(payload);
    return wrapTree(() =>
      saveDomain({
        id: asNumber(input.id),
        code: asString(input.code),
        name: asString(input.name),
      }),
    );
  });

  ipcMain.handle(ipcChannels.adhicsDeleteDomain, (_event, payload: unknown) => {
    const id = asNumber(asBody(payload).id);
    if (!id) {
      return { ok: false, error: 'Domain id is required.' };
    }
    return wrapTree(() => deleteDomain(id));
  });

  ipcMain.handle(ipcChannels.adhicsSaveFamily, (_event, payload: unknown) => {
    const input = asBody(payload);
    const domainId = asNumber(input.domainId);
    if (!domainId) {
      return { ok: false, error: 'Domain is required.' };
    }
    return wrapTree(() =>
      saveFamily({
        id: asNumber(input.id),
        domainId,
        code: asString(input.code),
        title: asString(input.title),
      }),
    );
  });

  ipcMain.handle(ipcChannels.adhicsDeleteFamily, (_event, payload: unknown) => {
    const id = asNumber(asBody(payload).id);
    if (!id) {
      return { ok: false, error: 'Family id is required.' };
    }
    return wrapTree(() => deleteFamily(id));
  });

  ipcMain.handle(ipcChannels.adhicsSaveControl, (_event, payload: unknown) => {
    const input = asBody(payload);
    const familyId = asNumber(input.familyId);
    if (!familyId) {
      return { ok: false, error: 'Family is required.' };
    }
    return wrapTree(() =>
      saveControl({
        id: asNumber(input.id),
        familyId,
        code: asString(input.code),
        title: asString(input.title),
        tags: asString(input.tags),
        description: asString(input.description),
        status: asString(input.status) as ControlStatus,
        category: asString(input.category) as ControlCategory,
      }),
    );
  });

  ipcMain.handle(ipcChannels.adhicsDeleteControl, (_event, payload: unknown) => {
    const id = asNumber(asBody(payload).id);
    if (!id) {
      return { ok: false, error: 'Control id is required.' };
    }
    return wrapTree(() => deleteControl(id));
  });

  ipcMain.handle(ipcChannels.scriptList, () => {
    try {
      requireAppSession();
      return { ok: true, scripts: listScripts() };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });

  ipcMain.handle(ipcChannels.scriptSave, (_event, payload: unknown) => {
    try {
      const { username } = requireRole('administrator');
      const input = asBody(payload);
      const controlId = asNumber(input.controlId);
      if (!controlId) {
        return { ok: false, error: 'Control is required.' };
      }
      return {
        ok: true,
        scripts: saveScript(
          {
            id: asNumber(input.id),
            controlId,
            name: asString(input.name),
            description: asString(input.description),
            runner: asString(input.runner) as ScriptRunner,
            severity: asString(input.severity) as FindingSeverity,
            deviceTypeIds: Array.isArray(input.deviceTypeIds)
              ? input.deviceTypeIds.map(Number).filter(Number.isInteger)
              : [],
            enabled: Boolean(input.enabled),
            timeoutSec: asNumber(input.timeoutSec) ?? 30,
            body: asString(input.body),
          },
          input.approvedAi === true ? username : null,
        ),
      };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });

  ipcMain.handle(ipcChannels.scriptDelete, (_event, payload: unknown) => {
    try {
      requireRole('administrator');
      const id = asNumber(asBody(payload).id);
      if (!id) {
        return { ok: false, error: 'Script id is required.' };
      }
      return { ok: true, scripts: deleteScript(id) };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });

  ipcMain.handle(ipcChannels.findingList, () => {
    try {
      requireAppSession();
      return { ok: true, findings: listFindings() };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });

  ipcMain.handle(ipcChannels.findingUpdateStatus, (_event, payload: unknown) => {
    try {
      requireRole('administrator');
      const input = asBody(payload);
      const id = asNumber(input.id);
      if (!id) {
        return { ok: false, error: 'Finding id is required.' };
      }
      return {
        ok: true,
        findings: updateFindingStatus(id, asString(input.status) as FindingStatus),
      };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });

  ipcMain.handle(ipcChannels.adhicsGetLevel, () => {
    try {
      requireAppSession();
      return facilityLevel();
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });

  ipcMain.handle(ipcChannels.adhicsSetLevel, (_event, payload: unknown) => {
    try {
      requireRole('administrator');
      setFacilityLevel(asString(asBody(payload).level) as ControlCategory);
      return facilityLevel();
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });

  ipcMain.handle(ipcChannels.adhicsSaveControlSettings, (_event, payload: unknown) =>
    wrapTree(() => {
      const input = asBody(payload);
      saveControlSettings({
        id: asNumber(input.id) ?? 0,
        technical: Boolean(input.technical),
        needsEvidence: Boolean(input.needsEvidence),
      });
      return listAdhicsTree();
    }),
  );

  ipcMain.handle(ipcChannels.adhicsSetNotApplicable, (_event, payload: unknown) =>
    wrapTree(() => {
      const input = asBody(payload);
      const reason = input.reason === null ? null : asString(input.reason);
      setNotApplicable(asNumber(input.id) ?? 0, reason, requireAppSession().username);
      return listAdhicsTree();
    }),
  );
}
