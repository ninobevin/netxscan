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

/** Runs on the NetXScan PC. Fails when the device has a web page over HTTP but none over HTTPS. */
export function webPageScript(
  controlCode: string,
  httpPorts: number[],
  httpsPorts: number[],
): string {
  const list = (ports: number[]) => ports.map((port) => `'${port}'`).join(', ');
  return nmapScript(
    controlCode,
    [...httpPorts, ...httpsPorts],
    `$http = @($open | Where-Object { $_ -in ${list(httpPorts)} })
$https = @($open | Where-Object { $_ -in ${list(httpsPorts)} })
if ($http.Count -gt 0 -and $https.Count -eq 0) {
  $result = 'fail'
  $summary = 'The device has a web page over HTTP but not over HTTPS.'
} else {
  $result = 'pass'
  $summary = $(if ($https.Count -gt 0) { 'The web page is available over HTTPS.' } else { 'The device has no web page on the usual ports.' })
}`,
  );
}

/**
 * Runs on the NetXScan PC. Asks the service on one port a question, with a script that comes with
 * nmap. The test can use $open, and $answer, which is empty when that script found nothing.
 */
export function askServiceScript(
  controlCode: string,
  { port, question, udp = false }: { port: number; question: string; udp?: boolean },
  test: string,
): string {
  return nmapScript(
    controlCode,
    [port],
    `$answer = @($scan.SelectNodes('//script') | ForEach-Object { $_.output }) -join ' '
${test}`,
    `${udp ? '-sU ' : ''}--script ${question} `,
  );
}

/** Runs on the NetXScan PC. The test can use $open, the port numbers that are open. */
export function nmapScript(
  controlCode: string,
  ports: number[],
  test: string,
  options = '',
): string {
  return reportResult(
    controlCode,
    `[xml]$scan = nmap -n ${options}-p ${ports.join(',')} -oX - {{ComputerName}}
if (-not $scan.nmaprun.host) {
  throw 'The device did not answer nmap.'
}
$open = @($scan.nmaprun.host.ports.port | Where-Object { $_.state.state -eq 'open' } | ForEach-Object { $_.portid })
$evidence += 'openPorts=' + ($open -join ',')
${test}`,
    `'target={{ComputerName}}'`,
  );
}
