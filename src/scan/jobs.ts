import type { JobKind } from '../shared/asset-types';

/** One running job per kind, each cancellable from the renderer via `job:cancel`. */
const running = new Map<JobKind, AbortController>();

export function startJob(kind: JobKind): AbortController | null {
  if (running.has(kind)) {
    return null;
  }
  const controller = new AbortController();
  running.set(kind, controller);
  return controller;
}

export function endJob(kind: JobKind, controller: AbortController): void {
  if (running.get(kind) === controller) {
    running.delete(kind);
  }
}

export function cancelJob(kind: JobKind): boolean {
  const controller = running.get(kind);
  if (!controller) {
    return false;
  }
  controller.abort();
  return true;
}
