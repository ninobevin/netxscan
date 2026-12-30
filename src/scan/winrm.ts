import os from 'node:os';
import { asString } from '../ipc/payload';
import { runPowerShell, tryProcess } from './run-process';

/** Doubles quotes, including the curly ones that PowerShell treats the same way. */
function computerArg(host: string): string {
  return host.replace(/['‘’‚‛]/g, '$&$&');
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
  hostname: string | null;
  /** The ID stored in the PC itself. It is the same on every network and after a reinstall. */
  hardwareId: string | null;
  /** Every built-in or USB network card, such as LAN and Wi-Fi, with the one in use first. */
  macAddresses: string[];
};

/** IDs that some makers leave in every PC, so they don't identify one. */
const PLACEHOLDER_ID = /^(0+|F+|03000200040005000006000700080009)$/;

export function parseHardwareId(raw: string): string | null {
  const id = raw.trim().toUpperCase();
  const digits = id.replace(/-/g, '');
  return digits.length === 32 && !PLACEHOLDER_ID.test(digits) ? id : null;
}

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
      hostname: parseRemoteHostname(asString(info.hostname), ipv4),
      hardwareId: parseHardwareId(asString(info.id)),
      macAddresses: (Array.isArray(info.macs) ? info.macs : [])
        .map((mac) => asString(mac).trim().toUpperCase())
        .filter(Boolean),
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

/** Whether WinRM answers on a computer, given by name or IP address. Changes nothing on it. */
export async function answersWinrm(computer: string, signal: AbortSignal): Promise<boolean> {
  const name = computerArg(computer);
  const test = await runPowerShell(
    `try { Test-WSMan -ComputerName '${name}' -ErrorAction Stop | Out-Null; 'OK' } catch { 'FAIL' }`,
    { signal, timeoutMs: 8000 },
  );
  return test === 'OK';
}

/** Tests WinRM, and tries to start it on the computer when it doesn't answer. */
export async function testWinrm(ipv4: string, signal: AbortSignal): Promise<boolean> {
  if (await answersWinrm(ipv4, signal)) {
    return true;
  }
  await tryProcess('sc.exe', [`\\\\${ipv4}`, 'start', 'WinRM'], { signal, timeoutMs: 8000 });
  return answersWinrm(ipv4, signal);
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
        '$inUse = Get-CimInstance Win32_NetworkAdapterConfiguration | Where-Object { $_.IPAddress -contains $want } | Select-Object -First 1',
        // Virtual cards, such as those of a VPN, can have the same address on many computers.
        "$cards = @(Get-CimInstance Win32_NetworkAdapter | Where-Object { $_.MACAddress -and $_.PNPDeviceID -match '^(PCI|USB|SD|VMBUS)\\\\' })",
        '$macs = @($cards | Sort-Object { $_.MACAddress -ne $inUse.MACAddress } | ForEach-Object { $_.MACAddress })',
        '$id = [string](Get-CimInstance Win32_ComputerSystemProduct).UUID',
        '$hn = (hostname | Out-String).Trim()',
        'if (-not $hn) { $hn = [string]$env:COMPUTERNAME }',
        '[ordered]@{ os = $os; hostname = $hn; id = $id; macs = $macs } | ConvertTo-Json -Compress',
      ].join('; '),
      `-ArgumentList '${ip}' `,
    ),
    { signal, timeoutMs: 20000, stdin: credential.password },
  );
  return parseRemoteInfo(remote, ipv4);
}
