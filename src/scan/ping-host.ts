import { runProcess } from './run-process';

export type PingResult = {
  live: boolean;
  ipv4: string | null;
  hostname: string | null;
};

export async function pingHost(target: string, signal: AbortSignal): Promise<PingResult> {
  const output = await runProcess('ping', ['-n', '1', '-w', '800', '-a', target], { signal });
  const unreachable = /Destination host unreachable/i.test(output);
  const live = /Reply from /i.test(output) && !unreachable;

  const named = output.match(
    /Pinging\s+(.+?)\s+\[(\d{1,3}(?:\.\d{1,3}){3})\]/i,
  );
  if (named) {
    const label = named[1].trim();
    const ipv4 = named[2];
    return {
      live,
      ipv4,
      hostname: label === ipv4 ? null : label,
    };
  }

  const ipOnly = output.match(/Pinging\s+(\d{1,3}(?:\.\d{1,3}){3})\b/i);
  if (ipOnly) {
    return { live, ipv4: ipOnly[1], hostname: null };
  }

  const fallbackIp = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(target) ? target : null;
  return { live, ipv4: fallbackIp, hostname: live ? target : null };
}
