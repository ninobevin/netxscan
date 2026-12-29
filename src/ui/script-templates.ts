/** Starting text for new scripts. The result stays Error until someone writes the real check. */
export function defaultWinrmBody(controlCode: string): string {
  return `Invoke-Command -ComputerName {{ComputerName}} -ScriptBlock {
  $out = [ordered]@{
    controlId = '${controlCode}'
    result    = 'error'
    summary   = 'This check is not written yet.'
    evidence  = @('hostname=' + $env:COMPUTERNAME)
  }
  $out | ConvertTo-Json -Compress
}`;
}

export function defaultNmapBody(controlCode: string): string {
  return `# Nmap runner: {{ComputerName}} is replaced with the target IP or hostname
# nmap -sn {{ComputerName}}
$out = [ordered]@{
  controlId = '${controlCode}'
  result    = 'error'
  summary   = 'This check is not written yet.'
  evidence  = @('target={{ComputerName}}')
}
$out | ConvertTo-Json -Compress`;
}
