import os from 'node:os';
import { asString } from '../ipc/payload';
import { runPowerShell, tryProcess } from './run-process';

function computerArg(host: string): string {
  return host.replace(/'/g, "''");
}

export function isIpv4Literal(value: string): boolean {
  return /^\d{1,3}(?:\.\d{1,3}){3}$/.test(value.trim());
}

export type WinrmCredential = {
  username: string;
  password: string;
};

export function windowsIdentity(): string {
  const user = os.userInfo().username.trim();
  const domain = process.env.USERDOMAIN?.trim();
  return domain ? `${domain}\\${user}` : user;
}

export type WinrmDetails = {
  osVersion: string | null;
  macAddress: string | null;
  hostname: string | null;
};

function parseRemoteHostname(raw: string, ipv4: string): string | null {
  const line = raw
    .split(/\r?\n/)
    .map((part) => part.trim())
    .find(Boolean);
  if (!line) {
    return null;
  }
  if (line.toLowerCase() === ipv4.trim().toLowerCase()) {
    return null;
  }
  return line;
}

/** Null when the computer returned nothing, such as after a wrong password. */
function parseRemoteInfo(raw: string, ipv4: string): WinrmDetails | null {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) {
    return null;
  }
  try {
    const info = JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
    return {
      osVersion: asString(info.os).trim() || null,
      macAddress: asString(info.mac).trim().toUpperCase() || null,
      hostname: parseRemoteHostname(asString(info.hostname), ipv4),
    };
  } catch {
    return null;
  }
}

function invokeCommandWithCredential(
  computerName: string,
  username: string,
  scriptBlock: string,
  extra = '',
): string {
  const name = computerArg(computerName);
  const user = computerArg(username);
  return [
    "$pass = (($input | Out-String).TrimEnd())",
    '$sec = ConvertTo-SecureString $pass -AsPlainText -Force',
    `$cred = New-Object System.Management.Automation.PSCredential('${user}', $sec)`,
    `try { Invoke-Command -ComputerName '${name}' -Credential $cred ${extra}-ScriptBlock { ${scriptBlock} } -ErrorAction Stop } catch { '' }`,
  ].join('; ');
}

async function probeTestWsman(ipv4: string, signal: AbortSignal): Promise<boolean> {
  const ip = computerArg(ipv4);
  const test = await runPowerShell(
    `try { Test-WSMan -ComputerName '${ip}' -ErrorAction Stop | Out-Null; 'OK' } catch { 'FAIL' }`,
    { signal, timeoutMs: 8000 },
  );
  return test === 'OK';
}

/** Tests WinRM, and tries to start it on the computer when it doesn't answer. */
export async function testWinrm(ipv4: string, signal: AbortSignal): Promise<boolean> {
  if (await probeTestWsman(ipv4, signal)) {
    return true;
  }
  await tryProcess('sc.exe', [`\\\\${ipv4}`, 'start', 'WinRM'], { signal, timeoutMs: 8000 });
  return probeTestWsman(ipv4, signal);
}

/** Reads details by computer name, never by IP address. Null when they could not be read. */
export async function invokeWinrmDetails(
  computerName: string,
  ipv4: string,
  credential: WinrmCredential,
  signal: AbortSignal,
): Promise<WinrmDetails | null> {
  const ip = computerArg(ipv4);
  const remote = await runPowerShell(
    invokeCommandWithCredential(
      computerName,
      credential.username,
      [
        'param($want)',
        "$o = Get-CimInstance Win32_OperatingSystem",
        "$os = ($o.Caption + ' ' + $o.Version).Trim()",
        '$cfgs = @(Get-CimInstance Win32_NetworkAdapterConfiguration | Where-Object { $_.MACAddress })',
        '$m = $cfgs | Where-Object { $_.IPAddress -contains $want } | Select-Object -First 1',
        "$mac = if ($m) { $m.MACAddress } elseif ($cfgs.Count -gt 0) { $cfgs[0].MACAddress } else { '' }",
        '$hn = (hostname | Out-String).Trim()',
        'if (-not $hn) { $hn = [string]$env:COMPUTERNAME }',
        '[ordered]@{ os = $os; mac = $mac; hostname = $hn } | ConvertTo-Json -Compress',
      ].join('; '),
      `-ArgumentList '${ip}' `,
    ),
    { signal, timeoutMs: 20000, stdin: credential.password },
  );
  return parseRemoteInfo(remote, ipv4);
}
