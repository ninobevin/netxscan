import { askUdp } from './ask-udp';

const NETBIOS_PORT = 137;
/** The name `*`, in the encoding of NetBIOS, asks a computer for all its names. */
const ANY_NAME = `CK${'A'.repeat(30)}`;
const NAME_COUNT_OFFSET = 56;
const NAME_LENGTH = 15;
/** Each entry is a name, one byte for what it is, and two bytes of flags. */
const ENTRY_LENGTH = 18;
const COMPUTER = 0x00;
const GROUP_FLAG = 0x80;

const QUESTION = Buffer.concat([
  Buffer.from([0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, ANY_NAME.length]),
  Buffer.from(ANY_NAME),
  Buffer.from([0, 0, 0x21, 0, 1]),
]);

/** The computer name in the list. The others are its workgroup and services. */
export function parseNetbiosAnswer(message: Buffer): string | null {
  const count = message.readUInt8(NAME_COUNT_OFFSET);
  for (let i = 0; i < count; i += 1) {
    const start = NAME_COUNT_OFFSET + 1 + i * ENTRY_LENGTH;
    const kind = message.readUInt8(start + NAME_LENGTH);
    const flags = message.readUInt8(start + NAME_LENGTH + 1);
    if (kind === COMPUTER && (flags & GROUP_FLAG) === 0) {
      return message.toString('latin1', start, start + NAME_LENGTH);
    }
  }
  return null;
}

/** Asks a Windows computer or file server for its name. */
export function askNetbios(ipv4: string, signal: AbortSignal): Promise<string | null> {
  return askUdp(
    { ipv4, port: NETBIOS_PORT, message: QUESTION, parse: parseNetbiosAnswer },
    signal,
  );
}
