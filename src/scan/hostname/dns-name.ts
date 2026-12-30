import { askUdp } from './ask-udp';

const DNS_PORT = 53;
const MDNS_PORT = 5353;
const HEADER_LENGTH = 12;
const TYPE_PTR = 12;
/** The two highest bits of a length byte mark a pointer to a name earlier in the message. */
const POINTER = 0xc0;
const MAX_POINTERS = 10;

/** Asks for the name of an IP address, such as `10.5.168.192.in-addr.arpa`. */
export function encodeNameQuestion(ipv4: string): Buffer {
  const labels = [...ipv4.split('.').reverse(), 'in-addr', 'arpa'];
  const name = labels.flatMap((label) => [Buffer.from([label.length]), Buffer.from(label)]);
  // Id 1, recursion wanted, and one question.
  const header = Buffer.from([0, 1, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0]);
  return Buffer.concat([header, ...name, Buffer.from([0, 0, TYPE_PTR, 0, 1])]);
}

/** Reads a name, and where the next field starts. */
function readName(message: Buffer, start: number): { name: string; end: number } {
  const labels: string[] = [];
  let offset = start;
  let end: number | null = null;
  let pointers = 0;
  for (let length = message.readUInt8(offset); length > 0; length = message.readUInt8(offset)) {
    if (length >= POINTER) {
      pointers += 1;
      if (pointers > MAX_POINTERS) {
        throw new Error('The name never ends.');
      }
      end ??= offset + 2;
      offset = message.readUInt16BE(offset) & 0x3fff;
    } else {
      labels.push(message.toString('utf8', offset + 1, offset + 1 + length));
      offset += 1 + length;
    }
  }
  return { name: labels.join('.'), end: end ?? offset + 1 };
}

/** The first name in the answer. */
export function parseNameAnswer(message: Buffer): string | null {
  const questions = message.readUInt16BE(4);
  const answers = message.readUInt16BE(6);
  let offset = HEADER_LENGTH;
  for (let i = 0; i < questions; i += 1) {
    offset = readName(message, offset).end + 4;
  }
  for (let i = 0; i < answers; i += 1) {
    const { end } = readName(message, offset);
    const dataStart = end + 10;
    if (message.readUInt16BE(end) === TYPE_PTR) {
      return readName(message, dataStart).name;
    }
    offset = dataStart + message.readUInt16BE(end + 8);
  }
  return null;
}

/** Asks a DNS server, such as the router, which often knows the names of its own devices. */
export function askDnsServer(
  server: string,
  ipv4: string,
  signal: AbortSignal,
): Promise<string | null> {
  const message = encodeNameQuestion(ipv4);
  return askUdp({ ipv4: server, port: DNS_PORT, message, parse: parseNameAnswer }, signal);
}

/** Asks the device itself with mDNS (Bonjour), as used by Apple devices and many printers. */
export function askMdns(ipv4: string, signal: AbortSignal): Promise<string | null> {
  const message = encodeNameQuestion(ipv4);
  return askUdp({ ipv4, port: MDNS_PORT, message, parse: parseNameAnswer }, signal);
}
