import type {
  ActionResult,
  CustomDnsDomainInput,
  FirewallRedirectInput,
  FirewallRedirectItem,
  FirewallRuleInput,
  FirewallRuleItem,
  FirewallSnapshot,
  FirewallZoneItem,
  FirewallZoneUpdateInput,
  InterfaceSaveInput,
  StaticLeaseInput,
  StaticLeaseItem,
  StaticRouteInput,
} from '../src/shared/types';
import type { ShellExecutor, UbusCaller } from './router-collectors';

function safeName(value: string): boolean {
  return /^[a-zA-Z0-9_.-]+$/.test(value);
}

function asStr(val: unknown, fallback = ''): string {
  return typeof val === 'string' ? val : fallback;
}

function asStrList(val: unknown): string[] {
  if (Array.isArray(val)) return val.filter((x): x is string => typeof x === 'string');
  if (typeof val === 'string' && val.trim()) return val.trim().split(/\s+/);
  return [];
}

function asEnabled(val: unknown): boolean {
  return val === undefined || (val !== '0' && val !== 0 && val !== false && val !== 'false');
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

async function reloadNetwork(ubusCall: UbusCaller, shExec: ShellExecutor): Promise<void> {
  try {
    await ubusCall('network', 'reload', {});
  } catch {
    await shExec('/etc/init.d/network reload >/dev/null 2>&1 || true', 10000);
  }
}

async function reloadFirewall(ubusCall: UbusCaller, shExec: ShellExecutor): Promise<void> {
  try {
    await ubusCall('rc', 'init', { name: 'firewall', action: 'reload' });
  } catch {
    await shExec('/etc/init.d/firewall reload >/dev/null 2>&1 || true', 12000);
  }
}

async function reloadDnsmasq(ubusCall: UbusCaller, shExec: ShellExecutor): Promise<void> {
  try {
    await ubusCall('rc', 'init', { name: 'dnsmasq', action: 'restart' });
  } catch {
    await shExec('/etc/init.d/dnsmasq restart >/dev/null 2>&1 || true', 10000);
  }
}

export async function saveInterfaceConfig(
  ubusCall: UbusCaller,
  shExec: ShellExecutor,
  input: InterfaceSaveInput,
): Promise<ActionResult> {
  const sec = (input.section || input.name).trim();
  if (!safeName(sec)) {
    return { ok: false, error: 'Interface name must contain only letters, digits, _, ., or -.' };
  }

  const values: Record<string, unknown> = { proto: input.proto };
  if (input.device?.trim()) values.device = input.device.trim();
  if (input.mtu?.trim()) values.mtu = input.mtu.trim();
  if (input.proto === 'static') {
    if (!input.ipaddr?.trim()) return { ok: false, error: 'Static IPv4 address is required.' };
    values.ipaddr = input.ipaddr.trim();
    values.netmask = input.netmask?.trim() || '255.255.255.0';
    if (input.gateway?.trim()) values.gateway = input.gateway.trim();
    if (input.dns?.trim()) values.dns = input.dns.trim().split(/[\s,]+/);
  } else if (input.proto === 'pppoe') {
    if (input.pppUsername?.trim()) values.username = input.pppUsername.trim();
    if (input.pppPassword) values.password = input.pppPassword;
  }

  if (input.section) {
    await ubusCall('uci', 'set', { config: 'network', section: sec, values });
    const optsToClear: string[] = [];
    if (!input.device?.trim()) optsToClear.push('device');
    if (!input.mtu?.trim()) optsToClear.push('mtu');
    if (input.proto !== 'static') {
      optsToClear.push('ipaddr', 'netmask', 'gateway', 'dns');
    } else {
      if (!input.gateway?.trim()) optsToClear.push('gateway');
      if (!input.dns?.trim()) optsToClear.push('dns');
    }
    if (input.proto !== 'pppoe') {
      optsToClear.push('username', 'password');
    }
    for (const option of optsToClear) {
      await safeUbus(ubusCall, 'uci', 'delete', { config: 'network', section: sec, option });
    }
  } else {
    await ubusCall('uci', 'add', { config: 'network', type: 'interface', name: sec, values });
  }
  await ubusCall('uci', 'commit', { config: 'network' });
  await reloadNetwork(ubusCall, shExec);
  return { ok: true };
}

export async function deleteInterfaceConfig(
  ubusCall: UbusCaller,
  shExec: ShellExecutor,
  section: string,
): Promise<ActionResult> {
  if (!safeName(section) || section === 'loopback') {
    return { ok: false, error: 'Cannot delete this interface.' };
  }
  await ubusCall('uci', 'delete', { config: 'network', section });
  await ubusCall('uci', 'commit', { config: 'network' });
  await reloadNetwork(ubusCall, shExec);
  return { ok: true };
}

export async function saveStaticRoute(
  ubusCall: UbusCaller,
  shExec: ShellExecutor,
  input: StaticRouteInput,
): Promise<ActionResult> {
  if (!safeName(input.interface) || !input.target.trim()) {
    return { ok: false, error: 'Interface and target IP/network are required.' };
  }
  const values: Record<string, string> = {
    interface: input.interface.trim(),
    target: input.target.trim(),
  };
  if (input.netmask?.trim()) values.netmask = input.netmask.trim();
  if (input.gateway?.trim()) values.gateway = input.gateway.trim();
  if (input.metric?.trim()) values.metric = input.metric.trim();

  if (input.section && safeName(input.section)) {
    await ubusCall('uci', 'set', { config: 'network', section: input.section, values });
    for (const [opt, val] of [
      ['netmask', input.netmask],
      ['gateway', input.gateway],
      ['metric', input.metric],
    ] as const) {
      if (!val?.trim()) {
        await safeUbus(ubusCall, 'uci', 'delete', {
          config: 'network',
          section: input.section,
          option: opt,
        });
      }
    }
  } else {
    await ubusCall('uci', 'add', { config: 'network', type: 'route', values });
  }
  await ubusCall('uci', 'commit', { config: 'network' });
  await reloadNetwork(ubusCall, shExec);
  return { ok: true };
}

export async function deleteStaticRoute(
  ubusCall: UbusCaller,
  shExec: ShellExecutor,
  section: string,
): Promise<ActionResult> {
  if (!safeName(section)) return { ok: false, error: 'Invalid route section.' };
  await ubusCall('uci', 'delete', { config: 'network', section });
  await ubusCall('uci', 'commit', { config: 'network' });
  await reloadNetwork(ubusCall, shExec);
  return { ok: true };
}

export async function saveDnsDomain(
  ubusCall: UbusCaller,
  shExec: ShellExecutor,
  input: CustomDnsDomainInput,
): Promise<ActionResult> {
  if (!input.name.trim() || !input.ip.trim()) {
    return { ok: false, error: 'Domain hostname and IP address are required.' };
  }
  const values = { name: input.name.trim(), ip: input.ip.trim() };
  if (input.section && safeName(input.section)) {
    await ubusCall('uci', 'set', { config: 'dhcp', section: input.section, values });
  } else {
    await ubusCall('uci', 'add', { config: 'dhcp', type: 'domain', values });
  }
  await ubusCall('uci', 'commit', { config: 'dhcp' });
  await reloadDnsmasq(ubusCall, shExec);
  return { ok: true };
}

export async function deleteDnsDomain(
  ubusCall: UbusCaller,
  shExec: ShellExecutor,
  section: string,
): Promise<ActionResult> {
  if (!safeName(section)) return { ok: false, error: 'Invalid domain section.' };
  await ubusCall('uci', 'delete', { config: 'dhcp', section });
  await ubusCall('uci', 'commit', { config: 'dhcp' });
  await reloadDnsmasq(ubusCall, shExec);
  return { ok: true };
}

export async function collectStaticLeases(ubusCall: UbusCaller): Promise<StaticLeaseItem[]> {
  const dhcpUci = await safeUbus<{ values?: Record<string, Record<string, unknown>> }>(
    ubusCall,
    'uci',
    'get',
    { config: 'dhcp' },
  );
  const leases: StaticLeaseItem[] = [];
  for (const [section, obj] of Object.entries(dhcpUci?.values ?? {})) {
    if (!obj || obj['.type'] !== 'host') continue;
    const mac = asStrList(obj.mac)[0]?.toUpperCase() ?? '';
    const ip = asStr(obj.ip);
    if (!mac && !ip) continue;
    leases.push({
      section,
      name: asStr(obj.name, ip || mac),
      mac,
      ip,
      leasetime: asStr(obj.leasetime) || undefined,
    });
  }
  return leases.sort((a, b) => a.name.localeCompare(b.name));
}

export async function saveStaticLease(
  ubusCall: UbusCaller,
  shExec: ShellExecutor,
  input: StaticLeaseInput,
): Promise<ActionResult> {
  const mac = input.mac.trim().toUpperCase();
  const ip = input.ip.trim();
  if (!mac || !ip) return { ok: false, error: 'MAC and IPv4 address are required.' };

  const values: Record<string, string> = {
    name: input.name.trim() || ip,
    mac,
    ip,
  };
  if (input.leasetime?.trim()) values.leasetime = input.leasetime.trim();

  if (input.section && safeName(input.section)) {
    await ubusCall('uci', 'set', { config: 'dhcp', section: input.section, values });
    if (!input.leasetime?.trim()) {
      await safeUbus(ubusCall, 'uci', 'delete', {
        config: 'dhcp',
        section: input.section,
        option: 'leasetime',
      });
    }
  } else {
    await ubusCall('uci', 'add', { config: 'dhcp', type: 'host', values });
  }
  await ubusCall('uci', 'commit', { config: 'dhcp' });
  await reloadDnsmasq(ubusCall, shExec);
  return { ok: true };
}

export async function deleteStaticLease(
  ubusCall: UbusCaller,
  shExec: ShellExecutor,
  section: string,
): Promise<ActionResult> {
  if (!safeName(section)) return { ok: false, error: 'Invalid lease section.' };
  await ubusCall('uci', 'delete', { config: 'dhcp', section });
  await ubusCall('uci', 'commit', { config: 'dhcp' });
  await reloadDnsmasq(ubusCall, shExec);
  return { ok: true };
}

export async function kickWifiClient(
  ubusCall: UbusCaller,
  wifiDevice: string,
  mac: string,
): Promise<ActionResult> {
  if (!safeName(wifiDevice)) return { ok: false, error: 'Invalid wireless interface.' };
  await ubusCall(`hostapd.${wifiDevice}`, 'del_client', {
    addr: mac.toLowerCase(),
    reason: 5,
    deauth: true,
    ban_time: 3000,
  });
  return { ok: true };
}

export async function collectFirewall(ubusCall: UbusCaller): Promise<FirewallSnapshot> {
  const fwUci = await ubusCall<{ values?: Record<string, Record<string, unknown>> }>('uci', 'get', {
    config: 'firewall',
  });
  const redirects: FirewallRedirectItem[] = [];
  const rules: FirewallRuleItem[] = [];
  const zones: FirewallZoneItem[] = [];

  for (const [section, obj] of Object.entries(fwUci?.values ?? {})) {
    if (!obj || typeof obj !== 'object') continue;
    const type = asStr(obj['.type']);
    if (type === 'redirect') {
      redirects.push({
        section,
        name: asStr(obj.name, section),
        enabled: asEnabled(obj.enabled),
        src: asStr(obj.src, 'wan'),
        srcDport: asStr(obj.src_dport),
        dest: asStr(obj.dest, 'lan'),
        destIp: asStr(obj.dest_ip),
        destPort: asStr(obj.dest_port) || undefined,
        proto: asStr(obj.proto, 'tcp udp'),
      });
    } else if (type === 'rule') {
      const targetRaw = asStr(obj.target, 'ACCEPT').toUpperCase();
      const target =
        targetRaw === 'DROP' || targetRaw === 'REJECT' ? targetRaw : 'ACCEPT';
      rules.push({
        section,
        name: asStr(obj.name, section),
        enabled: asEnabled(obj.enabled),
        src: asStr(obj.src) || undefined,
        srcIp: asStrList(obj.src_ip).join(', ') || undefined,
        dest: asStr(obj.dest) || undefined,
        destIp: asStrList(obj.dest_ip).join(', ') || undefined,
        destPort: asStr(obj.dest_port) || undefined,
        proto: asStr(obj.proto) || undefined,
        target,
      });
    } else if (type === 'zone') {
      zones.push({
        section,
        name: asStr(obj.name, section),
        input: asStr(obj.input, 'DROP'),
        output: asStr(obj.output, 'ACCEPT'),
        forward: asStr(obj.forward, 'DROP'),
        masq: obj.masq === '1' || obj.masq === 1 || obj.masq === true,
        networks: asStrList(obj.network),
      });
    }
  }

  return { redirects, rules, zones };
}

export async function saveFirewallRedirect(
  ubusCall: UbusCaller,
  shExec: ShellExecutor,
  input: FirewallRedirectInput,
): Promise<ActionResult> {
  if (!input.name.trim() || !input.srcDport.trim() || !input.destIp.trim()) {
    return { ok: false, error: 'Name, external port, and internal destination IP are required.' };
  }
  const values: Record<string, string> = {
    name: input.name.trim(),
    enabled: input.enabled ? '1' : '0',
    target: 'DNAT',
    src: input.src.trim() || 'wan',
    src_dport: input.srcDport.trim(),
    dest: input.dest.trim() || 'lan',
    dest_ip: input.destIp.trim(),
    proto: input.proto.trim() || 'tcp',
  };
  if (input.destPort?.trim()) values.dest_port = input.destPort.trim();

  if (input.section && safeName(input.section)) {
    await ubusCall('uci', 'set', { config: 'firewall', section: input.section, values });
    if (!input.destPort?.trim()) {
      await safeUbus(ubusCall, 'uci', 'delete', {
        config: 'firewall',
        section: input.section,
        option: 'dest_port',
      });
    }
  } else {
    await ubusCall('uci', 'add', { config: 'firewall', type: 'redirect', values });
  }
  await ubusCall('uci', 'commit', { config: 'firewall' });
  await reloadFirewall(ubusCall, shExec);
  return { ok: true };
}

export async function deleteFirewallSection(
  ubusCall: UbusCaller,
  shExec: ShellExecutor,
  section: string,
): Promise<ActionResult> {
  if (!safeName(section)) return { ok: false, error: 'Invalid firewall section.' };
  await ubusCall('uci', 'delete', { config: 'firewall', section });
  await ubusCall('uci', 'commit', { config: 'firewall' });
  await reloadFirewall(ubusCall, shExec);
  return { ok: true };
}

export async function saveFirewallRule(
  ubusCall: UbusCaller,
  shExec: ShellExecutor,
  input: FirewallRuleInput,
): Promise<ActionResult> {
  if (!input.name.trim()) return { ok: false, error: 'Rule name is required.' };
  const values: Record<string, string> = {
    name: input.name.trim(),
    enabled: input.enabled ? '1' : '0',
    target: input.target,
  };
  if (input.src?.trim()) values.src = input.src.trim();
  if (input.srcIp?.trim()) values.src_ip = input.srcIp.trim();
  if (input.dest?.trim()) values.dest = input.dest.trim();
  if (input.destIp?.trim()) values.dest_ip = input.destIp.trim();
  if (input.destPort?.trim()) values.dest_port = input.destPort.trim();
  if (input.proto?.trim()) values.proto = input.proto.trim();

  if (input.section && safeName(input.section)) {
    await ubusCall('uci', 'set', { config: 'firewall', section: input.section, values });
    for (const [opt, val] of [
      ['src', input.src],
      ['src_ip', input.srcIp],
      ['dest', input.dest],
      ['dest_ip', input.destIp],
      ['dest_port', input.destPort],
      ['proto', input.proto],
    ] as const) {
      if (!val?.trim()) {
        await safeUbus(ubusCall, 'uci', 'delete', {
          config: 'firewall',
          section: input.section,
          option: opt,
        });
      }
    }
  } else {
    await ubusCall('uci', 'add', { config: 'firewall', type: 'rule', values });
  }
  await ubusCall('uci', 'commit', { config: 'firewall' });
  await reloadFirewall(ubusCall, shExec);
  return { ok: true };
}

export async function updateFirewallZone(
  ubusCall: UbusCaller,
  shExec: ShellExecutor,
  input: FirewallZoneUpdateInput,
): Promise<ActionResult> {
  if (!safeName(input.section)) return { ok: false, error: 'Invalid zone section.' };
  await ubusCall('uci', 'set', {
    config: 'firewall',
    section: input.section,
    values: {
      input: input.input,
      output: input.output,
      forward: input.forward,
      masq: input.masq ? '1' : '0',
    },
  });
  await ubusCall('uci', 'commit', { config: 'firewall' });
  await reloadFirewall(ubusCall, shExec);
  return { ok: true };
}
