import { askServiceScript, openPortsScript, webPageScript } from './script-wrapper';
import { NETWORK_DEVICES, WINDOWS_PCS, type BasicCheck } from './types';

type NmapCheck = Omit<BasicCheck, 'runner'>;

/**
 * Each device type gets the checks for services that such a device usually has. Phones and tablets
 * get none, because they offer nothing on the network.
 */
const CHECKS: NmapCheck[] = [
  {
    controlCode: 'CO 12.1',
    name: 'FTP and Telnet are off',
    description:
      'Pass: ports 21 (FTP) and 23 (Telnet) are not open.\nBy hand: run nmap -p 21,23 with the device IP address.',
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
    severity: 'medium',
    deviceTypes: NETWORK_DEVICES.filter((type) => type !== 'NAS'),
    body: webPageScript('CO 12.1', [80, 8080], [443, 8443]),
  },
  {
    controlCode: 'CO 12.1',
    name: 'NAS web page offers HTTPS',
    description:
      'Pass: the NAS has no web page, or offers it over HTTPS. Synology uses ports 5000 and 5001.\nBy hand: open https:// followed by the device IP address in a browser, also with :5001 at the end.',
    severity: 'medium',
    deviceTypes: ['NAS'],
    addedIn: 2,
    body: webPageScript('CO 12.1', [80, 5000, 8080], [443, 5001, 8443]),
  },
  {
    controlCode: 'CO 12.1',
    name: 'SMB 1 is not offered on the network',
    description:
      'Pass: file sharing is off, or does not accept the old SMB 1 version.\nBy hand: run nmap -p 445 --script smb-protocols with the device IP address.',
    severity: 'high',
    deviceTypes: [...WINDOWS_PCS, 'NAS'],
    addedIn: 2,
    body: askServiceScript(
      'CO 12.1',
      { port: 445, question: 'smb-protocols' },
      `if ($open.Count -eq 0) {
  $result = 'pass'
  $summary = 'File sharing is not open.'
} elseif (-not $answer) {
  $summary = 'File sharing is open, but did not say which versions it accepts.'
} elseif ($answer -match 'SMBv1') {
  $result = 'fail'
  $summary = 'File sharing accepts SMB 1.'
} else {
  $result = 'pass'
  $summary = 'File sharing does not accept SMB 1.'
}`,
    ),
  },
  {
    controlCode: 'CO 12.1',
    name: 'SSH does not accept version 1',
    description:
      'Pass: SSH is off, or does not accept the old version 1.\nBy hand: run nmap -p 22 --script sshv1 with the device IP address.',
    severity: 'high',
    deviceTypes: ['Managed Switch', 'Firewall', 'NAS'],
    addedIn: 2,
    body: askServiceScript(
      'CO 12.1',
      { port: 22, question: 'sshv1' },
      `if ($answer) {
  $result = 'fail'
  $summary = 'SSH accepts the old version 1.'
} else {
  $result = 'pass'
  $summary = $(if ($open.Count -gt 0) { 'SSH does not accept version 1.' } else { 'SSH is not open.' })
}`,
    ),
  },
  {
    controlCode: 'AC 2.3',
    name: 'SNMP does not use the default password',
    description:
      'Pass: the device does not answer SNMP version 1 with the community name "public".\nBy hand: run nmap -sU -p 161 --script snmp-sysdescr with the device IP address.',
    severity: 'high',
    deviceTypes: ['Printer', 'Managed Switch', 'Firewall', 'NAS', 'Other device'],
    addedIn: 2,
    body: askServiceScript(
      'AC 2.3',
      { port: 161, question: 'snmp-sysdescr', udp: true },
      `if ($answer) {
  $result = 'fail'
  $summary = 'SNMP answers with the default community name "public".'
} else {
  $result = 'pass'
  $summary = 'SNMP does not answer with the default community name "public".'
}`,
    ),
  },
  {
    controlCode: 'AC 5.1',
    name: 'No insecure remote access ports',
    description:
      'Pass: VNC and the old remote shell services (rexec, rlogin, rsh) are not open.\nBy hand: run nmap -p 512,513,514,5900 with the device IP address.',
    severity: 'high',
    deviceTypes: [...WINDOWS_PCS, 'Printer', 'Managed Switch', 'NVR', 'NAS', 'Other device'],
    body: openPortsScript(
      'AC 5.1',
      { 512: 'rexec', 513: 'rlogin', 514: 'rsh', 5900: 'VNC' },
      'No insecure remote access port is open.',
    ),
  },
  {
    controlCode: 'AC 5.1',
    name: 'Remote Desktop asks for sign-in first',
    description:
      'Pass: Remote Desktop is off, or requires Network Level Authentication (NLA).\nBy hand: run nmap -p 3389 --script rdp-enum-encryption with the device IP address.',
    severity: 'high',
    deviceTypes: WINDOWS_PCS,
    addedIn: 2,
    body: askServiceScript(
      'AC 5.1',
      { port: 3389, question: 'rdp-enum-encryption' },
      `if ($open.Count -eq 0) {
  $result = 'pass'
  $summary = 'Remote Desktop is not open.'
} elseif ($answer -match '(Native RDP|SSL): SUCCESS') {
  $result = 'fail'
  $summary = 'Remote Desktop accepts connections without Network Level Authentication.'
} elseif ($answer -match 'CredSSP \\(NLA\\): SUCCESS') {
  $result = 'pass'
  $summary = 'Remote Desktop requires Network Level Authentication.'
} else {
  $summary = 'Remote Desktop is open, but did not say how it signs in.'
}`,
    ),
  },
  {
    controlCode: 'AC 5.1',
    name: 'Camera maintenance ports are closed',
    description:
      'Pass: the hidden Telnet and debug ports that some cameras and recorders have (2323, 9527, 9530) are not open.\nBy hand: run nmap -p 2323,9527,9530 with the device IP address.',
    severity: 'high',
    deviceTypes: ['CCTV Camera', 'NVR'],
    addedIn: 2,
    body: openPortsScript(
      'AC 5.1',
      { 2323: 'Telnet', 9527: 'debug console', 9530: 'debug access' },
      'No maintenance port is open.',
    ),
  },
  {
    controlCode: 'AC 5.1',
    name: 'Cisco Smart Install is off',
    description:
      'Pass: port 4786 is not open. Smart Install lets anyone on the network change the switch without a password.\nBy hand: run nmap -p 4786 with the device IP address.',
    severity: 'high',
    deviceTypes: ['Managed Switch'],
    addedIn: 2,
    body: openPortsScript('AC 5.1', { 4786: 'Smart Install' }, 'Smart Install is not open.'),
  },
];

export const NMAP_CHECKS: BasicCheck[] = CHECKS.map((check) => ({ ...check, runner: 'nmap' }));
