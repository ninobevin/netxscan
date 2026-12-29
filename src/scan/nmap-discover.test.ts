import { expect, it, vi } from 'vitest';
import { discoverHostsWithNmap } from './nmap-discover';
import { runProcess } from './run-process';

vi.mock('./run-process', () => ({ runProcess: vi.fn() }));

const HOST = 'Host: 10.0.0.2 (pc-1)\tStatus: Up\n';

function nmapPrints(output: string): void {
  vi.mocked(runProcess).mockImplementation(async (_command, _args, { onOutput }) => {
    onOutput?.(output);
    return output;
  });
}

function scan(onHost = vi.fn()) {
  return discoverHostsWithNmap('10.0.0.0/28', new AbortController().signal, onHost);
}

it('reports each host that nmap finds', async () => {
  nmapPrints(`${HOST}# Nmap done at Tue Dec 29 10:00:00 2026 -- 16 IP addresses (1 host up)\n`);
  const onHost = vi.fn();
  await scan(onHost);
  expect(onHost.mock.calls).toEqual([[{ ipv4: '10.0.0.2', hostname: 'pc-1' }]]);
});

it('fails when nmap stops early, so unchecked devices are not reported as missing', async () => {
  nmapPrints(HOST);
  await expect(scan()).rejects.toThrow('nmap stopped before it finished');
});
