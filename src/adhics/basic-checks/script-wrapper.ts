/**
 * Every script returns the same JSON: controlId, result (pass, fail or error), summary and evidence.
 * The test sets $result, $summary and $evidence. Anything it throws becomes an Error.
 */
function reportResult(controlCode: string, test: string, target: string): string {
  return `$ErrorActionPreference = 'Stop'
$result = 'error'
$summary = ''
$evidence = @()
try {
${indent(test.trim())}
} catch {
  $result = 'error'
  $summary = 'The check could not finish: ' + $_.Exception.Message
}
[ordered]@{
  controlId = '${controlCode}'
  result    = $result
  summary   = $summary
  evidence  = @(${target}) + $evidence
} | ConvertTo-Json -Compress`;
}

function indent(text: string): string {
  return text.replace(/^(?=.)/gm, '  ');
}

/** Runs the test on the Windows device. */
export function winrmScript(controlCode: string, test: string): string {
  const body = reportResult(controlCode, test, `'hostname=' + $env:COMPUTERNAME`);
  return `Invoke-Command -ComputerName {{ComputerName}} -ScriptBlock {\n${indent(body)}\n}`;
}

/** Runs on the NetXScan PC. Fails when any of the listed ports is open on the device. */
export function openPortsScript(
  controlCode: string,
  ports: Record<number, string>,
  passSummary: string,
): string {
  const names = Object.entries(ports).map(([port, name]) => `  '${port}' = '${name}'`);
  return nmapScript(
    controlCode,
    Object.keys(ports).map(Number),
    `$services = @{\n${names.join('\n')}\n}
if ($open.Count -eq 0) {
  $result = 'pass'
  $summary = '${passSummary}'
} else {
  $result = 'fail'
  $summary = 'Open: ' + (($open | ForEach-Object { $services[$_] + ' (port ' + $_ + ')' }) -join ', ') + '.'
}`,
  );
}

/** Runs on the NetXScan PC. The test can use $open, the port numbers that are open. */
export function nmapScript(controlCode: string, ports: number[], test: string): string {
  return reportResult(
    controlCode,
    `[xml]$scan = nmap -n -p ${ports.join(',')} -oX - {{ComputerName}}
if (-not $scan.nmaprun.host) {
  throw 'The device did not answer nmap.'
}
$open = @($scan.nmaprun.host.ports.port | Where-Object { $_.state.state -eq 'open' } | ForEach-Object { $_.portid })
$evidence += 'openPorts=' + ($open -join ',')
${test}`,
    `'target={{ComputerName}}'`,
  );
}
