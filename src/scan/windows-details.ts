// Pure parsing of the JSON produced by the AD and Invoke-Command PowerShell scripts.
// No runtime imports so these can be unit-tested directly.

export type AdComputer = {
  guid: string;
  name: string;
  dnsHostName: string | null;
  ipv4: string | null;
  operatingSystem: string | null;
  lastLogon: string | null;
};

export type NicInfo = { mac: string; ips: string[]; gateway: boolean; metric: number };

export type WindowsDetails = {
  /** The name Invoke-Command was given (PSComputerName), lower-cased. */
  target: string;
  computerName: string | null;
  os: string | null;
  manufacturer: string | null;
  model: string | null;
  serial: string | null;
  chassis: number[];
  nics: NicInfo[];
};

const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/;

function text(value: unknown): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  const trimmed = String(value).trim();
  return trimmed ? trimmed : null;
}

function asArray(value: unknown): unknown[] {
  if (Array.isArray(value)) {
    return value;
  }
  return value === null || value === undefined ? [] : [value];
}

/** Take the first JSON array/object in PowerShell output (warnings may precede it). */
function jsonPayload(raw: string): unknown {
  const start = raw.search(/[[{]/);
  if (start < 0) {
    return [];
  }
  try {
    return JSON.parse(raw.slice(start));
  } catch {
    return [];
  }
}

/** Placeholder serials that vendors ship instead of a real one. */
const BOGUS_SERIAL = /^(to be filled|default string|system serial number|none|0+|n\/a|chassis serial number)/i;

export function parseAdComputers(raw: string): AdComputer[] {
  const result: AdComputer[] = [];
  for (const item of asArray(jsonPayload(raw))) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const row = item as Record<string, unknown>;
    const guid = text(row.guid);
    const name = text(row.name);
    if (!guid || !name) {
      continue;
    }
    const ip = text(row.ip);
    result.push({
      guid: guid.toLowerCase(),
      name,
      dnsHostName: text(row.dns),
      ipv4: ip && IPV4.test(ip) ? ip : null,
      operatingSystem: [text(row.os), text(row.osVersion)].filter(Boolean).join(' ') || null,
      lastLogon: text(row.lastLogon),
    });
  }
  return result;
}

export function parseWindowsDetails(raw: string): WindowsDetails[] {
  const result: WindowsDetails[] = [];
  for (const item of asArray(jsonPayload(raw))) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const row = item as Record<string, unknown>;
    const target = text(row.target);
    if (!target) {
      continue;
    }
    const serial = text(row.serial);
    result.push({
      target: target.toLowerCase(),
      computerName: text(row.name),
      os: text(row.os),
      manufacturer: text(row.manufacturer),
      model: text(row.model),
      serial: serial && !BOGUS_SERIAL.test(serial) ? serial : null,
      chassis: asArray(row.chassis).map(Number).filter(Number.isFinite),
      nics: asArray(row.nics)
        .filter((nic): nic is Record<string, unknown> => Boolean(nic) && typeof nic === 'object')
        .map((nic) => ({
          mac: text(nic.mac) ?? '',
          ips: asArray(nic.ips).map(String).filter((ip) => IPV4.test(ip)),
          gateway: Boolean(nic.gw),
          metric: Number(nic.metric) || 9999,
        }))
        .filter((nic) => nic.mac),
    });
  }
  return result;
}

/** The adapter holding the known IP; otherwise the one with a gateway and the lowest metric. */
export function pickPrimaryMac(nics: NicInfo[], knownIpv4: string | null): string | null {
  if (knownIpv4) {
    const exact = nics.find((nic) => nic.ips.includes(knownIpv4));
    if (exact) {
      return exact.mac;
    }
  }
  const ranked = [...nics].sort(
    (a, b) => Number(b.gateway) - Number(a.gateway) || a.metric - b.metric,
  );
  return ranked[0]?.mac ?? null;
}

const LAPTOP_CHASSIS = new Set([8, 9, 10, 11, 12, 14, 18, 21, 30, 31, 32]);

/** Device type name (matching seeded categories) from chassis codes and OS caption. */
export function windowsDeviceType(chassis: number[], os: string | null): string | null {
  if (os && /server/i.test(os)) {
    return 'Server';
  }
  if (chassis.some((code) => LAPTOP_CHASSIS.has(code))) {
    return 'Workstation (Laptop)';
  }
  if (chassis.length > 0 || (os && /windows/i.test(os))) {
    return 'Workstation (PC)';
  }
  return null;
}

/** Chassis codes as a short label for display. */
export function chassisLabel(chassis: number[]): string | null {
  if (chassis.length === 0) {
    return null;
  }
  if (chassis.some((code) => LAPTOP_CHASSIS.has(code))) {
    return 'Laptop';
  }
  if (chassis.some((code) => code === 23 || code === 28 || code === 17)) {
    return 'Server';
  }
  if (chassis.some((code) => code === 13)) {
    return 'All-in-one';
  }
  return 'Desktop';
}
