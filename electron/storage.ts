import { app, dialog, safeStorage } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AuthType,
  ProfilesTransferResult,
  RouterProfile,
  RouterProfileInput,
  SaveProfileResult,
  TransportMode,
} from '../src/shared/types';

interface StoredProfile {
  id: string;
  name: string;
  transport?: TransportMode;
  host: string;
  port: number;
  useHttps?: boolean;
  allowSelfSigned?: boolean;
  username: string;
  authType: AuthType;
  privateKeyPath?: string;
  tagColor?: RouterProfile['tagColor'];
  lastConnectedAt?: string;
  encryptedSecret?: string;
}

export interface ParsedConnectTarget {
  host: string;
  port: number;
  useHttps?: boolean;
}

export function parseConnectTarget(
  rawHost: string,
  transport: TransportMode,
  explicitPort?: number,
  explicitHttps?: boolean,
): ParsedConnectTarget {
  let text = rawHost.trim();
  let useHttps = explicitHttps;

  if (/^https:\/\//i.test(text)) {
    useHttps = true;
    text = text.replace(/^https:\/\//i, '');
  } else if (/^http:\/\//i.test(text)) {
    useHttps = false;
    text = text.replace(/^http:\/\//i, '');
  }

  // Strip trailing path/slash if pasted from browser URL
  const slashIdx = text.indexOf('/');
  if (slashIdx >= 0) {
    text = text.slice(0, slashIdx);
  }

  let host = text;
  let parsedPort: number | undefined;

  // Handle [ipv6]:port or host:port
  const bracketMatch = /^\[([^\]]+)\](?::(\d+))?$/.exec(text);
  if (bracketMatch) {
    host = bracketMatch[1];
    if (bracketMatch[2]) {
      parsedPort = Number(bracketMatch[2]);
    }
  } else {
    const colonCount = (text.match(/:/g) || []).length;
    if (colonCount === 1) {
      const idx = text.lastIndexOf(':');
      const maybePort = Number(text.slice(idx + 1));
      if (Number.isInteger(maybePort) && maybePort >= 1 && maybePort <= 65535) {
        host = text.slice(0, idx);
        parsedPort = maybePort;
      }
    }
  }

  let port =
    parsedPort ??
    (explicitPort && Number.isInteger(explicitPort) && explicitPort >= 1 && explicitPort <= 65535
      ? explicitPort
      : undefined);

  if (transport === 'ssh') {
    port = port ?? 22;
    return { host, port, useHttps: undefined };
  }

  if (useHttps === undefined && port !== undefined) {
    if (port === 443 || port === 8443) {
      useHttps = true;
    } else if (port === 80) {
      useHttps = false;
    }
  }

  port = port ?? (useHttps === true ? 443 : 80);
  return { host, port, useHttps };
}

function getProfilesFilePath(): string {
  const currentPath = path.join(app.getPath('userData'), 'profiles.json');
  if (!fs.existsSync(currentPath)) {
    const appDataDir = app.getPath('appData');
    for (const legacyDir of ['openwrt-desktop', 'OpenWrt Desktop']) {
      const legacyPath = path.join(appDataDir, legacyDir, 'profiles.json');
      if (fs.existsSync(legacyPath)) {
        try {
          fs.mkdirSync(path.dirname(currentPath), { recursive: true });
          fs.copyFileSync(legacyPath, currentPath);
          break;
        } catch {
          // Ignore migration failure and fall back to fresh profiles.json
        }
      }
    }
  }
  return currentPath;
}

function readStoredProfiles(): StoredProfile[] {
  const filePath = getProfilesFilePath();
  if (!fs.existsSync(filePath)) {
    return [];
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredProfile[]) : [];
  } catch {
    return [];
  }
}

function writeStoredProfiles(profiles: StoredProfile[]): void {
  const filePath = getProfilesFilePath();
  const dir = path.dirname(filePath);
  const tmpPath = `${filePath}.tmp`;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(tmpPath, JSON.stringify(profiles, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

const SECRET_STORE_HINT =
  process.platform === 'linux'
    ? ' On Linux install and unlock a keyring (gnome-keyring or KWallet, e.g. "sudo apt install gnome-keyring"), then restart OpenBox.'
    : '';

function encryptSecret(secret: string): string {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error(
      `OS-level secret encryption is unavailable; refusing to store plaintext credentials.${SECRET_STORE_HINT}`,
    );
  }
  return safeStorage.encryptString(secret).toString('base64');
}

function decryptSecret(encryptedBase64?: string): string | undefined {
  if (!encryptedBase64) {
    return undefined;
  }
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error(`OS-level secret encryption is unavailable; cannot decrypt credentials.${SECRET_STORE_HINT}`);
  }
  return safeStorage.decryptString(Buffer.from(encryptedBase64, 'base64'));
}

function inferTransport(stored: StoredProfile): TransportMode {
  if (stored.transport === 'ubus' || stored.transport === 'ssh') {
    return stored.transport;
  }
  // Backward compatibility with Phase 1 SSH-only saved profiles
  return stored.authType === 'key' || stored.port === 22 ? 'ssh' : 'ubus';
}

function toPublicProfile(stored: StoredProfile): RouterProfile {
  const transport = inferTransport(stored);
  return {
    id: stored.id,
    name: stored.name,
    transport,
    host: stored.host,
    port: stored.port,
    useHttps: stored.useHttps,
    allowSelfSigned: stored.allowSelfSigned ?? true,
    username: stored.username,
    authType: stored.authType,
    privateKeyPath: stored.privateKeyPath,
    tagColor: stored.tagColor,
    lastConnectedAt: stored.lastConnectedAt,
    hasSecret: Boolean(stored.encryptedSecret),
  };
}

export class ProfileStorage {
  listProfiles(): RouterProfile[] {
    return readStoredProfiles().map(toPublicProfile);
  }

  getProfile(id: string): RouterProfile | null {
    const found = readStoredProfiles().find((p) => p.id === id);
    return found ? toPublicProfile(found) : null;
  }

  getDecryptedSecret(id: string): string | undefined {
    const found = readStoredProfiles().find((p) => p.id === id);
    if (!found) {
      return undefined;
    }
    return decryptSecret(found.encryptedSecret);
  }

  saveProfile(input: RouterProfileInput): SaveProfileResult {
    const transport: TransportMode = input.transport ?? 'ubus';
    const target = parseConnectTarget(input.host, transport, input.port, input.useHttps);
    const username = input.username.trim() || 'root';
    const name = input.name.trim() || (target.port !== 80 && target.port !== 22 ? `${target.host}:${target.port}` : target.host);
    const authType: AuthType = transport === 'ubus' ? 'password' : input.authType ?? 'key';
    const privateKeyPath =
      transport === 'ssh' && authType === 'key'
        ? input.privateKeyPath?.trim() || undefined
        : undefined;

    if (!target.host) {
      return { ok: false, error: 'Router host or IP address is required.' };
    }
    if (!Number.isInteger(target.port) || target.port < 1 || target.port > 65535) {
      return { ok: false, error: 'Port must be a valid integer between 1 and 65535.' };
    }
    if (transport === 'ssh' && authType === 'key' && !privateKeyPath) {
      return {
        ok: false,
        error: 'Private key file path is required for SSH key authentication.',
      };
    }

    const profiles = readStoredProfiles();
    const existingIndex = input.id ? profiles.findIndex((p) => p.id === input.id) : -1;
    const existing = existingIndex >= 0 ? profiles[existingIndex] : undefined;

    let encryptedSecret = existing?.encryptedSecret;
    try {
      if (input.clearSecret) {
        encryptedSecret = undefined;
      } else if (typeof input.secret === 'string' && input.secret.length > 0) {
        encryptedSecret = encryptSecret(input.secret);
      }
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to encrypt secret.',
      };
    }

    const updated: StoredProfile = {
      id: existing?.id ?? crypto.randomUUID(),
      name,
      transport,
      host: target.host,
      port: target.port,
      useHttps: transport === 'ubus' ? target.useHttps : undefined,
      allowSelfSigned: transport === 'ubus' ? (input.allowSelfSigned ?? existing?.allowSelfSigned ?? true) : undefined,
      username,
      authType,
      privateKeyPath,
      tagColor: input.tagColor ?? existing?.tagColor ?? 'sky',
      lastConnectedAt: existing?.lastConnectedAt,
      encryptedSecret,
    };

    if (existingIndex >= 0) {
      profiles[existingIndex] = updated;
    } else {
      profiles.push(updated);
    }

    writeStoredProfiles(profiles);
    return { ok: true, profile: toPublicProfile(updated) };
  }

  deleteProfile(id: string): boolean {
    const profiles = readStoredProfiles();
    const next = profiles.filter((p) => p.id !== id);
    if (next.length === profiles.length) {
      return false;
    }
    writeStoredProfiles(next);
    return true;
  }

  updateLastConnected(id: string): void {
    const profiles = readStoredProfiles();
    const target = profiles.find((p) => p.id === id);
    if (!target) {
      return;
    }
    target.lastConnectedAt = new Date().toISOString();
    writeStoredProfiles(profiles);
  }

  async exportProfiles(): Promise<ProfilesTransferResult> {
    const profiles = this.listProfiles();
    const savePick = await dialog.showSaveDialog({
      title: 'Export OpenBox Router Profiles (No Passwords)',
      defaultPath: 'openbox-routers.json',
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (savePick.canceled || !savePick.filePath) {
      return { ok: false, canceled: true };
    }
    const sanitized = profiles.map((p) => ({
      name: p.name,
      transport: p.transport,
      host: p.host,
      port: p.port,
      useHttps: p.useHttps,
      allowSelfSigned: p.allowSelfSigned,
      username: p.username,
      authType: p.authType,
      privateKeyPath: p.privateKeyPath,
      tagColor: p.tagColor,
    }));
    try {
      fs.writeFileSync(
        savePick.filePath,
        JSON.stringify({ app: 'OpenBox', version: 1, profiles: sanitized }, null, 2),
        'utf8',
      );
      return { ok: true, count: sanitized.length, filePath: savePick.filePath };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Failed to export profiles.' };
    }
  }

  async importProfiles(): Promise<ProfilesTransferResult> {
    const openPick = await dialog.showOpenDialog({
      title: 'Import OpenBox Router Profiles',
      properties: ['openFile'],
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (openPick.canceled || openPick.filePaths.length === 0) {
      return { ok: false, canceled: true };
    }
    try {
      const raw = fs.readFileSync(openPick.filePaths[0], 'utf8');
      const parsed = JSON.parse(raw) as unknown;
      const list = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && Array.isArray((parsed as { profiles?: unknown }).profiles)
          ? (parsed as { profiles: unknown[] }).profiles
          : null;
      if (!list) {
        return { ok: false, error: 'Invalid router profiles JSON file.' };
      }
      const existing = this.listProfiles();
      const existingKeys = new Set(
        existing.map((p) => `${p.transport}|${p.username}@${p.host}:${p.port}`.toLowerCase()),
      );
      let imported = 0;
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const host = typeof rec.host === 'string' ? rec.host.trim() : '';
        if (!host) continue;
        const transport: TransportMode = rec.transport === 'ssh' ? 'ssh' : 'ubus';
        const port = typeof rec.port === 'number' ? rec.port : undefined;
        const username = typeof rec.username === 'string' ? rec.username : 'root';
        const target = parseConnectTarget(
          host,
          transport,
          port,
          typeof rec.useHttps === 'boolean' ? rec.useHttps : undefined,
        );
        const key = `${transport}|${username.trim() || 'root'}@${target.host}:${target.port}`.toLowerCase();
        if (existingKeys.has(key)) continue;
        const res = this.saveProfile({
          name: typeof rec.name === 'string' ? rec.name : '',
          transport,
          host: target.host,
          port: target.port,
          useHttps: target.useHttps,
          allowSelfSigned: typeof rec.allowSelfSigned === 'boolean' ? rec.allowSelfSigned : true,
          username,
          authType: rec.authType === 'key' ? 'key' : 'password',
          privateKeyPath: typeof rec.privateKeyPath === 'string' ? rec.privateKeyPath : undefined,
          tagColor:
            rec.tagColor === 'sky' ||
            rec.tagColor === 'emerald' ||
            rec.tagColor === 'amber' ||
            rec.tagColor === 'rose' ||
            rec.tagColor === 'violet' ||
            rec.tagColor === 'slate'
              ? rec.tagColor
              : 'sky',
        });
        if (res.ok) {
          existingKeys.add(key);
          imported += 1;
        }
      }
      return { ok: true, count: imported, filePath: openPick.filePaths[0] };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Failed to import profiles.' };
    }
  }
}
