import manufacturers from 'oui-data';

/** Prefix lengths in hex digits, longest first, because small makers share a six-digit prefix. */
const PREFIX_LENGTHS = [9, 7, 6];

/** Marks an address as not factory-set, such as the one a phone makes up for each Wi-Fi network. */
const LOCAL_ADDRESS_BIT = 0b10;

/** Virtual machines also use addresses that are not factory-set, but they keep them. */
const VIRTUAL_MACHINE_PREFIX = '525400';

export function macDigits(macAddress: string): string {
  return macAddress.replace(/[^0-9a-f]/gi, '').toUpperCase();
}

export function manufacturerOf(macAddress: string): string | null {
  const digits = macDigits(macAddress);
  for (const length of PREFIX_LENGTHS) {
    const entry = manufacturers[digits.slice(0, length)];
    if (entry) {
      return entry.split('\n')[0];
    }
  }
  return null;
}

/** Whether a device made up this address. It can change, so it never identifies a device alone. */
export function isPrivateMac(macAddress: string): boolean {
  const digits = macDigits(macAddress);
  return (
    (parseInt(digits.slice(0, 2), 16) & LOCAL_ADDRESS_BIT) !== 0 &&
    !digits.startsWith(VIRTUAL_MACHINE_PREFIX)
  );
}

/** What to show next to a MAC address: "Private MAC", or who made the network card. */
export function describeMac(macAddress: string): string | null {
  return isPrivateMac(macAddress) ? 'Private MAC' : manufacturerOf(macAddress);
}
