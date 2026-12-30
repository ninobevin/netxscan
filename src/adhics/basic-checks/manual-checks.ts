import { NETWORK_DEVICES, WINDOWS_PCS, type BasicCheck } from './types';

type ManualCheck = Omit<BasicCheck, 'runner' | 'body'>;

/** Settings that depend on the product or on the facility's own rules, so a person checks them. */
const CHECKS: ManualCheck[] = [
  {
    controlCode: 'AM 2.1',
    name: 'Inventory details are correct',
    description:
      'Compare the device with its Inventory entry. Pass: the name, device type and location are filled in and correct.',
    severity: 'low',
    deviceTypes: [...WINDOWS_PCS, ...NETWORK_DEVICES, 'Mobile device'],
  },
  {
    controlCode: 'AC 2.3',
    name: 'Default password has been changed',
    description:
      'Try the default sign-in from the device manual. Pass: it no longer works.',
    severity: 'critical',
    deviceTypes: NETWORK_DEVICES,
  },
  {
    controlCode: 'AC 3.1',
    name: 'Phone or tablet is locked and encrypted',
    description:
      'Look at the security settings. Pass: a passcode is required and storage encryption is on.',
    severity: 'high',
    deviceTypes: ['Mobile device'],
  },
  {
    controlCode: 'AC 5.4',
    name: 'Firewall rules are specific',
    description:
      'Read the active rules. Pass: each allow rule names its source, destination and port, and none allows any to any.',
    severity: 'high',
    deviceTypes: ['Firewall'],
  },
  {
    controlCode: 'AC 5.5',
    name: 'Internal Wi-Fi name is hidden',
    description:
      'Search for Wi-Fi networks with a phone. Pass: the internal network name is not listed. The guest network may be.',
    severity: 'low',
    deviceTypes: ['Firewall'],
  },
  {
    controlCode: 'AC 6.1',
    name: 'Sign-in is required and ends when idle',
    description:
      'Open the device screen or admin page. Pass: it asks for a sign-in, and signs out after a set idle time.',
    severity: 'medium',
    deviceTypes: NETWORK_DEVICES,
  },
  {
    controlCode: 'AC 6.2',
    name: 'Each person has their own account',
    description:
      'List the accounts used on the device. Pass: each one belongs to one named person, and none is shared.',
    severity: 'high',
    deviceTypes: [...WINDOWS_PCS, 'NVR', 'Managed Switch', 'Firewall', 'NAS'],
  },
  {
    controlCode: 'CO 2.1',
    name: 'Settings match the approved baseline',
    description:
      'Compare the settings with the facility’s approved baseline for this device type. Pass: they match. Fail: they differ or there is no baseline.',
    severity: 'medium',
    deviceTypes: NETWORK_DEVICES,
  },
  {
    controlCode: 'CO 5.1',
    name: 'Backup is recent and stored elsewhere',
    description:
      'Look at the last backup of the data or configuration. Pass: it finished on schedule and is stored away from this device. Mark a computer that stores no essential data as Pass.',
    severity: 'high',
    deviceTypes: [...WINDOWS_PCS, 'NVR', 'Managed Switch', 'Firewall', 'NAS'],
  },
  {
    controlCode: 'CO 6.3',
    name: 'Clock shows the correct time',
    description:
      'Compare the device time with the agreed time source, and look at its NTP setting. Pass: the time is right and NTP is on.',
    severity: 'medium',
    deviceTypes: NETWORK_DEVICES,
  },
  {
    controlCode: 'CO 6.4',
    name: 'Data leak protection is active',
    description:
      'Open the facility’s data leak protection product. Pass: it is running on this computer and has a current policy.',
    severity: 'high',
    deviceTypes: WINDOWS_PCS,
  },
  {
    controlCode: 'CO 8.1',
    name: 'Firmware is up to date',
    description:
      'Compare the firmware version with the manufacturer’s website. Pass: the latest security release is installed and the model is still supported.',
    severity: 'high',
    deviceTypes: NETWORK_DEVICES,
  },
  {
    controlCode: 'CO 12.2',
    name: 'Networks are separated',
    description:
      'Look at the network zones or VLANs. Pass: medical devices, cameras and guests are each separate from the office network, and only needed traffic passes between them.',
    severity: 'high',
    deviceTypes: ['Managed Switch', 'Firewall'],
  },
  {
    controlCode: 'CO 12.3',
    name: 'Guest Wi-Fi is separate',
    description:
      'Join the guest Wi-Fi and try to open an internal device. Pass: it cannot be reached. Mark as Pass if there is no guest Wi-Fi.',
    severity: 'high',
    deviceTypes: ['Firewall'],
  },
  {
    controlCode: 'SA 4.1',
    name: 'Only approved software is installed',
    description:
      'Compare Settings > Apps > Installed apps with the facility’s approved software list. Pass: everything is on the list and licensed.',
    severity: 'medium',
    deviceTypes: WINDOWS_PCS,
  },
];

export const MANUAL_CHECKS: BasicCheck[] = CHECKS.map((check) => ({
  ...check,
  runner: 'manual',
  body: '',
}));
