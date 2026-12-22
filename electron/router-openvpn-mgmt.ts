import { dialog } from 'electron';
import fs from 'node:fs';
import type {
  ActionResult,
  OpenVpnGlobalKeyResult,
  OpenVpnMgmtSnapshot,
  OpenVpnProfileDownloadResult,
} from '../src/shared/types';
import type { ShellExecutor, UbusCaller } from './router-collectors';

function safeUsername(value: string): boolean {
  return /^[A-Za-z0-9._-]{1,32}$/.test(value);
}

function safeProfileName(value: string): boolean {
  return /^[A-Za-z0-9._-]+\.ovpn$/.test(value);
}

export async function collectOpenVpnMgmt(
  ubusCall: UbusCaller,
  shExec: ShellExecutor,
): Promise<OpenVpnMgmtSnapshot> {
  try {
    const res = await ubusCall<OpenVpnMgmtSnapshot & { ok?: boolean; error?: string }>(
      'ovpn_mgmt',
      'status',
      {},
    );
    if (res && typeof res.configured === 'boolean') {
      return {
        configured: res.configured,
        globalCertCn: res.globalCertCn || undefined,
        hasGlobalRawKey: Boolean(res.hasGlobalRawKey),
        hasEncryptedKey: Boolean(res.hasEncryptedKey),
        users: Array.isArray(res.users) ? res.users : [],
        profiles: Array.isArray(res.profiles) ? res.profiles : [],
      };
    }
  } catch {
    // Fallback to shExec below when rpcd ovpn_mgmt is not installed on this router
  }

  const probe = await shExec(
    'if [ -x /usr/bin/ovpn-mgmt-ctl ]; then /usr/bin/ovpn-mgmt-ctl status; exit 0; fi; ' +
      'CN=""; if [ -f /etc/openvpn/pki/client_shared.crt ]; then CN=$(openssl x509 -subject -noout -in /etc/openvpn/pki/client_shared.crt 2>/dev/null | sed -n "s/.*CN[[:space:]]*=[[:space:]]*\\([^,/]*\\).*/\\1/p" | head -n 1); fi; ' +
      'echo "CN:$CN"; ' +
      '[ -f /etc/openvpn/pki/client_global.key ] && echo "RAW:1" || echo "RAW:0"; ' +
      '[ -f /etc/openvpn/pki/client_shared_enc.key ] && echo "ENC:1" || echo "ENC:0"; ' +
      '[ -f /etc/openvpn/auth-user.sh ] && [ -f /etc/openvpn/users.db ] && echo "CFG:1" || echo "CFG:0"; ' +
      'if [ -f /etc/openvpn/users.db ]; then awk -F: \'$1!=""{printf "USR:%s:%s\\n",$1,($2=="1"?"1":"0")}\' /etc/openvpn/users.db; fi; ' +
      'if [ -d /etc/openvpn/clients ]; then for f in /etc/openvpn/clients/*.ovpn; do [ -f "$f" ] && printf "OVPN:%s:%s\\n" "$(basename "$f")" "$(wc -c < "$f" | tr -d " ")"; done; fi',
    10000,
  );

  const trimmed = probe.stdout.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as OpenVpnMgmtSnapshot;
      return {
        configured: Boolean(parsed.configured),
        globalCertCn: parsed.globalCertCn || undefined,
        hasGlobalRawKey: Boolean(parsed.hasGlobalRawKey),
        hasEncryptedKey: Boolean(parsed.hasEncryptedKey),
        users: Array.isArray(parsed.users) ? parsed.users : [],
        profiles: Array.isArray(parsed.profiles) ? parsed.profiles : [],
      };
    } catch {
      throw new Error('Malformed JSON response from router ovpn-mgmt-ctl status.');
    }
  }

  let configured = false;
  let globalCertCn: string | undefined;
  let hasGlobalRawKey = false;
  let hasEncryptedKey = false;
  const users: Array<{ username: string; enabled: boolean }> = [];
  const profiles: Array<{ name: string; sizeBytes: number }> = [];

  for (const line of trimmed.split(/\r?\n/)) {
    if (line.startsWith('CN:')) globalCertCn = line.slice(3).trim() || undefined;
    else if (line === 'RAW:1') hasGlobalRawKey = true;
    else if (line === 'ENC:1') hasEncryptedKey = true;
    else if (line === 'CFG:1') configured = true;
    else if (line.startsWith('USR:')) {
      const [, username, en] = line.split(':');
      if (username) users.push({ username, enabled: en === '1' });
    } else if (line.startsWith('OVPN:')) {
      const [, name, sz] = line.split(':');
      if (name) profiles.push({ name, sizeBytes: Number(sz) || 0 });
    }
  }

  return { configured, globalCertCn, hasGlobalRawKey, hasEncryptedKey, users, profiles };
}

export async function saveOpenVpnUser(
  ubusCall: UbusCaller,
  shExec: ShellExecutor,
  username: string,
  password: string,
  isNew: boolean,
): Promise<ActionResult> {
  const cleanUser = username.trim();
  if (!safeUsername(cleanUser)) {
    return { ok: false, error: 'Username must be 1–32 chars (A-Z, a-z, 0-9, ., _, -).' };
  }
  if (!password) {
    return { ok: false, error: 'Password cannot be empty.' };
  }

  const pwB64 = Buffer.from(password, 'utf8').toString('base64');
  try {
    const res = await ubusCall<{ ok?: boolean; error?: string }>('ovpn_mgmt', 'save_user', {
      username: cleanUser,
      password_b64: pwB64,
      is_new: isNew ? '1' : '0',
    });
    if (res && typeof res.ok === 'boolean') {
      return res.ok ? { ok: true } : { ok: false, error: res.error || 'Failed to save user.' };
    }
  } catch {
    // Fallback to shExec below
  }

  const res = await shExec(
    `printf '%s' '${pwB64}' | openssl base64 -d -A | /usr/bin/ovpn-mgmt-ctl save-user '${cleanUser}' '${isNew ? '1' : '0'}'`,
    10000,
  );
  if (res.code !== 0) {
    return { ok: false, error: res.stderr.trim() || 'Failed to save OpenVPN user.' };
  }
  const out = res.stdout.trim();
  if (out.startsWith('{')) {
    try {
      const parsed = JSON.parse(out) as { ok?: boolean; error?: string };
      return parsed.ok ? { ok: true } : { ok: false, error: parsed.error || 'Failed to save user.' };
    } catch {
      return { ok: false, error: 'Malformed JSON response from router ovpn-mgmt-ctl.' };
    }
  }
  return { ok: true };
}

export async function toggleOpenVpnUser(
  ubusCall: UbusCaller,
  shExec: ShellExecutor,
  username: string,
  enabled: boolean,
): Promise<ActionResult> {
  const cleanUser = username.trim();
  if (!safeUsername(cleanUser)) {
    return { ok: false, error: 'Invalid username.' };
  }
  try {
    const res = await ubusCall<{ ok?: boolean; error?: string }>('ovpn_mgmt', 'toggle_user', {
      username: cleanUser,
      enabled: enabled ? '1' : '0',
    });
    if (res && typeof res.ok === 'boolean') {
      return res.ok ? { ok: true } : { ok: false, error: res.error || 'Toggle failed.' };
    }
  } catch {
    // Fallback to shExec below
  }

  const res = await shExec(
    `/usr/bin/ovpn-mgmt-ctl toggle-user '${cleanUser}' '${enabled ? '1' : '0'}'`,
    8000,
  );
  if (res.code !== 0) {
    return { ok: false, error: res.stderr.trim() || 'Failed to update user.' };
  }
  return { ok: true };
}

export async function deleteOpenVpnUser(
  ubusCall: UbusCaller,
  shExec: ShellExecutor,
  username: string,
): Promise<ActionResult> {
  const cleanUser = username.trim();
  if (!safeUsername(cleanUser)) {
    return { ok: false, error: 'Invalid username.' };
  }
  try {
    const res = await ubusCall<{ ok?: boolean; error?: string }>('ovpn_mgmt', 'delete_user', {
      username: cleanUser,
    });
    if (res && typeof res.ok === 'boolean') {
      return res.ok ? { ok: true } : { ok: false, error: res.error || 'Delete failed.' };
    }
  } catch {
    // Fallback to shExec below
  }

  const res = await shExec(`/usr/bin/ovpn-mgmt-ctl delete-user '${cleanUser}'`, 8000);
  if (res.code !== 0) {
    return { ok: false, error: res.stderr.trim() || 'Failed to delete user.' };
  }
  return { ok: true };
}

export async function updateOpenVpnGlobalKey(
  ubusCall: UbusCaller,
  shExec: ShellExecutor,
  newPkp: string,
  rotateKey: boolean,
): Promise<OpenVpnGlobalKeyResult> {
  if (newPkp.length < 4) {
    return { ok: false, error: 'Global Private Key Password must be at least 4 characters.' };
  }
  const pkpB64 = Buffer.from(newPkp, 'utf8').toString('base64');
  try {
    const res = await ubusCall<OpenVpnGlobalKeyResult>('ovpn_mgmt', 'update_global_key', {
      pkp_b64: pkpB64,
      rotate: rotateKey ? '1' : '0',
    });
    if (res && typeof res.ok === 'boolean') {
      return res;
    }
  } catch {
    // Fallback to shExec below
  }

  const res = await shExec(
    `printf '%s' '${pkpB64}' | openssl base64 -d -A | /usr/bin/ovpn-mgmt-ctl update-global-key '${rotateKey ? '1' : '0'}'`,
    20000,
  );
  if (res.code !== 0) {
    return { ok: false, error: res.stderr.trim() || 'Failed to update Global Private Key.' };
  }
  const out = res.stdout.trim();
  if (out.startsWith('{')) {
    try {
      return JSON.parse(out) as OpenVpnGlobalKeyResult;
    } catch {
      return { ok: false, error: 'Malformed JSON response from router ovpn-mgmt-ctl.' };
    }
  }
  return { ok: true };
}

export async function downloadOpenVpnProfile(
  ubusCall: UbusCaller,
  shExec: ShellExecutor,
  profileName: string,
): Promise<OpenVpnProfileDownloadResult> {
  if (!safeProfileName(profileName)) {
    return { ok: false, error: 'Invalid .ovpn profile filename.' };
  }

  const savePick = await dialog.showSaveDialog({
    title: 'Save OpenVPN Client Profile',
    defaultPath: profileName,
    filters: [{ name: 'OpenVPN Profile', extensions: ['ovpn'] }],
  });
  if (savePick.canceled || !savePick.filePath) {
    return { ok: false, canceled: true };
  }

  let contentB64 = '';
  try {
    const res = await ubusCall<{ ok?: boolean; content_b64?: string; error?: string }>(
      'ovpn_mgmt',
      'get_profile',
      { name: profileName },
    );
    if (res?.ok && res.content_b64) {
      contentB64 = res.content_b64;
    } else if (res && res.ok === false) {
      return { ok: false, error: res.error || 'Failed to read .ovpn profile.' };
    }
  } catch {
    // Fallback to shExec below
  }

  if (!contentB64) {
    const res = await shExec(
      `openssl base64 -A < '/etc/openvpn/clients/${profileName}'`,
      10000,
    );
    if (res.code !== 0 || !res.stdout.trim()) {
      return { ok: false, error: res.stderr.trim() || 'Failed to read .ovpn profile.' };
    }
    contentB64 = res.stdout.replace(/\s+/g, '');
  }

  const buffer = Buffer.from(contentB64, 'base64');
  fs.writeFileSync(savePick.filePath, buffer);
  return { ok: true, savedPath: savePick.filePath, sizeBytes: buffer.length };
}
