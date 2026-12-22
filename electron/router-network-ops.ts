import type {
  ActionResult,
  PbrPolicyInput,
  PbrPolicyRule,
  PbrSnapshot,
  TunnelServiceInfo,
  VpnSnapshot,
  WifiNetworkInfo,
  WifiRadioInfo,
  WifiSnapshot,
  WifiUpdateInput,
  WireGuardInterfaceInfo,
  WireGuardPeerInfo,
} from '../src/shared/types';
import type { ShellExecutor, UbusCaller } from './router-collectors';

function asStr(val: unknown, fallback = ''): string {
  return typeof val === 'string' ? val : fallback;
}

function asBoolFlag(val: unknown): boolean {
  return val === '1' || val === 1 || val === true || val === 'true';
}

function safeSectionName(name: string): boolean {
  return /^[a-zA-Z0-9_.-]+$/.test(name);
}

async function safeUbus<T>(
  ubusCall: UbusCaller,
  object: string,
  method: string,
  args: Record<string, unknown> = {},
): Promise<T | null> {
  try {
    return await ubusCall<T>(object, method, args);
  } catch {
    return null;
  }
}

function formatBandLabel(rawBand: unknown, channel: string, hwmode: string): string {
  const b = asStr(rawBand).toLowerCase();
  if (b === '2g') return '2.4 GHz';
  if (b === '5g') return '5 GHz';
  if (b === '6g') return '6 GHz';
  if (hwmode.toLowerCase().includes('a')) return '5 GHz';
  const chNum = Number(channel);
  if (Number.isFinite(chNum) && chNum > 14) return '5 GHz';
  if (Number.isFinite(chNum) && chNum > 0) return '2.4 GHz';
  return 'Wi-Fi';
}

export async function collectWifi(ubusCall: UbusCaller): Promise<WifiSnapshot> {
  const [uciRaw, statusRaw] = await Promise.all([
    safeUbus<{ values?: Record<string, Record<string, unknown>> }>(ubusCall, 'uci', 'get', {
      config: 'wireless',
    }),
    safeUbus<Record<string, Record<string, unknown>>>(ubusCall, 'network.wireless', 'status'),
  ]);

  const values = uciRaw?.values ?? {};
  const radios: WifiRadioInfo[] = [];
  const networks: WifiNetworkInfo[] = [];

  for (const [section, obj] of Object.entries(values)) {
    if (!obj || typeof obj !== 'object') continue;
    const type = asStr(obj['.type']);
    if (type === 'wifi-device') {
      const channel = asStr(obj.channel, 'auto');
      const hwmode = asStr(obj.hwmode);
      const radioStatus = statusRaw?.[section];
      radios.push({
        section,
        band: formatBandLabel(obj.band, channel, hwmode),
        channel,
        htmode: asStr(obj.htmode) || undefined,
        country: asStr(obj.country) || undefined,
        txpower: obj.txpower !== undefined ? String(obj.txpower) : undefined,
        disabled: asBoolFlag(obj.disabled),
        up: Boolean(radioStatus?.up),
      });
    } else if (type === 'wifi-iface') {
      const device = asStr(obj.device);
      const radioStatus = device ? statusRaw?.[device] : undefined;
      const runtimeIfaces = Array.isArray(radioStatus?.interfaces)
        ? (radioStatus!.interfaces as Array<Record<string, unknown>>)
        : [];
      const runtimeMatch = runtimeIfaces.find((ri) => ri.section === section);
      const networkVal = Array.isArray(obj.network)
        ? (obj.network[0] as string) || 'lan'
        : asStr(obj.network, 'lan');

      networks.push({
        section,
        device,
        ssid: asStr(obj.ssid, 'OpenWrt'),
        mode: asStr(obj.mode, 'ap'),
        encryption: asStr(obj.encryption, 'none'),
        hasKey: Boolean(asStr(obj.key)),
        hidden: asBoolFlag(obj.hidden),
        disabled: asBoolFlag(obj.disabled),
        network: networkVal,
        ifname: asStr(runtimeMatch?.ifname) || undefined,
      });
    }
  }

  return { radios, networks };
}

async function applyWirelessReload(ubusCall: UbusCaller, shExec: ShellExecutor): Promise<void> {
  try {
    await ubusCall('network.wireless', 'reconf', {});
  } catch {
    await shExec('wifi reload >/dev/null 2>&1 || true', 12000);
  }
}

export async function updateWifiNetwork(
  ubusCall: UbusCaller,
  shExec: ShellExecutor,
  input: WifiUpdateInput,
): Promise<ActionResult> {
  if (!safeSectionName(input.section)) {
    return { ok: false, error: 'Invalid wireless section name.' };
  }
  if (!input.ssid.trim()) {
    return { ok: false, error: 'SSID cannot be empty.' };
  }

  const values: Record<string, string> = {
    ssid: input.ssid.trim(),
    encryption: input.encryption || 'psk2',
    hidden: input.hidden ? '1' : '0',
    disabled: input.disabled ? '1' : '0',
  };

  if (input.encryption !== 'none' && input.key && input.key.length > 0) {
    if (input.key.length < 8) {
      return { ok: false, error: 'Wi-Fi passphrase must be at least 8 characters.' };
    }
    values.key = input.key;
  }

  await ubusCall('uci', 'set', {
    config: 'wireless',
    section: input.section,
    values,
  });

  if (input.encryption === 'none') {
    await safeUbus(ubusCall, 'uci', 'delete', {
      config: 'wireless',
      section: input.section,
      option: 'key',
    });
  }

  await ubusCall('uci', 'commit', { config: 'wireless' });
  await applyWirelessReload(ubusCall, shExec);
  return { ok: true };
}

export async function toggleWifiRadio(
  ubusCall: UbusCaller,
  shExec: ShellExecutor,
  radioSection: string,
  disabled: boolean,
): Promise<ActionResult> {
  if (!safeSectionName(radioSection)) {
    return { ok: false, error: 'Invalid radio section name.' };
  }
  await ubusCall('uci', 'set', {
    config: 'wireless',
    section: radioSection,
    values: { disabled: disabled ? '1' : '0' },
  });
  await ubusCall('uci', 'commit', { config: 'wireless' });
  await applyWirelessReload(ubusCall, shExec);
  return { ok: true };
}

const KNOWN_TUNNEL_SERVICES: Array<{ name: string; kind: 'openvpn' | 'proxy' }> = [
  { name: 'openvpn', kind: 'openvpn' },
  { name: 'xray', kind: 'proxy' },
  { name: 'sing-box', kind: 'proxy' },
  { name: 'passwall', kind: 'proxy' },
  { name: 'passwall2', kind: 'proxy' },
  { name: 'homeproxy', kind: 'proxy' },
  { name: 'shadowsocks-libev', kind: 'proxy' },
  { name: 'tailscale', kind: 'proxy' },
  { name: 'zerotier', kind: 'proxy' },
];

export async function collectVpn(
  ubusCall: UbusCaller,
  shExec: ShellExecutor,
): Promise<VpnSnapshot> {
  const [wgDumpRes, netUci, rcList, ovpnUci] = await Promise.all([
    shExec('wg show all dump 2>/dev/null || true', 8000),
    safeUbus<{ values?: Record<string, Record<string, unknown>> }>(ubusCall, 'uci', 'get', {
      config: 'network',
    }),
    safeUbus<Record<string, { enabled?: boolean; running?: boolean }>>(ubusCall, 'rc', 'list'),
    safeUbus<{ values?: Record<string, Record<string, unknown>> }>(ubusCall, 'uci', 'get', {
      config: 'openvpn',
    }),
  ]);

  const peerMetaByKey = new Map<
    string,
    { section: string; name?: string; routeAllowedIps?: boolean }
  >();
  const configuredWgIfaces: string[] = [];
  for (const [sec, obj] of Object.entries(netUci?.values ?? {})) {
    if (!obj || typeof obj !== 'object') continue;
    const type = asStr(obj['.type']);
    if (type === 'interface' && asStr(obj.proto) === 'wireguard') {
      configuredWgIfaces.push(sec);
    } else if (type.startsWith('wireguard_')) {
      const pub = asStr(obj.public_key);
      const desc = asStr(obj.description) || asStr(obj['.name']);
      if (pub) {
        peerMetaByKey.set(pub, {
          section: sec,
          name: desc || undefined,
          routeAllowedIps: asBoolFlag(obj.route_allowed_ips),
        });
      }
    }
  }

  const wgMap = new Map<string, WireGuardInterfaceInfo>();
  for (const line of wgDumpRes.stdout.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const cols = trimmed.split('\t');
    if (cols.length === 5) {
      // Never expose private key (cols[1])
      const [ifaceName, , pubKey, portStr] = cols;
      if (!wgMap.has(ifaceName)) {
        wgMap.set(ifaceName, {
          name: ifaceName,
          publicKey: pubKey,
          listenPort: Number(portStr) || 0,
          peers: [],
        });
      }
    } else if (cols.length >= 9) {
      // Never expose preshared key (cols[2])
      const [ifaceName, pubKey, , endpoint, allowedRaw, hsStr, rxStr, txStr, keepalive] = cols;
      let iface = wgMap.get(ifaceName);
      if (!iface) {
        iface = { name: ifaceName, publicKey: '', listenPort: 0, peers: [] };
        wgMap.set(ifaceName, iface);
      }
      const meta = peerMetaByKey.get(pubKey);
      const peer: WireGuardPeerInfo = {
        section: meta?.section,
        publicKey: pubKey,
        name: meta?.name,
        endpoint: endpoint === '(none)' ? '' : endpoint,
        allowedIps: allowedRaw && allowedRaw !== '(none)' ? allowedRaw.split(',') : [],
        latestHandshakeEpoch: Number(hsStr) || 0,
        rxBytes: Number(rxStr) || 0,
        txBytes: Number(txStr) || 0,
        persistentKeepalive: keepalive && keepalive !== 'off' ? keepalive : undefined,
        routeAllowedIps: meta?.routeAllowedIps,
      };
      iface.peers.push(peer);
    }
  }
  for (const name of configuredWgIfaces) {
    if (!wgMap.has(name)) {
      wgMap.set(name, { name, publicKey: '', listenPort: 0, peers: [] });
    }
  }

  const ovpnInstances = Object.entries(ovpnUci?.values ?? {})
    .filter(([, v]) => v && v['.type'] === 'openvpn' && asBoolFlag(v.enabled))
    .map(([name]) => name);

  const services: TunnelServiceInfo[] = [];
  if (rcList) {
    for (const item of KNOWN_TUNNEL_SERVICES) {
      const rcEntry = rcList[item.name];
      if (!rcEntry) continue;
      services.push({
        name: item.name,
        kind: item.kind,
        running: Boolean(rcEntry.running),
        enabled: Boolean(rcEntry.enabled),
        detail:
          item.name === 'openvpn' && ovpnInstances.length > 0
            ? `Instances: ${ovpnInstances.join(', ')}`
            : undefined,
      });
    }
  }

  return {
    wireguard: Array.from(wgMap.values()),
    services,
  };
}

export async function collectPbr(ubusCall: UbusCaller): Promise<PbrSnapshot> {
  const [rcList, pbrUci, ifaceDump] = await Promise.all([
    safeUbus<Record<string, { enabled?: boolean; running?: boolean }>>(ubusCall, 'rc', 'list'),
    safeUbus<{ values?: Record<string, Record<string, unknown>> }>(ubusCall, 'uci', 'get', {
      config: 'pbr',
    }),
    safeUbus<{ interface?: Array<Record<string, unknown>> }>(ubusCall, 'network.interface', 'dump'),
  ]);

  const pbrRc = rcList?.pbr;
  if (!pbrRc && !pbrUci?.values) {
    return {
      installed: false,
      serviceRunning: false,
      serviceEnabled: false,
      interfaces: [],
      policies: [],
    };
  }

  const interfaces = Array.from(
    new Set([
      ...(ifaceDump?.interface ?? [])
        .map((i) => asStr(i.interface))
        .filter((n) => n && n !== 'loopback'),
      'ignore',
    ]),
  );

  const policies: PbrPolicyRule[] = [];
  for (const [section, obj] of Object.entries(pbrUci?.values ?? {})) {
    if (!obj || typeof obj !== 'object') continue;
    if (asStr(obj['.type']) !== 'policy') continue;
    policies.push({
      section,
      name: asStr(obj.name, section),
      enabled: obj.enabled === undefined ? true : obj.enabled !== '0' && obj.enabled !== 0,
      srcAddr: asStr(obj.src_addr) || undefined,
      srcPort: asStr(obj.src_port) || undefined,
      destAddr: asStr(obj.dest_addr) || undefined,
      destPort: asStr(obj.dest_port) || undefined,
      proto: asStr(obj.proto) || undefined,
      interface: asStr(obj.interface, 'wan'),
    });
  }

  return {
    installed: true,
    serviceRunning: Boolean(pbrRc?.running),
    serviceEnabled: Boolean(pbrRc?.enabled),
    interfaces,
    policies,
  };
}

export async function savePbrPolicy(
  ubusCall: UbusCaller,
  shExec: ShellExecutor,
  input: PbrPolicyInput,
): Promise<ActionResult> {
  if (!input.name.trim()) {
    return { ok: false, error: 'Policy name is required.' };
  }
  if (!safeSectionName(input.interface)) {
    return { ok: false, error: 'Invalid target interface.' };
  }

  const values: Record<string, string> = {
    name: input.name.trim(),
    enabled: input.enabled ? '1' : '0',
    interface: input.interface.trim(),
  };
  if (input.srcAddr?.trim()) values.src_addr = input.srcAddr.trim();
  if (input.srcPort?.trim()) values.src_port = input.srcPort.trim();
  if (input.destAddr?.trim()) values.dest_addr = input.destAddr.trim();
  if (input.destPort?.trim()) values.dest_port = input.destPort.trim();
  if (input.proto?.trim()) values.proto = input.proto.trim();

  if (input.section) {
    if (!safeSectionName(input.section)) {
      return { ok: false, error: 'Invalid policy section.' };
    }
    await ubusCall('uci', 'set', { config: 'pbr', section: input.section, values });
    for (const [opt, val] of [
      ['src_addr', input.srcAddr],
      ['src_port', input.srcPort],
      ['dest_addr', input.destAddr],
      ['dest_port', input.destPort],
      ['proto', input.proto],
    ] as const) {
      if (!val?.trim()) {
        await safeUbus(ubusCall, 'uci', 'delete', {
          config: 'pbr',
          section: input.section,
          option: opt,
        });
      }
    }
  } else {
    await ubusCall('uci', 'add', { config: 'pbr', type: 'policy', values });
  }

  await ubusCall('uci', 'commit', { config: 'pbr' });
  try {
    await ubusCall('rc', 'init', { name: 'pbr', action: 'restart' });
  } catch {
    await shExec('/etc/init.d/pbr reload >/dev/null 2>&1 || /etc/init.d/pbr restart >/dev/null 2>&1', 12000);
  }
  return { ok: true };
}

export async function deletePbrPolicy(
  ubusCall: UbusCaller,
  shExec: ShellExecutor,
  section: string,
): Promise<ActionResult> {
  if (!safeSectionName(section)) {
    return { ok: false, error: 'Invalid policy section.' };
  }
  await ubusCall('uci', 'delete', { config: 'pbr', section });
  await ubusCall('uci', 'commit', { config: 'pbr' });
  try {
    await ubusCall('rc', 'init', { name: 'pbr', action: 'restart' });
  } catch {
    await shExec('/etc/init.d/pbr reload >/dev/null 2>&1 || /etc/init.d/pbr restart >/dev/null 2>&1', 12000);
  }
  return { ok: true };
}
