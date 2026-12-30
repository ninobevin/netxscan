import { expect, it } from 'vitest';
import { parseAdComputers } from './ad-computer';

it('reads the computers of the domain', () => {
  const computers = parseAdComputers(
    '{"names":["PC-1","pc-1.clinic.local"],"hits":[{"name":"PC-1","ipv4":"10.0.0.1"}]}',
  );
  expect(computers?.hasName('pc-1')).toBe(true);
  expect(computers?.hasName('PC-1.clinic.local')).toBe(true);
  expect(computers?.hasName('PC-10')).toBe(false);
  expect(computers?.nameByAddress.get('10.0.0.1')).toBe('PC-1');
});

it.each(['', '[]', '{"names":[],"hits":[]}', 'Access denied'])(
  'says nothing when the lookup failed: %s',
  (output) => expect(parseAdComputers(output)).toBeNull(),
);
