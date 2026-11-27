import { spawn } from 'node:child_process';

export type PingResult = {
  live: boolean;
  ipv4: string | null;
  hostname: string | null;
  ttl: number | null;
};

function runPing(target: string, resolveName: boolean): Promise<string> {
  return new Promise((resolve, reject) => {
    const args = ['-n', '1', '-w', '800'];
    if (resolveName) {
      args.push('-a');
    }
    args.push(target);
    const child = spawn('ping', args, {
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk: string) => {
      stderr += chunk;
    });
    child.on('error', reject);
    child.on('close', () => {
      resolve(`${stdout}\n${stderr}`);
    });
  });
}

/** Parse Windows `ping` output. Exported for unit tests. */
export function parsePingOutput(output: string, target: string): PingResult {
  const unreachable = /Destination host unreachable/i.test(output);
  const ttlMatch = output.match(/TTL=(\d{1,3})/i);
  // TTL only appears on a real echo reply, so it is also a language-independent liveness signal.
  const live = (/Reply from /i.test(output) || ttlMatch !== null) && !unreachable;
  const ttl = live && ttlMatch ? Number(ttlMatch[1]) : null;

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
      ttl,
    };
  }

  const ipOnly = output.match(/Pinging\s+(\d{1,3}(?:\.\d{1,3}){3})\b/i);
  if (ipOnly) {
    return { live, ipv4: ipOnly[1], hostname: null, ttl };
  }

  const fallbackIp = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(target) ? target : null;
  return { live, ipv4: fallbackIp, hostname: live && !fallbackIp ? target : null, ttl };
}

export async function pingHost(target: string, resolveName = true): Promise<PingResult> {
  return parsePingOutput(await runPing(target, resolveName), target);
}
