import type {
  ConnectedClientInfo,
  CustomDnsDomainItem,
  DashboardSnapshot,
  InterfaceConfigItem,
  InterfacesSnapshot,
  LogicalInterfaceInfo,
  NetworkDeviceStats,
  RouteEntry,
  RouterBoardInfo,
  StaticRouteItem,
} from '../src/shared/types';

export type UbusCaller = <T = Record<string, unknown>>(
  object: string,
  method: string,
  args?: Record<string, unknown>,
) => Promise<T>;

export type ShellExecutor = (
  command: string,
  timeoutMs?: number,
) => Promise<{ stdout: string; stderr: string; code: number }>;

function normalizeLoadAvg(rawLoad: unknown): [number, number, number] {
  if (!Array.isArray(rawLoad) || rawLoad.length < 3) {
    return [0, 0, 0];
  }
  const convert = (val: unknown): number => {
    const num = typeof val === 'number' ? val : 0;
    const normalized = num > 100 ? num / 65536 : num;
    return Math.round(normalized * 100) / 100;
  };
  return [convert(rawLoad[0]), convert(rawLoad[1]), convert(rawLoad[2])];
}

function asNum(val: unknown, fallback = 0): number {
  return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
}

function asStr(val: unknown, fallback = ''): string {
  return typeof val === 'string' ? val : fallback;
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

export async function collectBoardInfo(ubusCall: UbusCaller): Promise<RouterBoardInfo> {
  const [boardRaw, infoRaw, mountsRaw] = await Promise.all([
    safeUbus<Record<string, unknown>>(ubusCall, 'system', 'board'),
    safeUbus<Record<string, unknown>>(ubusCall, 'system', 'info'),
    safeUbus<{ result?: Array<Record<string, unknown>> }>(ubusCall, 'luci', 'getMountPoints'),
  ]);

  const board = boardRaw ?? {};
  const info = infoRaw ?? {};
  const release =
    board.release && typeof board.release === 'object'
      ? (board.release as Record<string, unknown>)
      : {};
  const memory =
    info.memory && typeof info.memory === 'object'
      ? (info.memory as Record<string, unknown>)
      : {};
  const infoRoot =
    info.root && typeof info.root === 'object'
      ? (info.root as Record<string, unknown>)
      : {};

  let rootTotalBytes: number | undefined;
  let rootUsedBytes: number | undefined;

  const mounts = Array.isArray(mountsRaw?.result) ? mountsRaw!.result : [];
  const overlayMount =
    mounts.find((m) => m.mount === '/overlay') ?? mounts.find((m) => m.mount === '/');
  if (overlayMount) {
    const size = asNum(overlayMount.size);
    const free = asNum(overlayMount.free);
    if (size > 0) {
      rootTotalBytes = size;
      rootUsedBytes = Math.max(0, size - free);
    }
  } else if (asNum(infoRoot.total) > 0) {
    // OpenWrt system.info root counters are reported in KiB
    rootTotalBytes = asNum(infoRoot.total) * 1024;
    rootUsedBytes = asNum(infoRoot.used) * 1024;
  }

  return {
    hostname: asStr(board.hostname, 'OpenWrt') || 'OpenWrt',
    model: asStr(board.model, 'Generic OpenWrt Device') || 'Generic OpenWrt Device',
    releaseDescription: asStr(release.description, 'OpenWrt') || 'OpenWrt',
    releaseVersion: asStr(release.version, 'Unknown') || 'Unknown',
    kernel: asStr(board.kernel, 'Unknown') || 'Unknown',
    uptimeSeconds: asNum(info.uptime),
    memTotal: asNum(memory.total),
    memFree: asNum(memory.free),
    memBuffered: asNum(memory.buffered) || undefined,
    memCached: asNum(memory.cached) || undefined,
    memAvailable: asNum(memory.available) || undefined,
    rootTotalBytes,
    rootUsedBytes,
    loadAvg: normalizeLoadAvg(info.load),
  };
}

function parseDeviceStatusMap(raw: Record<string, unknown> | null): NetworkDeviceStats[] {
  if (!raw) {
    return [];
  }
  const devices: NetworkDeviceStats[] = [];
  for (const [name, entry] of Object.entries(raw)) {
    if (!entry || typeof entry !== 'object') {
      continue;
    }
    const obj = entry as Record<string, unknown>;
    const stats =
      obj.statistics && typeof obj.statistics === 'object'
        ? (obj.statistics as Record<string, unknown>)
        : {};
    devices.push({
      name,
      up: Boolean(obj.up),
      macaddr: asStr(obj.macaddr) || undefined,
      mtu: typeof obj.mtu === 'number' ? obj.mtu : undefined,
      speed: asStr(obj.speed) || undefined,
      rxBytes: asNum(stats.rx_bytes),
      txBytes: asNum(stats.tx_bytes),
      rxPackets: asNum(stats.rx_packets),
      txPackets: asNum(stats.tx_packets),
      type: asStr(obj.type) || undefined,
    });
  }
  return devices.sort((a, b) => a.name.localeCompare(b.name));
}

function parseInterfaceDump(
  raw: Record<string, unknown> | null,
  devices: NetworkDeviceStats[],
): { interfaces: LogicalInterfaceInfo[]; routes: RouteEntry[] } {
  const deviceMap = new Map(devices.map((d) => [d.name, d]));
  const rawList = Array.isArray(raw?.interface)
    ? (raw!.interface as Array<Record<string, unknown>>)
    : [];

  const interfaces: LogicalInterfaceInfo[] = [];
  const routes: RouteEntry[] = [];
  const seenRoutes = new Set<string>();

  for (const item of rawList) {
    const name = asStr(item.interface);
    if (!name) {
      continue;
    }
    const device = asStr(item.device) || undefined;
    const l3Device = asStr(item.l3_device) || undefined;
    const devStats =
      (l3Device ? deviceMap.get(l3Device) : undefined) ??
      (device ? deviceMap.get(device) : undefined) ??
      deviceMap.get(name);

    const rawAddrs = Array.isArray(item['ipv4-address'])
      ? (item['ipv4-address'] as Array<Record<string, unknown>>)
      : [];
    const ipv4Addresses = rawAddrs
      .map((a) => {
        const addr = asStr(a.address);
        const mask = typeof a.mask === 'number' ? a.mask : 24;
        return addr ? `${addr}/${mask}` : '';
      })
      .filter(Boolean);

    const dnsServers = Array.isArray(item['dns-server'])
      ? (item['dns-server'] as unknown[]).filter((v): v is string => typeof v === 'string')
      : [];

    const rawRoutes = Array.isArray(item.route)
      ? (item.route as Array<Record<string, unknown>>)
      : [];
    let gateway: string | undefined;

    for (const r of rawRoutes) {
      const target = asStr(r.target);
      const mask = asNum(r.mask);
      const nexthop = asStr(r.nexthop, '0.0.0.0');
      const source = asStr(r.source) || undefined;
      const metric = typeof r.metric === 'number' ? r.metric : undefined;
      if (!target) {
        continue;
      }
      if (target === '0.0.0.0' && mask === 0 && nexthop && nexthop !== '0.0.0.0') {
        gateway = nexthop;
      }
      const dedupeKey = `${name}|${target}/${mask}|${nexthop}`;
      if (!seenRoutes.has(dedupeKey)) {
        seenRoutes.add(dedupeKey);
        routes.push({ interface: name, target, mask, nexthop, source, metric });
      }
    }

    interfaces.push({
      name,
      up: Boolean(item.up),
      proto: asStr(item.proto, 'unknown'),
      device,
      l3Device,
      uptimeSeconds: asNum(item.uptime),
      ipv4Addresses,
      gateway,
      dnsServers,
      rxBytes: devStats?.rxBytes ?? 0,
      txBytes: devStats?.txBytes ?? 0,
      macaddr: devStats?.macaddr,
      mtu: devStats?.mtu,
    });
  }

  routes.sort((a, b) => {
    const aDef = a.target === '0.0.0.0' && a.mask === 0 ? 0 : 1;
    const bDef = b.target === '0.0.0.0' && b.mask === 0 ? 0 : 1;
    if (aDef !== bDef) return aDef - bDef;
    return a.interface.localeCompare(b.interface);
  });

  return { interfaces, routes };
}

export async function collectDashboardSnapshot(ubusCall: UbusCaller): Promise<DashboardSnapshot> {
  const [board, devRaw, ifaceRaw] = await Promise.all([
    collectBoardInfo(ubusCall),
    safeUbus<Record<string, unknown>>(ubusCall, 'network.device', 'status'),
    safeUbus<Record<string, unknown>>(ubusCall, 'network.interface', 'dump'),
  ]);

  const devices = parseDeviceStatusMap(devRaw);
  const { interfaces } = parseInterfaceDump(ifaceRaw, devices);

  const wanInterface =
    interfaces.find((i) => i.up && Boolean(i.gateway)) ??
    interfaces.find((i) => i.name === 'wan') ??
    interfaces.find((i) => i.name !== 'loopback' && i.up);

  const primaryDevices = devices.filter(
    (d) =>
      d.up &&
      d.name !== 'lo' &&
      !d.name.startsWith('ifb') &&
      (d.rxBytes > 0 || d.txBytes > 0 || d.name === 'br-lan' || d.name === 'wan'),
  );

  const trafficSource = wanInterface
    ? { rx: wanInterface.rxBytes, tx: wanInterface.txBytes }
    : primaryDevices[0]
      ? { rx: primaryDevices[0].rxBytes, tx: primaryDevices[0].txBytes }
      : { rx: 0, tx: 0 };

  return {
    timestamp: Date.now(),
    board,
    wanInterface,
    primaryDevices,
    totalRxBytes: trafficSource.rx,
    totalTxBytes: trafficSource.tx,
  };
}

export async function collectInterfacesSnapshot(
  ubusCall: UbusCaller,
): Promise<InterfacesSnapshot> {
  const [devRaw, ifaceRaw, netUci, dhcpUci] = await Promise.all([
    safeUbus<Record<string, unknown>>(ubusCall, 'network.device', 'status'),
    safeUbus<Record<string, unknown>>(ubusCall, 'network.interface', 'dump'),
    safeUbus<{ values?: Record<string, Record<string, unknown>> }>(ubusCall, 'uci', 'get', {
      config: 'network',
    }),
    safeUbus<{ values?: Record<string, Record<string, unknown>> }>(ubusCall, 'uci', 'get', {
      config: 'dhcp',
    }),
  ]);

  const devices = parseDeviceStatusMap(devRaw);
  const { interfaces, routes } = parseInterfaceDump(ifaceRaw, devices);

  const configuredInterfaces: InterfaceConfigItem[] = [];
  const staticRoutes: StaticRouteItem[] = [];
  for (const [section, obj] of Object.entries(netUci?.values ?? {})) {
    if (!obj || typeof obj !== 'object') continue;
    const t = asStr(obj['.type']);
    if (t === 'interface') {
      const dnsVal = Array.isArray(obj.dns)
        ? (obj.dns as string[]).join(' ')
        : asStr(obj.dns) || undefined;
      configuredInterfaces.push({
        section,
        proto: asStr(obj.proto, 'none'),
        device: asStr(obj.device) || undefined,
        ipaddr: asStr(obj.ipaddr) || undefined,
        netmask: asStr(obj.netmask) || undefined,
        gateway: asStr(obj.gateway) || undefined,
        dns: dnsVal,
        mtu: obj.mtu !== undefined ? String(obj.mtu) : undefined,
        username: asStr(obj.username) || undefined,
      });
    } else if (t === 'route') {
      staticRoutes.push({
        section,
        interface: asStr(obj.interface, 'wan'),
        target: asStr(obj.target),
        netmask: asStr(obj.netmask) || undefined,
        gateway: asStr(obj.gateway) || undefined,
        metric: obj.metric !== undefined ? String(obj.metric) : undefined,
      });
    }
  }

  const dnsDomains: CustomDnsDomainItem[] = [];
  for (const [section, obj] of Object.entries(dhcpUci?.values ?? {})) {
    if (!obj || obj['.type'] !== 'domain') continue;
    const name = asStr(obj.name);
    const ip = asStr(obj.ip);
    if (name && ip) {
      dnsDomains.push({ section, name, ip });
    }
  }

  const availableDevices = Array.from(new Set(devices.map((d) => d.name).filter((n) => n !== 'lo')));

  return {
    interfaces,
    devices,
    routes,
    configuredInterfaces,
    staticRoutes,
    dnsDomains,
    availableDevices,
  };
}

interface WifiInterfaceMeta {
  ifname: string;
  ssid?: string;
  band?: string;
}

function inferWifiBand(radioObj: Record<string, unknown>): string | undefined {
  const cfg =
    radioObj.config && typeof radioObj.config === 'object'
      ? (radioObj.config as Record<string, unknown>)
      : {};
  const rawBand = asStr(cfg.band).toLowerCase();
  if (rawBand === '2g') return '2.4 GHz';
  if (rawBand === '5g') return '5 GHz';
  if (rawBand === '6g') return '6 GHz';
  const hwmode = asStr(cfg.hwmode).toLowerCase();
  if (hwmode.includes('a')) return '5 GHz';
  if (hwmode.includes('g') || hwmode.includes('b')) return '2.4 GHz';
  const channel = typeof cfg.channel === 'number' ? cfg.channel : 0;
  if (channel > 14) return '5 GHz';
  if (channel > 0) return '2.4 GHz';
  return undefined;
}

export async function collectClients(ubusCall: UbusCaller): Promise<ConnectedClientInfo[]> {
  const [leasesRaw, wifiRaw] = await Promise.all([
    safeUbus<{ dhcp_leases?: Array<Record<string, unknown>> }>(
      ubusCall,
      'luci-rpc',
      'getDHCPLeases',
    ),
    safeUbus<Record<string, unknown>>(ubusCall, 'network.wireless', 'status'),
  ]);

  const clientMap = new Map<string, ConnectedClientInfo>();

  const leases = Array.isArray(leasesRaw?.dhcp_leases) ? leasesRaw!.dhcp_leases : [];
  for (const lease of leases) {
    const mac = asStr(lease.macaddr).toUpperCase();
    if (!mac) {
      continue;
    }
    const ip = asStr(lease.ipaddr) || undefined;
    const hostname = asStr(lease.hostname) || ip || mac;
    clientMap.set(mac, {
      mac,
      ip,
      hostname,
      connectionType: 'wired',
      leaseExpiresIn: typeof lease.expires === 'number' ? lease.expires : undefined,
    });
  }

  const wifiIfaces: WifiInterfaceMeta[] = [];
  if (wifiRaw) {
    for (const radioVal of Object.values(wifiRaw)) {
      if (!radioVal || typeof radioVal !== 'object') {
        continue;
      }
      const radioObj = radioVal as Record<string, unknown>;
      if (!radioObj.up) {
        continue;
      }
      const band = inferWifiBand(radioObj);
      const ifaces = Array.isArray(radioObj.interfaces)
        ? (radioObj.interfaces as Array<Record<string, unknown>>)
        : [];
      for (const iface of ifaces) {
        const ifname = asStr(iface.ifname);
        if (!ifname) {
          continue;
        }
        const cfg =
          iface.config && typeof iface.config === 'object'
            ? (iface.config as Record<string, unknown>)
            : {};
        wifiIfaces.push({
          ifname,
          ssid: asStr(cfg.ssid) || undefined,
          band,
        });
      }
    }
  }

  await Promise.all(
    wifiIfaces.map(async (meta) => {
      const assoc = await safeUbus<{ results?: Array<Record<string, unknown>> }>(
        ubusCall,
        'iwinfo',
        'assoclist',
        { device: meta.ifname },
      );

      if (assoc && Array.isArray(assoc.results)) {
        for (const sta of assoc.results) {
          const mac = asStr(sta.mac).toUpperCase();
          if (!mac) continue;
          const existing = clientMap.get(mac);
          const rxObj =
            sta.rx && typeof sta.rx === 'object' ? (sta.rx as Record<string, unknown>) : {};
          const txObj =
            sta.tx && typeof sta.tx === 'object' ? (sta.tx as Record<string, unknown>) : {};
          const rxKbps = asNum(rxObj.rate);
          const txKbps = asNum(txObj.rate);
          clientMap.set(mac, {
            mac,
            ip: existing?.ip,
            hostname: existing?.hostname || mac,
            leaseExpiresIn: existing?.leaseExpiresIn,
            connectionType: 'wifi',
            ssid: meta.ssid,
            band: meta.band,
            wifiDevice: meta.ifname,
            signalDbm: typeof sta.signal === 'number' ? sta.signal : undefined,
            noiseDbm: typeof sta.noise === 'number' ? sta.noise : undefined,
            rxRateMbps: rxKbps > 0 ? Math.round(rxKbps / 100) / 10 : undefined,
            txRateMbps: txKbps > 0 ? Math.round(txKbps / 100) / 10 : undefined,
            connectedSeconds: typeof sta.connected_time === 'number' ? sta.connected_time : undefined,
          });
        }
        return;
      }

      const hostapd = await safeUbus<{ clients?: Record<string, Record<string, unknown>> }>(
        ubusCall,
        `hostapd.${meta.ifname}`,
        'get_clients',
      );
      if (hostapd?.clients && typeof hostapd.clients === 'object') {
        for (const [rawMac, info] of Object.entries(hostapd.clients)) {
          const mac = rawMac.toUpperCase();
          const existing = clientMap.get(mac);
          clientMap.set(mac, {
            mac,
            ip: existing?.ip,
            hostname: existing?.hostname || mac,
            leaseExpiresIn: existing?.leaseExpiresIn,
            connectionType: 'wifi',
            ssid: meta.ssid,
            band: meta.band,
            wifiDevice: meta.ifname,
            signalDbm: typeof info?.signal === 'number' ? info.signal : undefined,
          });
        }
      }
    }),
  );

  return Array.from(clientMap.values()).sort((a, b) => {
    if (a.connectionType !== b.connectionType) {
      return a.connectionType === 'wifi' ? -1 : 1;
    }
    return a.hostname.localeCompare(b.hostname);
  });
}
