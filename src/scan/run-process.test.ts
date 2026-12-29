import { expect, it } from 'vitest';
import { runProcess, tryProcess } from './run-process';

const node = process.execPath;
const PRINT_ID_AND_WAIT = 'console.log(process.pid); setInterval(() => {}, 1000)';

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

it('returns what the program printed and passes it input', async () => {
  const { signal } = new AbortController();
  const output = await runProcess(node, ['-e', 'process.stdin.pipe(process.stdout)'], {
    signal,
    stdin: 'hello',
  });
  expect(output).toBe('hello');
});

it.each([runProcess, tryProcess])('stops the program when cancelled (%o)', async (run) => {
  const controller = new AbortController();
  let pid = 0;
  const running = run(node, ['-e', PRINT_ID_AND_WAIT], {
    signal: controller.signal,
    onOutput: (chunk) => {
      pid = Number(chunk);
      controller.abort();
    },
  });
  await expect(running).rejects.toMatchObject({ name: 'AbortError' });
  await expect.poll(() => isRunning(pid)).toBe(false);
});

it('stops a program that takes too long', async () => {
  const { signal } = new AbortController();
  const output = await runProcess(node, ['-e', PRINT_ID_AND_WAIT], { signal, timeoutMs: 1000 });
  expect(isRunning(Number(output))).toBe(false);
});

it('tryProcess treats a missing program as no output', async () => {
  const { signal } = new AbortController();
  expect(await tryProcess('netxscan-no-such-program', [], { signal })).toBe('');
});
