import { nmapScript, openPortsScript } from './script-wrapper';
import { NETWORK_DEVICES, WINDOWS_PCS, type BasicCheck } from './types';

export const NMAP_CHECKS: BasicCheck[] = [
  {
    controlCode: 'CO 12.1',
    name: 'FTP and Telnet are off',
    description:
      'Pass: ports 21 (FTP) and 23 (Telnet) are not open.\nBy hand: run nmap -p 21,23 with the device IP address.',
    runner: 'nmap',
    severity: 'high',
    deviceTypes: [...WINDOWS_PCS, ...NETWORK_DEVICES],
    body: openPortsScript(
      'CO 12.1',
      { 21: 'FTP', 23: 'Telnet' },
      'FTP and Telnet are not open.',
    ),
  },
  {
    controlCode: 'CO 12.1',
    name: 'Admin web page offers HTTPS',
    description:
      'Pass: the device has no web page, or offers it over HTTPS.\nBy hand: open https:// followed by the device IP address in a browser.',
    runner: 'nmap',
    severity: 'medium',
    deviceTypes: NETWORK_DEVICES,
    body: nmapScript(
      'CO 12.1',
      [80, 443, 8080, 8443],
      `$http = @($open | Where-Object { $_ -in '80', '8080' })
$https = @($open | Where-Object { $_ -in '443', '8443' })
if ($http.Count -gt 0 -and $https.Count -eq 0) {
  $result = 'fail'
  $summary = 'The device has a web page over HTTP but not over HTTPS.'
} else {
  $result = 'pass'
  $summary = $(if ($https.Count -gt 0) { 'The web page is available over HTTPS.' } else { 'The device has no web page on the usual ports.' })
}`,
    ),
  },
  {
    controlCode: 'AC 5.1',
    name: 'No insecure remote access ports',
    description:
      'Pass: VNC and the old remote shell services (rexec, rlogin, rsh) are not open.\nBy hand: run nmap -p 512,513,514,5900 with the device IP address.',
    runner: 'nmap',
    severity: 'high',
    deviceTypes: [...WINDOWS_PCS, ...NETWORK_DEVICES],
    body: openPortsScript(
      'AC 5.1',
      { 512: 'rexec', 513: 'rlogin', 514: 'rsh', 5900: 'VNC' },
      'No insecure remote access port is open.',
    ),
  },
];
