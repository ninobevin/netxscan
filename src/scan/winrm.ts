import { spawn } from 'node:child_process';
import os from 'node:os';
import { parseWindowsDetails, type WindowsDetails } from './windows-details';

/**
 * Run a PowerShell command and resolve with stdout (empty on failure/timeout/abort).
 * Remoting uses the signed-in Windows (domain admin) account; no credentials are passed.
 */
export function runPowerShell(command: string, timeoutMs: number, signal?: AbortSignal): Promise<string> {
  return new Promise((resolve) => {
    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', command],
      { windowsHide: true, signal },
    );
    let stdout = '';
    const timer = setTimeout(() => {
      child.kill();
    }, timeoutMs);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.on('error', () => {
      clearTimeout(timer);
      resolve('');
    });
    child.on('close', () => {
      clearTimeout(timer);
      resolve(stdout.trim());
    });
  });
}

function quote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

/** DNS/NetBIOS computer names only; anything else is never put into a command. */
export function isSafeComputerName(value: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9.-]{0,252}$/.test(value) && !isIpv4Literal(value);
}

export function isIpv4Literal(value: string): boolean {
  return /^\d{1,3}(?:\.\d{1,3}){3}$/.test(value.trim());
}

export function windowsIdentity(): string {
  const user = os.userInfo().username.trim();
  const domain = process.env.USERDOMAIN?.trim();
  return domain ? `${domain}\\${user}` : user;
}

const UTF8 = '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8';

const DETAILS_SCRIPT = [
  '$cs = Get-CimInstance Win32_ComputerSystem',
  '$o = Get-CimInstance Win32_OperatingSystem',
  '$bios = Get-CimInstance Win32_BIOS',
  '$enc = Get-CimInstance Win32_SystemEnclosure',
  "$nics = @(Get-CimInstance Win32_NetworkAdapterConfiguration -Filter 'IPEnabled=True' | Where-Object { $_.MACAddress } | ForEach-Object {",
  "  [pscustomobject]@{ mac = $_.MACAddress; ips = @($_.IPAddress | Where-Object { $_ -match '^\\d+\\.\\d+\\.\\d+\\.\\d+$' }); gw = [bool]$_.DefaultIPGateway; metric = [int]$_.IPConnectionMetric }",
  '})',
  "[pscustomobject]@{ name = $env:COMPUTERNAME; os = ($o.Caption + ' ' + $o.Version).Trim(); manufacturer = $cs.Manufacturer; model = $cs.Model; serial = $bios.SerialNumber; chassis = @($enc.ChassisTypes); nics = $nics }",
].join('\n');

const CHUNK_SIZE = 50;

/**
 * Collect OS, hardware and adapter details from many Windows computers in parallel
 * (Invoke-Command fan-out, 32 at a time). Unreachable names are simply missing from the result.
 * `onChunk` reports how many names have been processed so far.
 */
export async function collectWindowsDetails(
  names: string[],
  options: { signal?: AbortSignal; onChunk?: (processed: number) => void } = {},
): Promise<Map<string, WindowsDetails>> {
  const safe = [...new Set(names.filter(isSafeComputerName))];
  const result = new Map<string, WindowsDetails>();
  for (let start = 0; start < safe.length; start += CHUNK_SIZE) {
    if (options.signal?.aborted) {
      break;
    }
    const chunk = safe.slice(start, start + CHUNK_SIZE);
    const command = [
      UTF8,
      `$names = @(${chunk.map(quote).join(',')})`,
      '$opt = New-PSSessionOption -OpenTimeout 5000 -OperationTimeout 30000',
      `$r = @(Invoke-Command -ComputerName $names -ThrottleLimit 32 -SessionOption $opt -ErrorAction SilentlyContinue -ScriptBlock {\n${DETAILS_SCRIPT}\n})`,
      '$out = @($r | ForEach-Object { [pscustomobject]@{ target = $_.PSComputerName; name = $_.name; os = $_.os; manufacturer = $_.manufacturer; model = $_.model; serial = $_.serial; chassis = $_.chassis; nics = $_.nics } })',
      'ConvertTo-Json -InputObject $out -Depth 6 -Compress',
    ].join('\n');
    const raw = await runPowerShell(command, 15 * 60 * 1000, options.signal);
    for (const details of parseWindowsDetails(raw)) {
      result.set(details.target, details);
    }
    options.onChunk?.(Math.min(safe.length, start + chunk.length));
  }
  return result;
}

async function probeTestWsman(target: string): Promise<boolean> {
  const test = await runPowerShell(
    `try { Test-WSMan -ComputerName ${quote(target)} -ErrorAction Stop | Out-Null; 'OK' } catch { 'FAIL' }`,
    8000,
  );
  return test === 'OK';
}

export async function tryStartWinrm(host: string): Promise<void> {
  if (!isSafeComputerName(host) && !isIpv4Literal(host)) {
    return;
  }
  await new Promise<void>((resolve) => {
    const child = spawn('sc.exe', [`\\\\${host}`, 'start', 'WinRM'], {
      windowsHide: true,
    });
    const timer = setTimeout(() => {
      child.kill();
      resolve();
    }, 8000);
    child.on('close', () => {
      clearTimeout(timer);
      resolve();
    });
    child.on('error', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

/** Test WinRM on a host (name or IPv4) and, if asked, try to start the service once. */
export async function testWinrm(target: string, startIfNeeded: boolean): Promise<boolean> {
  const ok = await probeTestWsman(target);
  if (ok || !startIfNeeded) {
    return ok;
  }
  await tryStartWinrm(target);
  return probeTestWsman(target);
}
