import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatBitrate,
  formatBytes,
  formatMemoryMb,
  formatUptime,
  splitEndpointHostPort,
} from '../dist-electron/src/shared/format.js';
import { isPrivateLanIp, normalizeMac, parseArpOutput } from '../dist-electron/electron/neighbor-scanner.js';
import { compareSemver } from '../dist-electron/electron/update-checker.js';

test('normalizeMac handles Windows, macOS, and Linux formats', () => {
  assert.equal(normalizeMac('aa-bb-cc-dd-ee-ff'), 'AA:BB:CC:DD:EE:FF');
  assert.equal(normalizeMac('a:b:c:d:e:f'), '0A:0B:0C:0D:0E:0F');
  assert.equal(normalizeMac('00:00:00:00:00:00'), null);
  assert.equal(normalizeMac('ff:ff:ff:ff:ff:ff'), null);
  assert.equal(normalizeMac('not-a-mac'), null);
});

test('parseArpOutput parses Windows, macOS, and Linux ARP lines', () => {
  const sample = [
    '  192.168.1.1          aa-bb-cc-dd-ee-01     dynamic',
    '? (10.0.0.1) at 0:1:2:3:4:5 on en0 ifscope [ethernet]',
    '_gateway (172.16.0.1) at 11:22:33:44:55:66 [ether] on eth0',
    '? (192.168.1.50) at (incomplete) on en0 ifscope [ethernet]',
    '  192.168.1.255        ff-ff-ff-ff-ff-ff     static',
  ].join('\n');

  const map = parseArpOutput(sample);
  assert.equal(map.size, 3);
  assert.equal(map.get('192.168.1.1'), 'AA:BB:CC:DD:EE:01');
  assert.equal(map.get('10.0.0.1'), '00:01:02:03:04:05');
  assert.equal(map.get('172.16.0.1'), '11:22:33:44:55:66');
});

test('isPrivateLanIp identifies RFC1918 ranges accurately', () => {
  assert.equal(isPrivateLanIp('192.168.1.1'), true);
  assert.equal(isPrivateLanIp('10.20.30.40'), true);
  assert.equal(isPrivateLanIp('172.16.0.5'), true);
  assert.equal(isPrivateLanIp('172.31.255.254'), true);
  assert.equal(isPrivateLanIp('172.32.0.1'), false);
  assert.equal(isPrivateLanIp('1.1.1.1'), false);
  assert.equal(isPrivateLanIp('invalid'), false);
});

test('compareSemver compares versions cleanly', () => {
  assert.equal(compareSemver('1.4.0', '1.3.0'), 1);
  assert.equal(compareSemver('v1.3.1', '1.3.0'), 1);
  assert.equal(compareSemver('1.3.0', '1.3.0'), 0);
  assert.equal(compareSemver('1.2.9', '1.3.0'), -1);
  assert.equal(compareSemver('2.0.0', '1.99.99'), 1);
});

test('format helpers output clean human-readable strings', () => {
  assert.equal(formatUptime(0), '0m');
  assert.equal(formatUptime(90061), '1d 1h 1m');
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(1024), '1.0 KB');
  assert.equal(formatBitrate(0), '0 Kbps');
  assert.equal(formatBitrate(125_000), '1.00 Mbps');
  assert.equal(formatMemoryMb(128 * 1024 * 1024), '128 MB');
});

test('splitEndpointHostPort handles IPv4, hostname, and bracketed IPv6 endpoints', () => {
  assert.deepEqual(splitEndpointHostPort(''), { host: '' });
  assert.deepEqual(splitEndpointHostPort('203.0.113.10:51820'), {
    host: '203.0.113.10',
    port: 51820,
  });
  assert.deepEqual(splitEndpointHostPort('vpn.example.com:443'), {
    host: 'vpn.example.com',
    port: 443,
  });
  assert.deepEqual(splitEndpointHostPort('[2001:db8::1]:51820'), {
    host: '2001:db8::1',
    port: 51820,
  });
  assert.deepEqual(splitEndpointHostPort('2001:db8::1'), {
    host: '2001:db8::1',
  });
});
