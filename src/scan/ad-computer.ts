import { asString } from '../ipc/payload';
import { shortName } from './compare-scans';
import { runPowerShell } from './run-process';
import { isIpv4Literal } from './winrm';

export type AdComputers = {
  /** Whether a computer with this name is in the domain. */
  hasName: (name: string) => boolean;
  /** Names of the computers that use the IP addresses asked for. */
  nameByAddress: Map<string, string>;
};

/** Null when the output is not a list, such as when the lookup failed. */
export function parseAdComputers(raw: string): AdComputers | null {
  try {
    const output = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)) as {
      names?: unknown;
      hits?: unknown;
    };
    const names = new Set((output.names as unknown[]).map((name) => shortName(asString(name))));
    if (names.size === 0) {
      return null;
    }
    const nameByAddress = new Map<string, string>();
    for (const hit of output.hits as { ipv4?: unknown; name?: unknown }[]) {
      const ipv4 = asString(hit.ipv4);
      if (!nameByAddress.has(ipv4)) {
        nameByAddress.set(ipv4, asString(hit.name));
      }
    }
    return { hasName: (name) => names.has(shortName(name)), nameByAddress };
  } catch {
    return null;
  }
}

/**
 * Reads the computers in Active Directory, and the names of those that use the given addresses.
 * Null when it can't, such as without the Active Directory tools. That says nothing about whether
 * a device is in the domain.
 */
export async function lookupAdComputers(
  ipv4s: string[],
  signal: AbortSignal,
): Promise<AdComputers | null> {
  const list = [...new Set(ipv4s)].filter(isIpv4Literal).map((ip) => `'${ip}'`);
  const command = [
    'try {',
    '  Import-Module ActiveDirectory -ErrorAction Stop',
    '  $computers = @(Get-ADComputer -Filter * -Properties DNSHostName -ErrorAction Stop)',
    '} catch { return }',
    `$want = @(${list.join(',')})`,
    '$hits = @()',
    'if ($want.Count -gt 0) {',
    '  foreach ($computer in $computers) {',
    '    if (-not $computer.DNSHostName) { continue }',
    '    try {',
    '      $ips = [System.Net.Dns]::GetHostAddresses($computer.DNSHostName)',
    '      foreach ($w in $want) {',
    '        if ($ips.IPAddressToString -contains $w) { $hits += @{ name = $computer.Name; ipv4 = $w } }',
    '      }',
    '    } catch {}',
    '  }',
    '}',
    '$names = @($computers | ForEach-Object { $_.Name; $_.DNSHostName } | Where-Object { $_ })',
    '@{ names = $names; hits = $hits } | ConvertTo-Json -Compress -Depth 3',
  ].join('\n');
  return parseAdComputers(await runPowerShell(command, { signal, timeoutMs: 120000 }));
}
