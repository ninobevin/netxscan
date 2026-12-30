import { tryProcess } from '../run-process';

/** Reads the gateways from the default routes in the output of `route print` on Windows. */
export function parseRouters(output: string): string[] {
  const routes = output.matchAll(/^\s*0\.0\.0\.0\s+0\.0\.0\.0\s+(\d{1,3}(?:\.\d{1,3}){3})\s/gm);
  return [...new Set([...routes].map(([, gateway]) => gateway))];
}

/** The routers of this computer, one for each network it is on. */
export async function findRouters(signal: AbortSignal): Promise<string[]> {
  const args = ['print', '-4', '0.0.0.0'];
  return parseRouters(await tryProcess('route', args, { signal, timeoutMs: 5000 }));
}
