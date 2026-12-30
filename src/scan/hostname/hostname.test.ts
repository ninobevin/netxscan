import { describe, expect, it } from 'vitest';
import { parseHardwareId } from '../winrm';
import { encodeNameQuestion, parseNameAnswer } from './dns-name';
import { cleanHostname } from './find-hostname';
import { parseNetbiosAnswer } from './netbios-name';
import { parseRouters } from './routers';
import { parseSnmpAnswer, SNMP_QUESTION } from './snmp-name';

/** An answer that points back to the name in the question, as DNS servers do. */
function dnsAnswer(...name: Buffer[]): Buffer {
  const question = encodeNameQuestion('192.168.5.10');
  question.writeUInt16BE(1, 6);
  const data = Buffer.concat(name);
  const record = Buffer.from([0xc0, 12, 0, 12, 0, 1, 0, 0, 0, 60, 0, data.length]);
  return Buffer.concat([question, record, data]);
}

function label(text: string): Buffer {
  return Buffer.concat([Buffer.from([text.length]), Buffer.from(text)]);
}

function netbiosEntry(name: string, kind: number, flags: number): Buffer {
  return Buffer.concat([Buffer.from(name.padEnd(15)), Buffer.from([kind, flags, 0])]);
}

describe('DNS and mDNS', () => {
  it('reads the name in an answer', () => {
    const answer = dnsAnswer(label('Reception-iPad'), label('local'), Buffer.from([0]));
    expect(cleanHostname(parseNameAnswer(answer))).toBe('Reception-iPad');
  });

  it('returns nothing when the server does not know the address', () => {
    expect(parseNameAnswer(encodeNameQuestion('192.168.5.10'))).toBeNull();
  });

  it('gives up on a name that points to itself', () => {
    const start = encodeNameQuestion('192.168.5.10').length + 12;
    expect(() => parseNameAnswer(dnsAnswer(Buffer.from([0xc0, start])))).toThrow();
  });
});

it('reads the computer name from NetBIOS, not its workgroup or services', () => {
  const answer = Buffer.concat([
    Buffer.alloc(56),
    Buffer.from([3]),
    netbiosEntry('WORKGROUP', 0x00, 0x84),
    netbiosEntry('PC-1', 0x20, 0x04),
    netbiosEntry('PC-1', 0x00, 0x04),
  ]);
  expect(cleanHostname(parseNetbiosAnswer(answer))).toBe('PC-1');
});

it('reads the name from SNMP', () => {
  const answer = Buffer.concat([SNMP_QUESTION.subarray(0, -2), Buffer.from([0x04]), label('SW-1')]);
  expect(parseSnmpAnswer(answer)).toBe('SW-1');
  expect(parseSnmpAnswer(SNMP_QUESTION)).toBeNull();
});

it('reads the routers from the Windows route table in any language', () => {
  const output = [
    'IPv4-Routentabelle',
    '          0.0.0.0          0.0.0.0      192.168.5.1    192.168.5.100     35',
    '          0.0.0.0          0.0.0.0      192.168.5.1    192.168.5.109     50',
  ].join('\r\n');
  expect(parseRouters(output)).toEqual(['192.168.5.1']);
});

describe('a name that a device gives itself', () => {
  it.each([
    ['PC-1.clinic.local.', 'PC-1.clinic.local'],
    ['Reception-iPad.local', 'Reception-iPad'],
    ['EtisalatHub.lan', 'EtisalatHub.lan'],
    ['HP LaserJet 400', 'HP LaserJet 400'],
  ])('%s is saved as %s', (raw, name) => expect(cleanHostname(raw)).toBe(name));

  it.each([null, '', '192.168.5.10', 'localhost', '*.clinic.ae', "PC'; Remove-Item", 'PC’; x', '-PC'])(
    '%s is refused',
    (raw) => expect(cleanHostname(raw)).toBeNull(),
  );
});

it('ignores a hardware ID that makers put in every PC', () => {
  expect(parseHardwareId('4c4c4544-0051-3410-8052-b4c04f564433')).toBe(
    '4C4C4544-0051-3410-8052-B4C04F564433',
  );
  expect(parseHardwareId('FFFFFFFF-FFFF-FFFF-FFFF-FFFFFFFFFFFF')).toBeNull();
  expect(parseHardwareId('03000200-0400-0500-0006-000700080009')).toBeNull();
  expect(parseHardwareId('')).toBeNull();
});
