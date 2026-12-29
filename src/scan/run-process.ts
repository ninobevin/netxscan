import { spawn } from 'node:child_process';

type ProcessOptions = {
  /** Aborting this stops the program. */
  signal: AbortSignal;
  timeoutMs?: number;
  stdin?: string;
  onOutput?: (chunk: string) => void;
};

/** Runs a program and returns what it printed. Rejects if it can't start or is cancelled. */
export function runProcess(
  command: string,
  args: string[],
  { signal, timeoutMs, stdin, onOutput }: ProcessOptions,
): Promise<string> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const child = spawn(command, args, {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
      signal,
      timeout: timeoutMs,
    });
    let output = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      output += chunk;
      onOutput?.(chunk);
    });
    child.stdin.on('error', () => {
      /* the program closed its input early */
    });
    child.stdin.end(stdin);
    child.on('error', reject);
    child.on('close', () => resolve(output));
  });
}

/** Like `runProcess`, but a program that can't start counts as no output. */
export async function tryProcess(
  command: string,
  args: string[],
  options: ProcessOptions,
): Promise<string> {
  try {
    return await runProcess(command, args, options);
  } catch {
    options.signal.throwIfAborted();
    return '';
  }
}

export async function runPowerShell(command: string, options: ProcessOptions): Promise<string> {
  const args = ['-NoProfile', '-NonInteractive', '-Command', command];
  return (await tryProcess('powershell.exe', args, options)).trim();
}
