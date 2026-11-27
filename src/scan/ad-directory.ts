import { runPowerShell } from './winrm';
import { parseAdComputers, type AdComputer } from './windows-details';

export const AD_ACTIVE_DAYS = 30;

/**
 * Enabled AD computer accounts that logged on within the last 30 days.
 * Reads computer objects only (never user objects). Needs RSAT ActiveDirectory on this PC.
 */
export async function listActiveAdComputers(signal?: AbortSignal): Promise<AdComputer[] | { error: string }> {
  const command = [
    '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
    "try { Import-Module ActiveDirectory -ErrorAction Stop } catch { 'NETXSCAN_NO_RSAT'; return }",
    `$since = (Get-Date).AddDays(-${AD_ACTIVE_DAYS})`,
    'try {',
    "  $list = @(Get-ADComputer -Filter 'Enabled -eq $true' -Properties DNSHostName, IPv4Address, OperatingSystem, OperatingSystemVersion, LastLogonDate -ErrorAction Stop |",
    '    Where-Object { $_.LastLogonDate -and $_.LastLogonDate -ge $since } |',
    '    ForEach-Object { [pscustomobject]@{',
    '      guid = $_.ObjectGUID.ToString(); name = $_.Name; dns = $_.DNSHostName; ip = $_.IPv4Address;',
    '      os = $_.OperatingSystem; osVersion = $_.OperatingSystemVersion;',
    "      lastLogon = $_.LastLogonDate.ToUniversalTime().ToString('o') } })",
    '  ConvertTo-Json -InputObject $list -Compress',
    "} catch { 'NETXSCAN_AD_ERROR ' + $_.Exception.Message }",
  ].join('\n');
  const raw = await runPowerShell(command, 5 * 60 * 1000, signal);
  if (raw.includes('NETXSCAN_NO_RSAT')) {
    return {
      error:
        'The ActiveDirectory PowerShell module (RSAT) is not installed on this PC. Install "RSAT: Active Directory Domain Services" and try again.',
    };
  }
  const failure = raw.match(/NETXSCAN_AD_ERROR (.*)/);
  if (failure) {
    return { error: `Active Directory query failed: ${failure[1].trim()}` };
  }
  if (!raw && !signal?.aborted) {
    return { error: 'Active Directory query returned nothing. Is this PC joined to the domain?' };
  }
  return parseAdComputers(raw);
}
