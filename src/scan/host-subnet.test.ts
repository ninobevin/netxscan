import type { NetworkInterfaceInfo } from 'node:os';
import { describe, expect, it } from 'vitest';
import { expandScanTarget } from './expand-targets';
import { pickSubnet } from './host-subnet';

function adapter(cidr: string, internal = false): NetworkInterfaceInfo {
  return {
    address: cidr.split('/')[0],
    netmask: '',
    family: 'IPv4',
    mac: '00:00:00:00:00:00',
    internal,
    cidr,
  };
}

const loopback = adapter('127.0.0.1/8', true);
const wifi = adapter('192.168.10.57/24');
const hyperV = adapter('172.20.16.1/20');
const vpn = adapter('10.8.0.2/32');

describe('pickSubnet', () => {
  it('uses the adapter that carries the traffic', () => {
    expect(pickSubnet([loopback, hyperV, wifi], '192.168.10.57')).toBe('192.168.10.0/24');
  });

  it('keeps the real size of a small subnet', () => {
    expect(pickSubnet([adapter('10.1.2.200/26')], '10.1.2.200')).toBe('10.1.2.192/26');
  });

  it('narrows a large subnet to a range that can be scanned', () => {
    const subnet = pickSubnet([adapter('10.1.6.9/16')], '10.1.6.9');
    expect(subnet).toBe('10.1.4.0/22');
    expect(expandScanTarget(String(subnet))).toMatchObject({ kind: 'ipv4' });
  });

  it('skips a point-to-point VPN and uses the local network', () => {
    expect(pickSubnet([vpn, wifi], '10.8.0.2')).toBe('192.168.10.0/24');
  });

  it('works without a route when there is one adapter', () => {
    expect(pickSubnet([loopback, wifi], null)).toBe('192.168.10.0/24');
  });

  it('does not guess between adapters or without a network', () => {
    expect(pickSubnet([hyperV, wifi], null)).toBeNull();
    expect(pickSubnet([loopback], null)).toBeNull();
  });
});
