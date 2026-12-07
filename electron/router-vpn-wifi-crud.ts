import type {
  ActionResult,
  WifiCreateInput,
  WifiRadioUpdateInput,
  WireGuardKeypair,
  WireGuardPeerInput,
  WireGuardTunnelInput,
} from '../src/shared/types';
import type { ShellExecutor, UbusCaller } from './router-collectors';

function safeName(val: string): boolean {
  return /^[a-zA-Z0-9_.-]+$/.test(val);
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

async function reloadWifi(ubusCall: UbusCaller, shExec: ShellExecutor): Promise<void> {
  try {
    await ubusCall('network.wireless', 'reconf', {});
  } catch {
    await shExec('wifi reload >/dev/null 2>&1 || true', 12000);
  }
}

async function reloadNetwork(ubusCall: UbusCaller, shExec: ShellExecutor): Promise<void> {
  try {
    await ubusCall('network', 'reload', {});
  } catch {
    await shExec('/etc/init.d/network reload >/dev/null 2>&1 || true', 10000);
  }
}

export async function createWifiNetwork(
  ubusCall: UbusCaller,
  shExec: ShellExecutor,
  input: WifiCreateInput,
): Promise<ActionResult> {
  if (!safeName(input.device) || !safeName(input.network)) {
    return { ok: false, error: 'Invalid radio device or target network.' };
  }
  if (!input.ssid.trim()) {
    return { ok: false, error: 'SSID cannot be empty.' };
  }
  const values: Record<string, string> = {
    device: input.device,
    network: input.network,
    mode: input.mode,
    ssid: input.ssid.trim(),
    encryption: input.encryption || 'psk2',
    hidden: input.hidden ? '1' : '0',
    disabled: input.disabled ? '1' : '0',
  };
  if (input.encryption !== 'none') {
    if (!input.key || input.key.length < 8) {
      return { ok: false, error: 'Wi-Fi passphrase must be at least 8 characters.' };
    }
    values.key = input.key;
  }

  await ubusCall('uci', 'add', { config: 'wireless', type: 'wifi-iface', values });
  await ubusCall('uci', 'commit', { config: 'wireless' });
  await reloadWifi(ubusCall, shExec);
  return { ok: true };
}

export async function deleteWifiNetwork(
  ubusCall: UbusCaller,
  shExec: ShellExecutor,
  section: string,
): Promise<ActionResult> {
  if (!safeName(section)) return { ok: false, error: 'Invalid wireless section.' };
  await ubusCall('uci', 'delete', { config: 'wireless', section });
  await ubusCall('uci', 'commit', { config: 'wireless' });
  await reloadWifi(ubusCall, shExec);
  return { ok: true };
}

export async function updateWifiRadio(
  ubusCall: UbusCaller,
  shExec: ShellExecutor,
  input: WifiRadioUpdateInput,
): Promise<ActionResult> {
  if (!safeName(input.section)) return { ok: false, error: 'Invalid radio section.' };
  const values: Record<string, string> = {
    channel: input.channel.trim() || 'auto',
    disabled: input.disabled ? '1' : '0',
  };
  if (input.htmode?.trim()) values.htmode = input.htmode.trim();
  if (input.country?.trim()) values.country = input.country.trim().toUpperCase();
  if (input.txpower?.trim()) values.txpower = input.txpower.trim();

  await ubusCall('uci', 'set', { config: 'wireless', section: input.section, values });
  for (const [opt, val] of [
    ['country', input.country],
    ['txpower', input.txpower],
  ] as const) {
    if (!val?.trim()) {
      await safeUbus(ubusCall, 'uci', 'delete', {
        config: 'wireless',
        section: input.section,
        option: opt,
      });
    }
  }
  await ubusCall('uci', 'commit', { config: 'wireless' });
  await reloadWifi(ubusCall, shExec);
  return { ok: true };
}

export async function generateWgKeypair(shExec: ShellExecutor): Promise<WireGuardKeypair> {
  const res = await shExec(
    'if ! command -v wg >/dev/null 2>&1; then exit 1; fi; priv=$(wg genkey) && pub=$(printf "%s" "$priv" | wg pubkey) && printf "%s\\n%s\\n" "$priv" "$pub"',
    8000,
  );
  const lines = res.stdout.trim().split(/\r?\n/);
  if (res.code !== 0 || lines.length < 2) {
    throw new Error(res.stderr.trim() || 'WireGuard tools (wg) are not installed on this router.');
  }
  return { privateKey: lines[0].trim(), publicKey: lines[1].trim() };
}

export async function createWgTunnel(
  ubusCall: UbusCaller,
  shExec: ShellExecutor,
  input: WireGuardTunnelInput,
): Promise<ActionResult> {
  const name = input.name.trim();
  if (!safeName(name)) {
    return { ok: false, error: 'Tunnel name must contain only letters, digits, _, ., or -.' };
  }
  let privKey = input.privateKey?.trim();
  if (!privKey) {
    const kp = await generateWgKeypair(shExec);
    privKey = kp.privateKey;
  }
  const addresses = input.addresses
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (addresses.length === 0) {
    return { ok: false, error: 'At least one WireGuard interface address (CIDR) is required.' };
  }

  const values: Record<string, unknown> = {
    proto: 'wireguard',
    private_key: privKey,
    addresses,
  };
  if (input.listenPort && input.listenPort > 0) values.listen_port = String(input.listenPort);
  if (input.mtu && input.mtu > 0) values.mtu = String(input.mtu);

  await ubusCall('uci', 'add', { config: 'network', type: 'interface', name, values });
  await ubusCall('uci', 'commit', { config: 'network' });
  await reloadNetwork(ubusCall, shExec);
  return { ok: true };
}

export async function deleteWgTunnel(
  ubusCall: UbusCaller,
  shExec: ShellExecutor,
  ifaceName: string,
): Promise<ActionResult> {
  if (!safeName(ifaceName)) return { ok: false, error: 'Invalid WireGuard interface name.' };
  const netUci = await safeUbus<{ values?: Record<string, Record<string, unknown>> }>(
    ubusCall,
    'uci',
    'get',
    { config: 'network' },
  );
  for (const [sec, obj] of Object.entries(netUci?.values ?? {})) {
    if (obj && obj['.type'] === `wireguard_${ifaceName}`) {
      await safeUbus(ubusCall, 'uci', 'delete', { config: 'network', section: sec });
    }
  }
  await ubusCall('uci', 'delete', { config: 'network', section: ifaceName });
  await ubusCall('uci', 'commit', { config: 'network' });
  await reloadNetwork(ubusCall, shExec);
  return { ok: true };
}

export async function saveWgPeer(
  ubusCall: UbusCaller,
  shExec: ShellExecutor,
  input: WireGuardPeerInput,
): Promise<ActionResult> {
  if (!safeName(input.interfaceName) || !input.publicKey.trim()) {
    return { ok: false, error: 'Interface name and peer public key are required.' };
  }
  const allowedIps = input.allowedIps
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (allowedIps.length === 0) {
    return { ok: false, error: 'Allowed IPs (e.g. 0.0.0.0/0 or 10.0.0.2/32) are required.' };
  }

  const values: Record<string, unknown> = {
    public_key: input.publicKey.trim(),
    allowed_ips: allowedIps,
    route_allowed_ips: input.routeAllowedIps ? '1' : '0',
  };
  if (input.description.trim()) values.description = input.description.trim();
  if (input.endpointHost?.trim()) values.endpoint_host = input.endpointHost.trim();
  if (input.endpointPort && input.endpointPort > 0) values.endpoint_port = String(input.endpointPort);
  if (input.persistentKeepalive !== undefined && input.persistentKeepalive >= 0) {
    values.persistent_keepalive = String(input.persistentKeepalive);
  }

  if (input.section && safeName(input.section)) {
    await ubusCall('uci', 'set', { config: 'network', section: input.section, values });
  } else {
    await ubusCall('uci', 'add', {
      config: 'network',
      type: `wireguard_${input.interfaceName}`,
      values,
    });
  }
  await ubusCall('uci', 'commit', { config: 'network' });
  await reloadNetwork(ubusCall, shExec);
  return { ok: true };
}

export async function deleteWgPeer(
  ubusCall: UbusCaller,
  shExec: ShellExecutor,
  section: string,
): Promise<ActionResult> {
  if (!safeName(section)) return { ok: false, error: 'Invalid peer section.' };
  await ubusCall('uci', 'delete', { config: 'network', section });
  await ubusCall('uci', 'commit', { config: 'network' });
  await reloadNetwork(ubusCall, shExec);
  return { ok: true };
}
