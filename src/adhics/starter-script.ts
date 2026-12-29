/** A working check that is added with the ADHICS catalog, as an example to copy. */
export const STARTER_SCRIPT = {
  controlCode: 'CO 12.1',
  name: 'TLS 1.0 disabled (Schannel)',
  body: `Invoke-Command -ComputerName {{ComputerName}} -ScriptBlock {
  $path = 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\SecurityProviders\\SCHANNEL\\Protocols\\TLS 1.0\\Server'
  $enabled = $null
  $disabledByDefault = $null
  if (Test-Path $path) {
    $enabled = (Get-ItemProperty -Path $path -Name Enabled -ErrorAction SilentlyContinue).Enabled
    $disabledByDefault = (Get-ItemProperty -Path $path -Name DisabledByDefault -ErrorAction SilentlyContinue).DisabledByDefault
  }
  $tls10Off = ($enabled -eq 0) -or ($disabledByDefault -eq 1 -and ($enabled -eq 0 -or $null -eq $enabled))
  $out = [ordered]@{
    controlId = 'CO 12.1'
    result    = $(if ($tls10Off) { 'pass' } else { 'fail' })
    summary   = $(if ($tls10Off) { 'TLS 1.0 server protocol is disabled.' } else { 'TLS 1.0 server protocol is enabled or not explicitly disabled.' })
    evidence  = @(
      'hostname=' + $env:COMPUTERNAME
      'TLS1.0.Server.Enabled=' + $(if ($null -eq $enabled) { 'missing' } else { $enabled })
      'TLS1.0.Server.DisabledByDefault=' + $(if ($null -eq $disabledByDefault) { 'missing' } else { $disabledByDefault })
    )
  }
  $out | ConvertTo-Json -Compress
}`,
};
