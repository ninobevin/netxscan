import manufacturers from 'oui-data';

/**
 * The usual device type for each manufacturer. A MAC address only shows who made the network
 * card, so these are guesses. For example, HP also makes printers, and Hikvision also makes NVRs.
 * The first match wins.
 */
const RULES: Array<{ manufacturer: RegExp; deviceType: string }> = [
  {
    manufacturer: /^(zkteco|shenzhen zk tech|suprema inc|anviz|fingertec|nitgen|idemia|virditech)/i,
    deviceType: 'Biometric device',
  },
  {
    manufacturer:
      /hikvision|dahua|uniview|ezviz|hanwha vision|^(samsung techwin|axis comm|cp plus|vivotek|mobotix|geovision|tiandy|swann|lorex|bosch security)/i,
    deviceType: 'CCTV Camera',
  },
  {
    manufacturer: /^(fortinet|sonicwall|palo alto net|sophos|watchguard tech|check point|barracuda)/i,
    deviceType: 'Firewall',
  },
  {
    manufacturer:
      /^(canon|seiko epson|brother ind|xerox|kyocera (corp|document)|ricoh|lexmark|konica|zebra tech|oki electric|fujifilm business|star micronics|bixolon|sato corp)/i,
    deviceType: 'Printer',
  },
  {
    manufacturer:
      /^(apple|samsung elec|huawei device|xiaomi|beijing xiaomi|guangdong oppo|vivo mobile|motorola mobility|motorola \(wuhan\)|lenovo mobile|google|oneplus|honor device|realme|tecno mobile|hmd global|nokia corp|lg electronics \(mobile|sony corp)/i,
    deviceType: 'Mobile device',
  },
  {
    manufacturer:
      /^(cisco|hewlett packard enterprise|huawei tech|juniper|netgear|d-link|tp-link|ubiquiti|routerboard|zyxel|extreme net|ruckus|new h3c|hangzhou h3c|allied tele)/i,
    deviceType: 'Managed Switch',
  },
  {
    manufacturer: /^(azurewave|liteon tech|hon hai|quanta comp|compal (info|elec)|wistron|clevo)/i,
    deviceType: 'Workstation (Laptop)',
  },
  {
    manufacturer:
      /^(dell|hp inc|hewlett packard$|lenovo|intel corp|asustek|acer|microsoft|micro-star|giga-?byte tech|elitegroup|asrock|pegatron|fujitsu (limited|tech)|realtek|biostar|shuttle)/i,
    deviceType: 'Workstation (PC)',
  },
];

/** Prefix lengths in hex digits, longest first, because small makers share a six-digit prefix. */
const PREFIX_LENGTHS = [9, 7, 6];

/** Phones use a random address on each Wi-Fi network. This bit marks an address as not factory-set. */
const LOCAL_ADDRESS_BIT = 0b10;

/** Virtual machines also use addresses that are not factory-set. */
const VIRTUAL_MACHINE_PREFIX = '525400';

function manufacturerOf(digits: string): string | null {
  for (const length of PREFIX_LENGTHS) {
    const entry = manufacturers[digits.slice(0, length)];
    if (entry) {
      return entry.split('\n')[0];
    }
  }
  return null;
}

/** The most likely device type name for a MAC address, or null when there is no good guess. */
export function deviceTypeFromMac(macAddress: string): string | null {
  const digits = macAddress.replace(/[^0-9a-f]/gi, '').toUpperCase();
  if (digits.length !== 12) {
    return null;
  }
  const manufacturer = manufacturerOf(digits);
  if (manufacturer) {
    return RULES.find((rule) => rule.manufacturer.test(manufacturer))?.deviceType ?? null;
  }
  const isRandom = (parseInt(digits.slice(0, 2), 16) & LOCAL_ADDRESS_BIT) !== 0;
  return isRandom && !digits.startsWith(VIRTUAL_MACHINE_PREFIX) ? 'Mobile device' : null;
}
