import { dialog } from 'electron';
import fs from 'node:fs';
import type {
  ActionResult,
  BackupDownloadResult,
  BackupRestoreResult,
  CommandExecResult,
  DiagToolType,
  InitServiceInfo,
  PackageManagerSnapshot,
  RouterUserInfo,
  RouterUserInput,
  RouterUserRole,
  ServiceActionType,
  SystemSettingsSnapshot,
  UciChangesSnapshot,
} from '../src/shared/types';
import type { ShellExecutor, UbusCaller } from './router-collectors';

function safeName(value: string): boolean {
  return /^[a-zA-Z0-9_.-]+$/.test(value);
}

/** Portable base64 encode/decode shell snippets for BusyBox builds lacking the base64 applet. */
const SH_B64_DEC =
  'if command -v base64 >/dev/null 2>&1; then base64 -d; elif command -v openssl >/dev/null 2>&1; then openssl base64 -d -A; else echo "NO_BASE64" >&2; exit 1; fi';
const SH_B64_ENC_FILE = (filePath: string): string =>
  `if command -v base64 >/dev/null 2>&1; then base64 ${filePath}; elif command -v openssl >/dev/null 2>&1; then openssl base64 -A < ${filePath}; else echo "NO_BASE64" >&2; exit 1; fi`;

const ROLE_ACL_FILE = '/usr/share/rpcd/acl.d/openbox-roles.json';

const ROLE_ACL_DEFINITION = {
  owrt_readonly: {
    description: 'OpenBox Read-Only Monitor',
    read: {
      ubus: {
        system: ['board', 'info'],
        'network.device': ['status'],
        'network.interface': ['dump'],
        'network.wireless': ['status'],
        iwinfo: ['assoclist', 'info'],
        'luci-rpc': ['getDHCPLeases'],
        luci: ['getMountPoints'],
        rc: ['list'],
      },
      uci: ['wireless', 'network', 'pbr', 'openvpn'],
    },
  },
  owrt_operator: {
    description: 'OpenBox Network & Wi-Fi Operator',
    read: {
      ubus: {
        system: ['board', 'info'],
        'network.device': ['status'],
        'network.interface': ['dump'],
        'network.wireless': ['status'],
        iwinfo: ['assoclist', 'info'],
        'luci-rpc': ['getDHCPLeases'],
        luci: ['getMountPoints'],
        rc: ['list'],
        ovpn_mgmt: ['status', 'get_profile'],
      },
      uci: ['wireless', 'network', 'pbr', 'openvpn'],
    },
    write: {
      ubus: {
        'network.interface.*': ['up', 'down'],
        'network.wireless': ['reconf'],
        rc: ['init'],
        ovpn_mgmt: ['save_user', 'toggle_user', 'delete_user', 'update_global_key'],
      },
      uci: ['wireless', 'pbr'],
    },
  },
};

export async function collectServices(ubusCall: UbusCaller): Promise<InitServiceInfo[]> {
  const rcList = await ubusCall<
    Record<string, { start?: number; enabled?: boolean; running?: boolean }>
  >('rc', 'list', {});
  return Object.entries(rcList)
    .map(([name, meta]) => ({
      name,
      startPriority: typeof meta?.start === 'number' ? meta.start : undefined,
      enabled: Boolean(meta?.enabled),
      running: Boolean(meta?.running),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function runServiceAction(
  ubusCall: UbusCaller,
  shExec: ShellExecutor,
  name: string,
  action: ServiceActionType,
): Promise<ActionResult> {
  if (!safeName(name)) {
    return { ok: false, error: 'Invalid service name.' };
  }
  try {
    await ubusCall('rc', 'init', { name, action });
    return { ok: true };
  } catch {
    const res = await shExec(`/etc/init.d/${name} ${action}`, 15000);
    if (res.code !== 0) {
      return { ok: false, error: res.stderr.trim() || `Service ${action} failed.` };
    }
    return { ok: true };
  }
}

function asStringArray(val: unknown): string[] {
  if (Array.isArray(val)) {
    return val.filter((v): v is string => typeof v === 'string');
  }
  if (typeof val === 'string' && val.trim()) {
    return [val.trim()];
  }
  return [];
}

function classifyUserRole(readGroups: string[], writeGroups: string[]): RouterUserRole {
  if (writeGroups.includes('*')) return 'admin';
  if (writeGroups.includes('owrt_operator')) return 'operator';
  if (readGroups.includes('owrt_readonly') && writeGroups.length === 0) return 'readonly';
  return 'custom';
}

export async function collectUsers(ubusCall: UbusCaller): Promise<RouterUserInfo[]> {
  const rpcdUci = await ubusCall<{ values?: Record<string, Record<string, unknown>> }>(
    'uci',
    'get',
    { config: 'rpcd' },
  );

  const users: RouterUserInfo[] = [];
  for (const [section, obj] of Object.entries(rpcdUci?.values ?? {})) {
    if (!obj || typeof obj !== 'object' || obj['.type'] !== 'login') continue;
    const username = typeof obj.username === 'string' ? obj.username : section;
    const readGroups = asStringArray(obj.read);
    const writeGroups = asStringArray(obj.write);
    users.push({
      section,
      username,
      role: classifyUserRole(readGroups, writeGroups),
      readGroups,
      writeGroups,
      isRoot: username === 'root',
    });
  }

  return users.sort((a, b) => {
    if (a.isRoot !== b.isRoot) return a.isRoot ? -1 : 1;
    return a.username.localeCompare(b.username);
  });
}

async function ensureRoleAclFile(shExec: ShellExecutor): Promise<void> {
  const aclB64 = Buffer.from(JSON.stringify(ROLE_ACL_DEFINITION, null, 2), 'utf8').toString('base64');
  const cmd = [
    'mkdir -p /usr/share/rpcd/acl.d',
    `printf '%s' '${aclB64}' | (${SH_B64_DEC}) > ${ROLE_ACL_FILE}`,
    `chmod 644 ${ROLE_ACL_FILE}`,
  ].join(' && ');
  const res = await shExec(cmd, 10000);
  if (res.code !== 0) {
    throw new Error(res.stderr.trim() || 'Failed to write RBAC ACL definitions.');
  }
}

async function hashPasswordOnRouter(shExec: ShellExecutor, password: string): Promise<string> {
  const pwB64 = Buffer.from(password, 'utf8').toString('base64');
  const cmd = [
    `pw=$(printf '%s' '${pwB64}' | (${SH_B64_DEC}))`,
    'if command -v openssl >/dev/null 2>&1; then printf "%s\\n" "$pw" | openssl passwd -5 -stdin; ' +
      'elif command -v uhttpd >/dev/null 2>&1; then uhttpd -m "$pw"; ' +
      'else echo "NO_HASHER" >&2; exit 1; fi',
  ].join('; ');
  const res = await shExec(cmd, 8000);
  const hash = res.stdout.trim().split(/\r?\n/)[0] ?? '';
  if (res.code !== 0 || !hash.startsWith('$')) {
    throw new Error('Router lacks openssl or uhttpd password hasher.');
  }
  return hash;
}

export async function saveRouterUser(
  ubusCall: UbusCaller,
  shExec: ShellExecutor,
  input: RouterUserInput,
): Promise<ActionResult> {
  const username = input.username.trim();
  if (!/^[a-zA-Z0-9_.-]{2,32}$/.test(username)) {
    return { ok: false, error: 'Username must be 2–32 characters (letters, digits, _, ., -).' };
  }
  if (username === 'root' && input.role !== 'admin') {
    return { ok: false, error: 'Root account must retain Full Admin role.' };
  }
  if (!input.section && (!input.password || input.password.length < 4)) {
    return { ok: false, error: 'New users require a password of at least 4 characters.' };
  }

  await ensureRoleAclFile(shExec);

  const values: Record<string, string | string[]> = {
    username,
    read:
      input.role === 'admin'
        ? ['*']
        : input.role === 'operator'
          ? ['owrt_operator']
          : ['owrt_readonly'],
    write:
      input.role === 'admin'
        ? ['*']
        : input.role === 'operator'
          ? ['owrt_operator']
          : [],
  };

  if (input.password && input.password.length > 0) {
    if (username === 'root') {
      return {
        ok: false,
        error: 'Change the root Linux password in Tools → Root Password or Terminal (passwd).',
      };
    }
    values.password = await hashPasswordOnRouter(shExec, input.password);
  }

  if (input.section) {
    if (!safeName(input.section)) {
      return { ok: false, error: 'Invalid user section.' };
    }
    await ubusCall('uci', 'set', { config: 'rpcd', section: input.section, values });
    if (input.role === 'readonly') {
      await ubusCall('uci', 'delete', {
        config: 'rpcd',
        section: input.section,
        option: 'write',
      }).catch(() => undefined);
    }
  } else {
    const cleanValues: Record<string, unknown> = {
      username,
      password: values.password,
      read: values.read,
    };
    if (Array.isArray(values.write) && values.write.length > 0) {
      cleanValues.write = values.write;
    }
    await ubusCall('uci', 'add', { config: 'rpcd', type: 'login', values: cleanValues });
  }

  await ubusCall('uci', 'commit', { config: 'rpcd' });
  await shExec('/etc/init.d/rpcd reload >/dev/null 2>&1 || /etc/init.d/rpcd restart >/dev/null 2>&1', 10000);
  return { ok: true };
}

export async function deleteRouterUser(
  ubusCall: UbusCaller,
  shExec: ShellExecutor,
  section: string,
): Promise<ActionResult> {
  if (!safeName(section)) {
    return { ok: false, error: 'Invalid user section.' };
  }
  const existing = await collectUsers(ubusCall);
  const target = existing.find((u) => u.section === section);
  if (target?.isRoot) {
    return { ok: false, error: 'Cannot delete the built-in root user.' };
  }
  await ubusCall('uci', 'delete', { config: 'rpcd', section });
  await ubusCall('uci', 'commit', { config: 'rpcd' });
  await shExec('/etc/init.d/rpcd reload >/dev/null 2>&1 || /etc/init.d/rpcd restart >/dev/null 2>&1', 10000);
  return { ok: true };
}

export async function collectLogs(shExec: ShellExecutor, lines = 250): Promise<string[]> {
  const safeLines = Math.min(Math.max(Number(lines) || 250, 20), 1000);
  const res = await shExec(
    `logread -l ${safeLines} 2>/dev/null || dmesg | tail -n ${safeLines}`,
    10000,
  );
  return res.stdout
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter(Boolean);
}

export async function execConsoleCommand(
  shExec: ShellExecutor,
  command: string,
): Promise<CommandExecResult> {
  const trimmed = command.trim();
  if (!trimmed) {
    return { ok: false, stdout: '', stderr: 'Command cannot be empty.', code: 1 };
  }
  const res = await shExec(trimmed, 15000);
  return { ok: res.code === 0, stdout: res.stdout, stderr: res.stderr, code: res.code };
}

export async function execDiagnostic(
  shExec: ShellExecutor,
  tool: DiagToolType,
  target: string,
  sourceInterface?: string,
): Promise<CommandExecResult> {
  const host = target.trim();
  if (!/^[a-zA-Z0-9][a-zA-Z0-9.:-]*$/.test(host)) {
    return { ok: false, stdout: '', stderr: 'Invalid target hostname or IP.', code: 1 };
  }
  const iface = sourceInterface?.trim();
  if (iface && (!safeName(iface) || iface.startsWith('-'))) {
    return { ok: false, stdout: '', stderr: 'Invalid interface name.', code: 1 };
  }

  let cmd: string;
  if (tool === 'ping') {
    cmd = `ping ${iface ? `-I ${iface} ` : ''}-c 4 -W 2 ${host}`;
  } else if (tool === 'traceroute') {
    cmd = `traceroute ${iface ? `-i ${iface} ` : ''}-m 15 -w 2 ${host}`;
  } else {
    cmd = `nslookup ${host} 127.0.0.1`;
  }

  const res = await shExec(cmd, 20000);
  return { ok: res.code === 0, stdout: res.stdout, stderr: res.stderr, code: res.code };
}

export async function createBackupArchive(
  shExec: ShellExecutor,
  hostname: string,
): Promise<BackupDownloadResult> {
  const stamp = new Date().toISOString().slice(0, 10);
  const defaultName = `${hostname.replace(/[^a-zA-Z0-9._-]/g, '_') || 'openwrt'}-backup-${stamp}.tar.gz`;
  const savePick = await dialog.showSaveDialog({
    title: 'Save OpenWrt Configuration Backup',
    defaultPath: defaultName,
    filters: [{ name: 'OpenWrt Backup Archive', extensions: ['tar.gz', 'gz'] }],
  });
  if (savePick.canceled || !savePick.filePath) {
    return { ok: false, canceled: true };
  }

  const res = await shExec(
    'sysupgrade -b /tmp/owrt-desktop-backup.tar.gz >/dev/null 2>&1 && ' +
      `(${SH_B64_ENC_FILE('/tmp/owrt-desktop-backup.tar.gz')}) && rm -f /tmp/owrt-desktop-backup.tar.gz`,
    20000,
  );
  if (res.code !== 0 || !res.stdout.trim()) {
    return { ok: false, error: res.stderr.trim() || 'Failed to generate backup archive.' };
  }

  const b64Clean = res.stdout.replace(/\s+/g, '');
  const buffer = Buffer.from(b64Clean, 'base64');
  fs.writeFileSync(savePick.filePath, buffer);
  return { ok: true, savedPath: savePick.filePath, sizeBytes: buffer.length };
}

export async function restoreBackupArchive(shExec: ShellExecutor): Promise<BackupRestoreResult> {
  const openPick = await dialog.showOpenDialog({
    title: 'Select OpenWrt Backup Archive to Restore',
    properties: ['openFile'],
    filters: [{ name: 'OpenWrt Backup Archive', extensions: ['tar.gz', 'gz'] }],
  });
  if (openPick.canceled || openPick.filePaths.length === 0) {
    return { ok: false, canceled: true };
  }

  const filePath = openPick.filePaths[0];
  let buffer: Buffer;
  try {
    buffer = fs.readFileSync(filePath);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to read backup file.' };
  }

  if (buffer.length === 0) {
    return { ok: false, error: 'Selected backup archive is empty.' };
  }
  if (buffer.length > 5 * 1024 * 1024) {
    return { ok: false, error: 'Backup archive exceeds the 5 MB safety limit.' };
  }

  const b64 = buffer.toString('base64');
  const chunkSize = 32 * 1024;
  const initRes = await shExec('rm -f /tmp/openbox-restore.b64 /tmp/openbox-restore.tar.gz', 8000);
  if (initRes.code !== 0) {
    return { ok: false, error: initRes.stderr.trim() || 'Failed to prepare temp files on router.' };
  }

  for (let offset = 0; offset < b64.length; offset += chunkSize) {
    const chunk = b64.slice(offset, offset + chunkSize);
    const writeRes = await shExec(`printf '%s' '${chunk}' >> /tmp/openbox-restore.b64`, 15000);
    if (writeRes.code !== 0) {
      await shExec('rm -f /tmp/openbox-restore.b64 /tmp/openbox-restore.tar.gz', 5000);
      return { ok: false, error: writeRes.stderr.trim() || 'Failed while uploading backup chunk.' };
    }
  }

  const applyCmd = [
    `(${SH_B64_DEC}) < /tmp/openbox-restore.b64 > /tmp/openbox-restore.tar.gz`,
    'tar -tzf /tmp/openbox-restore.tar.gz >/dev/null 2>&1',
    'sysupgrade -r /tmp/openbox-restore.tar.gz',
  ].join(' && ');
  const applyRes = await shExec(applyCmd, 30000);
  await shExec('rm -f /tmp/openbox-restore.b64 /tmp/openbox-restore.tar.gz', 5000);

  if (applyRes.code !== 0) {
    return {
      ok: false,
      error:
        applyRes.stderr.trim() ||
        'Backup validation or restore failed. Confirm the file is a valid OpenWrt .tar.gz archive.',
    };
  }
  return { ok: true, restoredPath: filePath, sizeBytes: buffer.length };
}

export async function collectUciChanges(shExec: ShellExecutor): Promise<UciChangesSnapshot> {
  const res = await shExec('uci changes 2>/dev/null || true', 8000);
  const lines = res.stdout
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter(Boolean);
  const configSet = new Set<string>();
  for (const line of lines) {
    const match = /^[-+]?\s*([a-zA-Z0-9_-]+)\./.exec(line);
    if (match) configSet.add(match[1]);
  }
  return {
    raw: lines.join('\n'),
    lines,
    configs: Array.from(configSet).sort(),
  };
}

export async function revertUciChanges(
  shExec: ShellExecutor,
  config?: string,
): Promise<ActionResult> {
  if (config) {
    if (!safeName(config) || config.startsWith('-')) {
      return { ok: false, error: 'Invalid UCI config name.' };
    }
    const res = await shExec(`uci revert '${config}'`, 8000);
    return res.code === 0
      ? { ok: true }
      : { ok: false, error: res.stderr.trim() || `Failed to revert ${config}.` };
  }
  const snap = await collectUciChanges(shExec);
  if (snap.configs.length === 0) {
    return { ok: true };
  }
  for (const cfg of snap.configs) {
    if (!safeName(cfg) || cfg.startsWith('-')) continue;
    const res = await shExec(`uci revert '${cfg}'`, 8000);
    if (res.code !== 0) {
      return { ok: false, error: res.stderr.trim() || `Failed to revert ${cfg}.` };
    }
  }
  return { ok: true };
}

export async function rebootRouter(ubusCall: UbusCaller, shExec: ShellExecutor): Promise<ActionResult> {
  try {
    await ubusCall('system', 'reboot', {});
    return { ok: true };
  } catch {
    const res = await shExec('reboot >/dev/null 2>&1 &', 5000);
    return res.code === 0
      ? { ok: true }
      : { ok: false, error: res.stderr.trim() || 'Reboot command failed.' };
  }
}

export async function collectPackages(shExec: ShellExecutor): Promise<PackageManagerSnapshot> {
  const probe = await shExec(
    'if command -v apk >/dev/null 2>&1; then echo "MGR:apk"; apk info -v 2>/dev/null; ' +
      'elif command -v opkg >/dev/null 2>&1; then echo "MGR:opkg"; opkg list-installed 2>/dev/null; ' +
      'else echo "MGR:none"; fi',
    12000,
  );
  const lines = probe.stdout.split(/\r?\n/).filter(Boolean);
  const first = lines[0] ?? 'MGR:none';
  const manager = first.startsWith('MGR:apk')
    ? 'apk'
    : first.startsWith('MGR:opkg')
      ? 'opkg'
      : 'none';

  const installed: Array<{ name: string; version: string }> = [];
  for (const line of lines.slice(1)) {
    if (manager === 'opkg') {
      const idx = line.indexOf(' - ');
      if (idx > 0) {
        installed.push({ name: line.slice(0, idx).trim(), version: line.slice(idx + 3).trim() });
      }
    } else if (manager === 'apk') {
      const match = /^(.+?)-(\d.*)$/.exec(line.trim());
      if (match) {
        installed.push({ name: match[1], version: match[2] });
      } else {
        installed.push({ name: line.trim(), version: '' });
      }
    }
  }
  installed.sort((a, b) => a.name.localeCompare(b.name));
  return { manager, installed };
}

export async function runPackageAction(
  shExec: ShellExecutor,
  action: 'update' | 'install' | 'remove',
  pkgName?: string,
): Promise<CommandExecResult> {
  const pkg = pkgName?.trim() ?? '';
  if (action !== 'update' && (!/^[a-zA-Z0-9][a-zA-Z0-9_.+-]*$/.test(pkg))) {
    return { ok: false, stdout: '', stderr: 'Invalid package name.', code: 1 };
  }

  let cmd = '';
  if (action === 'update') {
    cmd = 'if command -v apk >/dev/null 2>&1; then apk update; else opkg update; fi';
  } else if (action === 'install') {
    cmd = `if command -v apk >/dev/null 2>&1; then apk add ${pkg}; else opkg install ${pkg}; fi`;
  } else {
    cmd = `if command -v apk >/dev/null 2>&1; then apk del ${pkg}; else opkg remove ${pkg}; fi`;
  }

  const res = await shExec(cmd, 30000);
  return { ok: res.code === 0, stdout: res.stdout, stderr: res.stderr, code: res.code };
}

export async function collectSystemSettings(
  ubusCall: UbusCaller,
  shExec: ShellExecutor,
): Promise<SystemSettingsSnapshot> {
  const [sysUci, cronRes, rcLocalRes] = await Promise.all([
    ubusCall<{ values?: Record<string, Record<string, unknown>> }>('uci', 'get', {
      config: 'system',
    }).catch(() => ({ values: {} as Record<string, Record<string, unknown>> })),
    shExec('cat /etc/crontabs/root 2>/dev/null || true', 6000),
    shExec('cat /etc/rc.local 2>/dev/null || true', 6000),
  ]);

  let hostname = 'OpenWrt';
  let zonename = 'UTC';
  let timezone = 'UTC';
  for (const obj of Object.values(sysUci?.values ?? {})) {
    if (obj && obj['.type'] === 'system') {
      if (typeof obj.hostname === 'string' && obj.hostname) hostname = obj.hostname;
      if (typeof obj.zonename === 'string' && obj.zonename) zonename = obj.zonename;
      if (typeof obj.timezone === 'string' && obj.timezone) timezone = obj.timezone;
      break;
    }
  }
  return {
    hostname,
    zonename,
    timezone,
    crontab: cronRes.stdout,
    rcLocal: rcLocalRes.stdout,
  };
}

export async function saveSystemSettings(
  ubusCall: UbusCaller,
  shExec: ShellExecutor,
  hostname: string,
  zonename: string,
): Promise<ActionResult> {
  const cleanHost = hostname.trim();
  if (!/^[a-zA-Z0-9.-]{1,63}$/.test(cleanHost)) {
    return { ok: false, error: 'Invalid hostname (use letters, digits, hyphens).' };
  }
  const sysUci = await ubusCall<{ values?: Record<string, Record<string, unknown>> }>('uci', 'get', {
    config: 'system',
  });
  let sysSection: string | undefined;
  for (const [sec, obj] of Object.entries(sysUci?.values ?? {})) {
    if (obj && obj['.type'] === 'system') {
      sysSection = sec;
      break;
    }
  }
  if (!sysSection) return { ok: false, error: 'System UCI section not found.' };

  await ubusCall('uci', 'set', {
    config: 'system',
    section: sysSection,
    values: { hostname: cleanHost, zonename: zonename.trim() || 'UTC' },
  });
  await ubusCall('uci', 'commit', { config: 'system' });
  await shExec('/etc/init.d/system reload >/dev/null 2>&1 || true', 8000);
  return { ok: true };
}

export async function changeRootPassword(
  shExec: ShellExecutor,
  newPassword: string,
): Promise<ActionResult> {
  if (!newPassword || newPassword.length < 4) {
    return { ok: false, error: 'Password must be at least 4 characters.' };
  }
  const pwB64 = Buffer.from(newPassword, 'utf8').toString('base64');
  const cmd = `pw=$(printf '%s' '${pwB64}' | (${SH_B64_DEC})); printf '%s\\n%s\\n' "$pw" "$pw" | passwd root >/dev/null 2>&1`;
  const res = await shExec(cmd, 8000);
  return res.code === 0
    ? { ok: true }
    : { ok: false, error: res.stderr.trim() || 'Failed to change root password.' };
}

export async function saveCrontab(shExec: ShellExecutor, content: string): Promise<ActionResult> {
  const normalized = content.replace(/\r\n/g, '\n');
  const b64 = Buffer.from(normalized.endsWith('\n') || !normalized ? normalized : `${normalized}\n`, 'utf8').toString('base64');
  const res = await shExec(
    `mkdir -p /etc/crontabs && printf '%s' '${b64}' | (${SH_B64_DEC}) > /etc/crontabs/root && /etc/init.d/cron enable >/dev/null 2>&1; /etc/init.d/cron restart >/dev/null 2>&1`,
    10000,
  );
  return res.code === 0
    ? { ok: true }
    : { ok: false, error: res.stderr.trim() || 'Failed to save crontab.' };
}

export async function saveStartupScript(
  shExec: ShellExecutor,
  content: string,
): Promise<ActionResult> {
  const normalized = content.replace(/\r\n/g, '\n');
  const finalContent =
    normalized.endsWith('\n') || !normalized ? normalized : `${normalized}\n`;
  const b64 = Buffer.from(finalContent, 'utf8').toString('base64');
  const res = await shExec(
    `printf '%s' '${b64}' | (${SH_B64_DEC}) > /etc/rc.local && chmod 755 /etc/rc.local`,
    10000,
  );
  return res.code === 0
    ? { ok: true }
    : { ok: false, error: res.stderr.trim() || 'Failed to save /etc/rc.local.' };
}

export async function wakeOnLan(
  shExec: ShellExecutor,
  mac: string,
  iface = 'br-lan',
): Promise<ActionResult> {
  const cleanMac = mac.trim().toUpperCase();
  if (!/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(cleanMac)) {
    return { ok: false, error: 'Invalid MAC address format (expected AA:BB:CC:DD:EE:FF).' };
  }
  const cleanIface = iface.trim() || 'br-lan';
  if (!safeName(cleanIface) || cleanIface.startsWith('-')) {
    return { ok: false, error: 'Invalid LAN interface name.' };
  }
  const cmd =
    `if command -v etherwake >/dev/null 2>&1; then etherwake -D -i '${cleanIface}' '${cleanMac}' >/dev/null 2>&1 || etherwake '${cleanMac}' >/dev/null 2>&1; ` +
    `elif command -v wol >/dev/null 2>&1; then wol '${cleanMac}' >/dev/null 2>&1; ` +
    'else echo "NO_WOL_TOOL" >&2; exit 127; fi';
  const res = await shExec(cmd, 8000);
  if (res.code === 127 || res.stderr.includes('NO_WOL_TOOL')) {
    return {
      ok: false,
      error: 'Install "etherwake" or "wol" in Tools → Packages to send Wake-on-LAN magic packets.',
    };
  }
  return res.code === 0
    ? { ok: true }
    : { ok: false, error: res.stderr.trim() || 'Wake-on-LAN command failed.' };
}
