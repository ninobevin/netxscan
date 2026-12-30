import { askUdp } from './ask-udp';

const SNMP_PORT = 161;
const TEXT = 0x04;
/** sysName, 1.3.6.1.2.1.1.5.0: the name an administrator gave the device. */
const SYS_NAME = Buffer.from([0x06, 0x08, 0x2b, 0x06, 0x01, 0x02, 0x01, 0x01, 0x05, 0x00]);

/** An SNMP v1 request that reads sysName with the usual read-only password, `public`. */
export const SNMP_QUESTION = Buffer.concat([
  Buffer.from([0x30, 0x26, 0x02, 0x01, 0x00, 0x04, 0x06]),
  Buffer.from('public'),
  Buffer.from([0xa0, 0x19, 0x02, 0x01, 0x01, 0x02, 0x01, 0x00, 0x02, 0x01, 0x00]),
  Buffer.from([0x30, 0x0e, 0x30, 0x0c]),
  SYS_NAME,
  Buffer.from([0x05, 0x00]),
]);

export function parseSnmpAnswer(message: Buffer): string | null {
  const found = message.indexOf(SYS_NAME);
  const value = found + SYS_NAME.length;
  if (found < 0 || message.readUInt8(value) !== TEXT) {
    return null;
  }
  const length = message.readUInt8(value + 1);
  return message.toString('utf8', value + 2, value + 2 + length);
}

/** Asks a printer, switch or access point for its name. */
export function askSnmp(ipv4: string, signal: AbortSignal): Promise<string | null> {
  return askUdp({ ipv4, port: SNMP_PORT, message: SNMP_QUESTION, parse: parseSnmpAnswer }, signal);
}
