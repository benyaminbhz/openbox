import { execFile } from 'node:child_process';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import type { DiscoveredNeighbor } from '../src/shared/types';

function readArpTable(): Promise<Map<string, string>> {
  return new Promise((resolve) => {
    execFile('arp', ['-a'], { timeout: 2500 }, (err, stdout) => {
      const map = new Map<string, string>();
      if (err || !stdout) {
        resolve(map);
        return;
      }
      for (const line of stdout.split(/\r?\n/)) {
        const match = /(\d+\.\d+\.\d+\.\d+)\s+([0-9a-fA-F]{2}[:-][0-9a-fA-F]{2}[:-][0-9a-fA-F]{2}[:-][0-9a-fA-F]{2}[:-][0-9a-fA-F]{2}[:-][0-9a-fA-F]{2})/.exec(
          line,
        );
        if (match) {
          map.set(match[1], match[2].replace(/-/g, ':').toUpperCase());
        }
      }
      resolve(map);
    });
  });
}

function isPrivateLanIp(ip: string): boolean {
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
    if (/virtualbox|vmware|loopback|zedsecure|openvpn|tap|hyper-v/.test(lowerName)) {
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

  // Sweep the primary active LAN /24 cleanly
  const primary = activeAdapters[0];
  if (primary) {
    for (let i = 1; i <= 254; i += 1) {
      if (i === primary.selfOctet) continue;
      addCandidate(`${primary.prefix}.${i}`, primary.name, 3);
    }
  }

  const ordered = Array.from(candidateMap.values())
    .sort((a, b) => a.priority - b.priority)
    .slice(0, 270);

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
