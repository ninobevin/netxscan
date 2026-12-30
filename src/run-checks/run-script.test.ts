import { afterEach, describe, expect, it, vi } from 'vitest';
import { runProcess } from '../scan/run-process';
import { parseScriptOutput, runScript } from './run-script';

vi.mock('../scan/run-process', () => ({ runProcess: vi.fn() }));

const credential = { username: 'CLINIC\\admin', password: 'secret' };

function run(target = 'PC-1', signal = new AbortController().signal, timeoutSec = 30) {
  return runScript('Test {{ComputerName}}', { target, timeoutSec, credential, signal });
}

/** Never finishes, until it is stopped. */
function hang(): void {
  vi.mocked(runProcess).mockImplementation(
    (_command, _args, { signal }) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason));
      }),
  );
}

afterEach(() => vi.clearAllMocks());

describe('the answer of a script', () => {
  it.each([
    ['{"result":"pass","summary":"Fine"}', 'pass', 'Fine'],
    ['WARNING: slow\r\n{"result":"Fail","summary":" Off "}\r\n', 'fail', 'Off'],
    ['{"result":"error"}', 'error', ''],
    ['{"result":"maybe"}', 'error', 'The script did not return Pass, Fail or Error.'],
    ['It works', 'error', 'The script did not return Pass, Fail or Error.'],
    ['', 'error', 'The script did not return an answer.'],
  ])('%s is %s', (output, result, summary) => {
    expect(parseScriptOutput(output)).toEqual({ result, summary });
  });
});

describe('running a script', () => {
  it('sends the script and the login on stdin, not on the command line', async () => {
    vi.mocked(runProcess).mockResolvedValue('{"result":"pass","summary":"Fine"}');
    expect(await run()).toEqual({ result: 'pass', summary: 'Fine' });

    const [, args, { stdin }] = vi.mocked(runProcess).mock.calls[0];
    expect(args.join(' ')).not.toContain('secret');
    expect(JSON.parse(Buffer.from(stdin ?? '', 'base64').toString())).toMatchObject({
      ...credential,
      script: 'Test PC-1',
    });
  });

  it.each(["PC'; Remove-Item C:\\", 'PC$(calc)', '-Port', 'PC 1', ''])(
    'refuses %s as a device name',
    async (target) => {
      expect((await run(target)).result).toBe('error');
      expect(runProcess).not.toHaveBeenCalled();
    },
  );

  it('is an Error when the time limit passes', async () => {
    hang();
    expect(await run('PC-1', undefined, 0.01)).toEqual({
      result: 'error',
      summary: 'The script did not finish within 0.01 seconds.',
    });
  });

  it('has no result when it is cancelled', async () => {
    hang();
    const controller = new AbortController();
    const running = run('PC-1', controller.signal);
    controller.abort();
    await expect(running).rejects.toThrow();
  });
});
