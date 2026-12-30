import path from 'node:path';
import type { CheckResult } from '../shared/assessment-types';
import { nmapExecutable } from '../scan/nmap-path';
import { runProcess } from '../scan/run-process';
import type { WinrmCredential } from '../scan/winrm';

export type ScriptResult = { result: CheckResult; summary: string };

type ScriptOptions = {
  /** A hostname or IP address. */
  target: string;
  timeoutSec: number;
  /** The Windows login for scripts that run on the device. Leave out for nmap checks. */
  credential?: WinrmCredential;
  signal: AbortSignal;
};

const MAX_SUMMARY_LENGTH = 500;
const RESULTS: CheckResult[] = ['pass', 'fail', 'error'];

/**
 * Runs the script it gets on stdin, so the password is never on a command line. Every
 * Invoke-Command in the script signs in with the given login. If the device can't be reached or
 * the script stops, the reason is returned as an Error.
 */
const RUNNER = `
$raw = @($input) -join ''
try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false } catch {}
try {
  $job = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($raw)) | ConvertFrom-Json
  if ($job.nmapFolder) { $env:PATH = $job.nmapFolder + [IO.Path]::PathSeparator + $env:PATH }
  if ($job.username) {
    $password = ConvertTo-SecureString $job.password -AsPlainText -Force
    $PSDefaultParameterValues = @{
      'Invoke-Command:Credential'  = New-Object System.Management.Automation.PSCredential $job.username, $password
      'Invoke-Command:ErrorAction' = 'Stop'
    }
  }
  $script = [scriptblock]::Create($job.script)
  $raw = $job = $password = $null
  & $script
} catch {
  @{ result = 'error'; summary = 'The script stopped: ' + $_.Exception.Message } | ConvertTo-Json -Compress
}`;

/** Names come from the network, so anything that PowerShell could read as code is refused. */
export function isSafeTarget(target: string): boolean {
  return /^[A-Za-z0-9_][A-Za-z0-9._-]*$/.test(target);
}

function error(summary: string): ScriptResult {
  return { result: 'error', summary };
}

/** Reads the result a script printed. Anything else, including no answer, is an Error. */
export function parseScriptOutput(output: string): ScriptResult {
  const json = output.slice(output.indexOf('{'), output.lastIndexOf('}') + 1);
  try {
    const answer = JSON.parse(json) as { result?: unknown; summary?: unknown };
    const result = RESULTS.find((item) => item === String(answer.result).trim().toLowerCase());
    if (result) {
      const summary = typeof answer.summary === 'string' ? answer.summary.trim() : '';
      return { result, summary: summary.slice(0, MAX_SUMMARY_LENGTH) };
    }
  } catch {
    /* not JSON */
  }
  return error(
    output.trim()
      ? 'The script did not return Pass, Fail or Error.'
      : 'The script did not return an answer.',
  );
}

/** Runs one check. Rejects only when the task is cancelled. */
export async function runScript(
  body: string,
  { target, timeoutSec, credential, signal }: ScriptOptions,
): Promise<ScriptResult> {
  if (!isSafeTarget(target)) {
    return error('The device name has characters that are not allowed.');
  }
  const nmap = nmapExecutable();
  const job = {
    script: body.replaceAll('{{ComputerName}}', target),
    nmapFolder: path.isAbsolute(nmap) ? path.dirname(nmap) : null,
    ...credential,
  };
  const timeLimit = AbortSignal.timeout(timeoutSec * 1000);
  try {
    const output = await runProcess(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', RUNNER],
      {
        signal: AbortSignal.any([signal, timeLimit]),
        stdin: Buffer.from(JSON.stringify(job), 'utf8').toString('base64'),
      },
    );
    return parseScriptOutput(output);
  } catch {
    signal.throwIfAborted();
    return error(
      timeLimit.aborted
        ? `The script did not finish within ${timeoutSec} seconds.`
        : 'PowerShell could not start on this computer.',
    );
  }
}
