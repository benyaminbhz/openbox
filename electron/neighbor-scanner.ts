import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import type { DiscoveredNeighbor } from '../src/shared/types';

/** Normalizes a MAC such as "a:b:c:d:e:f" or "AA-BB-..." to "AA:BB:CC:DD:EE:FF" (macOS drops leading zeros). */
export function normalizeMac(raw: string): string | null {
  const parts = raw.split(/[:-]/);
  if (parts.length !== 6 || parts.some((p) => !/^[0-9a-fA-F]{1,2}$/.test(p))) return null;
  const mac = parts.map((p) => p.padStart(2, '0')).join(':').toUpperCase();
  return mac === '00:00:00:00:00:00' || mac === 'FF:FF:FF:FF:FF:FF' ? null : mac;
}

/**
 * Parses `arp -a` output of all three platforms:
 *   Windows: "  192.168.1.1          aa-bb-cc-dd-ee-ff     dynamic"
 *   macOS:   "? (192.168.1.1) at a:b:c:d:e:f on en0 ifscope [ethernet]"
 *   Linux:   "_gateway (192.168.1.1) at aa:bb:cc:dd:ee:ff [ether] on eth0"
 */
export function parseArpOutput(text: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const line of text.split(/\r?\n/)) {
    const match = /(\d+\.\d+\.\d+\.\d+)\)?\s+(?:at\s+)?([0-9a-fA-F]{1,2}(?:[:-][0-9a-fA-F]{1,2}){5})/.exec(line);
    if (!match) continue;
    const mac = normalizeMac(match[2]);
    if (mac) map.set(match[1], mac);
  }
  return map;
}

/** Linux: /proc/net/arp is always present, whereas the `arp` binary (net-tools) often is not. */
function readProcNetArp(): Map<string, string> {
  const map = new Map<string, string>();
  try {
    const lines = fs.readFileSync('/proc/net/arp', 'utf8').split('\n').slice(1);
    for (const line of lines) {
      const cols = line.trim().split(/\s+/);
      // IP address, HW type, Flags, HW address, Mask, Device
      if (cols.length >= 4 && cols[2] !== '0x0') {
        const mac = normalizeMac(cols[3]);
        if (mac) map.set(cols[0], mac);
      }
    }
  } catch {
    // ignore: fall back to the arp command
  }
  return map;
}

function readArpTable(): Promise<Map<string, string>> {
  if (process.platform === 'linux') {
    const fromProc = readProcNetArp();
    if (fromProc.size > 0) return Promise.resolve(fromProc);
  }
  return new Promise((resolve) => {
    execFile('arp', ['-a'], { timeout: 2500 }, (err, stdout) => {
      resolve(err || !stdout ? new Map<string, string>() : parseArpOutput(stdout));
    });
  });
}

export function isPrivateLanIp(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n))) return false;
  if (parts[0] === 10) return true;
  if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
  if (parts[0] === 192 && parts[1] === 168) return true;
  return false;
}

interface CandidateHost {
  ip: string;
  localInterface: string;
  priority: number;
}

function probeUbusPort(ip: string, port: number, useHttps: boolean, timeoutMs = 550): Promise<boolean> {
  return new Promise((resolve) => {
    const body =
      '{"jsonrpc":"2.0","id":1,"method":"call","params":["00000000000000000000000000000000","session","access",{}]}';
    const opts: https.RequestOptions = {
      hostname: ip,
      port,
      path: '/ubus',
      method: 'POST',
      timeout: timeoutMs,
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
      },
    };
    if (useHttps) opts.rejectUnauthorized = false;

    const client = useHttps ? https : http;
    const req = client.request(opts, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text.includes('"jsonrpc"') && (text.includes('"result"') || text.includes('"error"')));
      });
    });
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
    req.on('error', () => resolve(false));
    req.write(body);
    req.end();
  });
}

function probeSshBanner(ip: string, port = 22, timeoutMs = 450): Promise<'dropbear' | 'ssh' | null> {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: ip, port });
    let done = false;
    const finish = (val: 'dropbear' | 'ssh' | null): void => {
      if (done) return;
      done = true;
      socket.destroy();
      resolve(val);
    };
    socket.setTimeout(timeoutMs);
    socket.once('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8').toLowerCase();
      if (text.includes('dropbear')) finish('dropbear');
      else if (text.startsWith('ssh-')) finish('ssh');
      else finish(null);
    });
    socket.once('timeout', () => finish(null));
    socket.once('error', () => finish(null));
  });
}

async function inspectCandidate(
  candidate: CandidateHost,
  arpMap: Map<string, string>,
): Promise<DiscoveredNeighbor | null> {
  const [httpsUbus, httpUbus, sshKind] = await Promise.all([
    probeUbusPort(candidate.ip, 443, true),
    probeUbusPort(candidate.ip, 80, false),
    probeSshBanner(candidate.ip, 22),
  ]);

  // Require OpenWrt ubus or Dropbear SSH banner so ordinary Windows/mobile clients are ignored
  if (!httpsUbus && !httpUbus && sshKind !== 'dropbear') {
    return null;
  }

  const services: string[] = [];
  if (httpsUbus) services.push('HTTPS :443');
  if (httpUbus) services.push('HTTP :80');
  if (sshKind) services.push(sshKind === 'dropbear' ? 'Dropbear SSH :22' : 'SSH :22');

  const transport: 'ubus' | 'ssh' = httpsUbus || httpUbus ? 'ubus' : 'ssh';
  const useHttps = httpsUbus ? true : httpUbus ? false : undefined;
  const port = httpsUbus ? 443 : httpUbus ? 80 : 22;

  return {
    ip: candidate.ip,
    mac: arpMap.get(candidate.ip),
    localInterface: candidate.localInterface,
    suggestedTarget: candidate.ip,
    transport,
    useHttps,
    port,
    services,
    label: `OpenWrt (${candidate.localInterface})`,
  };
}

export async function discoverOpenWrtNeighbors(): Promise<DiscoveredNeighbor[]> {
  const arpMap = await readArpTable();
  const netIfaces = os.networkInterfaces();
  const candidateMap = new Map<string, CandidateHost>();

  const addCandidate = (ip: string, localInterface: string, priority: number): void => {
    const existing = candidateMap.get(ip);
    if (!existing || priority < existing.priority) {
      candidateMap.set(ip, { ip, localInterface, priority });
    }
  };

  const activeAdapters: Array<{ name: string; prefix: string; selfOctet: number }> = [];
  for (const [name, addrs] of Object.entries(netIfaces)) {
    if (!addrs) continue;
    const lowerName = name.toLowerCase();
    // Skip virtual/tunnel adapters on every platform (Windows, macOS utun/bridge/vmnet, Linux docker/veth/virbr)
    if (/virtualbox|vmware|vmnet|loopback|zedsecure|openvpn|hyper-v|^tap|^tun|^utun|^docker|^br-|^veth|^virbr|^vboxnet|^lo$/.test(lowerName)) {
      continue;
    }
    for (const addr of addrs) {
      if (addr.family !== 'IPv4' || addr.internal || !isPrivateLanIp(addr.address)) continue;
      const parts = addr.address.split('.');
      const prefix = `${parts[0]}.${parts[1]}.${parts[2]}`;
      activeAdapters.push({ name, prefix, selfOctet: Number(parts[3]) });

      for (const octet of [1, 254, 250, 2, 10]) {
        addCandidate(`${prefix}.${octet}`, name, 1);
      }
    }
  }

  for (const arpIp of arpMap.keys()) {
    if (!isPrivateLanIp(arpIp)) continue;
    const prefix = arpIp.split('.').slice(0, 3).join('.');
    const adapter = activeAdapters.find((a) => a.prefix === prefix)?.name ?? 'LAN';
    addCandidate(arpIp, adapter, 2);
  }

  // Sweep up to 3 distinct active private LAN /24 subnets (e.g. Ethernet + Wi-Fi)
  const seenPrefixes = new Set<string>();
  for (const adapter of activeAdapters) {
    if (seenPrefixes.has(adapter.prefix)) continue;
    seenPrefixes.add(adapter.prefix);
    if (seenPrefixes.size > 3) break;
    for (let i = 1; i <= 254; i += 1) {
      if (i === adapter.selfOctet) continue;
      addCandidate(`${adapter.prefix}.${i}`, adapter.name, 3);
    }
  }

  const ordered = Array.from(candidateMap.values())
    .sort((a, b) => a.priority - b.priority)
    .slice(0, 770);

  const results: DiscoveredNeighbor[] = [];
  const concurrency = 45;
  let cursor = 0;

  const workers = Array.from({ length: Math.min(concurrency, ordered.length) }, async () => {
    while (cursor < ordered.length) {
      const item = ordered[cursor++];
      const found = await inspectCandidate(item, arpMap);
      if (found) {
        results.push(found);
      }
    }
  });

  await Promise.all(workers);

  return results.sort((a, b) => {
    const aLast = Number(a.ip.split('.')[3]) || 0;
    const bLast = Number(b.ip.split('.')[3]) || 0;
    return aLast - bLast || a.ip.localeCompare(b.ip);
  });
}
