import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client, type ClientChannel, type ConnectConfig } from 'ssh2';
import type {
  ActionResult,
  ActiveConnection,
  AuthType,
  ConnectedClientInfo,
  ConnectionResult,
  DashboardSnapshot,
  DataResult,
  DirectConnectResult,
  InterfacesSnapshot,
  RouterProfileInput,
  TransportMode,
} from '../src/shared/types';
import {
  collectBoardInfo,
  collectClients,
  collectDashboardSnapshot,
  collectInterfacesSnapshot,
  type ShellExecutor,
  type UbusCaller,
} from './router-collectors';
import { parseConnectTarget, ProfileStorage } from './storage';
import { UbusHttpSession } from './ubus-http';

interface ExecResult {
  stdout: string;
  stderr: string;
  code: number | null;
}

interface SessionEntry {
  transport: TransportMode;
  client?: Client;
  ubusHttp?: UbusHttpSession;
  connection: ActiveConnection;
}

interface SshTargetConfig {
  host: string;
  port: number;
  username: string;
  authType: 'key' | 'password';
  privateKeyPath?: string;
  secret?: string;
}

function expandHomePath(filePath: string): string {
  const trimmed = filePath.trim();
  if (trimmed === '~') {
    return os.homedir();
  }
  if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) {
    return path.join(os.homedir(), trimmed.slice(2));
  }
  return trimmed;
}

function shellEscapeSingle(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class SshManager {
  private readonly sessions = new Map<string, SessionEntry>();
  private readonly ptyStreams = new Map<string, ClientChannel>();

  constructor(private readonly storage: ProfileStorage) {}

  private buildSshConfig(target: SshTargetConfig): ConnectConfig {
    const cfg: ConnectConfig = {
      host: target.host.trim(),
      port: target.port || 22,
      username: target.username.trim() || 'root',
      readyTimeout: 8000,
      keepaliveInterval: 15000,
      keepaliveCountMax: 3,
    };

    if (target.authType === 'key') {
      if (!target.privateKeyPath) {
        throw new Error('Private key path is missing.');
      }
      const resolvedPath = expandHomePath(target.privateKeyPath);
      if (!fs.existsSync(resolvedPath)) {
        throw new Error(`Private key file not found: ${resolvedPath}`);
      }
      cfg.privateKey = fs.readFileSync(resolvedPath);
      if (target.secret) {
        cfg.passphrase = target.secret;
      }
    } else {
      cfg.password = target.secret ?? '';
    }

    return cfg;
  }

  private openSshClient(target: SshTargetConfig): Promise<Client> {
    return new Promise((resolve, reject) => {
      let config: ConnectConfig;
      try {
        config = this.buildSshConfig(target);
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Invalid SSH configuration.'));
        return;
      }

      const client = new Client();
      let settled = false;

      const fail = (message: string): void => {
        if (settled) {
          return;
        }
        settled = true;
        try {
          client.end();
        } catch {
          // ignore
        }
        reject(new Error(message));
      };

      client.once('ready', () => {
        if (settled) {
          client.end();
          return;
        }
        settled = true;
        resolve(client);
      });

      client.once('error', (err) => {
        fail(err.message || 'SSH connection error.');
      });

      client.once('close', () => {
        fail('SSH connection closed before authentication completed.');
      });

      client.connect(config);
    });
  }

  private execOnClient(
    client: Client,
    command: string,
    timeoutMs = 10000,
  ): Promise<ExecResult> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error(`SSH command timed out after ${timeoutMs}ms.`));
        }
      }, timeoutMs);

      client.exec(command, (err, stream) => {
        if (err) {
          clearTimeout(timer);
          if (!settled) {
            settled = true;
            reject(err);
          }
          return;
        }

        let stdout = '';
        let stderr = '';

        stream.on('data', (chunk: Buffer) => {
          stdout += chunk.toString('utf8');
        });
        stream.stderr.on('data', (chunk: Buffer) => {
          stderr += chunk.toString('utf8');
        });
        stream.on('close', (code: number | null) => {
          clearTimeout(timer);
          if (!settled) {
            settled = true;
            resolve({ stdout, stderr, code });
          }
        });
      });
    });
  }

  private makeSshUbusCaller(client: Client): UbusCaller {
    return async <T = Record<string, unknown>>(
      object: string,
      method: string,
      args: Record<string, unknown> = {},
    ): Promise<T> => {
      const hasArgs = Object.keys(args).length > 0;
      const cmd = hasArgs
        ? `ubus call ${shellEscapeSingle(object)} ${shellEscapeSingle(method)} ${shellEscapeSingle(JSON.stringify(args))}`
        : `ubus call ${shellEscapeSingle(object)} ${shellEscapeSingle(method)}`;
      const res = await this.execOnClient(client, cmd, 10000);
      if (res.code !== 0) {
        throw new Error(res.stderr.trim() || `ubus call ${object} ${method} failed`);
      }
      const text = res.stdout.trim();
      if (!text) {
        return {} as T;
      }
      return JSON.parse(text) as T;
    };
  }

  private getSessionCaller(profileId: string): { entry: SessionEntry; caller: UbusCaller } {
    const entry = this.sessions.get(profileId);
    if (!entry) {
      throw new Error('Router is not connected.');
    }
    if (entry.transport === 'ubus' && entry.ubusHttp) {
      return {
        entry,
        caller: <T = Record<string, unknown>>(
          obj: string,
          method: string,
          args: Record<string, unknown> = {},
        ) => entry.ubusHttp!.call<T>(obj, method, args),
      };
    }
    if (entry.client) {
      return { entry, caller: this.makeSshUbusCaller(entry.client) };
    }
    throw new Error('Active session transport is unavailable.');
  }

  async exec(profileId: string, command: string, timeoutMs = 10000): Promise<ExecResult> {
    const entry = this.sessions.get(profileId);
    if (!entry || !entry.client) {
      throw new Error('SSH shell execution requires an active SSH connection.');
    }
    return this.execOnClient(entry.client, command, timeoutMs);
  }

  async testConnection(input: RouterProfileInput): Promise<ConnectionResult> {
    const transport: TransportMode = input.transport ?? 'ubus';
    const parsed = parseConnectTarget(input.host, transport, input.port, input.useHttps);

    let secret = input.secret;
    if (!secret && input.id && !input.clearSecret) {
      try {
        secret = this.storage.getDecryptedSecret(input.id);
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to load stored secret.',
        };
      }
    }

    if (transport === 'ubus') {
      const session = new UbusHttpSession({
        host: parsed.host,
        port: parsed.port,
        useHttps: parsed.useHttps,
        allowSelfSigned: input.allowSelfSigned ?? true,
        username: input.username.trim() || 'root',
        password: secret ?? '',
      });
      try {
        await session.login();
        const board = await collectBoardInfo((obj, method, args) =>
          session.call(obj, method, args),
        );
        return { ok: true, board };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to connect via ubus.',
        };
      } finally {
        session.close();
      }
    }

    let client: Client | null = null;
    try {
      client = await this.openSshClient({
        host: parsed.host,
        port: parsed.port,
        username: input.username,
        authType: input.authType ?? 'key',
        privateKeyPath: input.privateKeyPath,
        secret,
      });
      const board = await collectBoardInfo(this.makeSshUbusCaller(client));
      return { ok: true, board };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to connect to router.',
      };
    } finally {
      if (client) {
        try {
          client.end();
        } catch {
          // ignore
        }
      }
    }
  }

  private async openManagedSession(params: {
    profileId: string;
    profileName: string;
    transport: TransportMode;
    host: string;
    port: number;
    useHttps?: boolean;
    allowSelfSigned?: boolean;
    username: string;
    authType: AuthType;
    privateKeyPath?: string;
    secret?: string;
    persistTimestamp: boolean;
  }): Promise<ConnectionResult> {
    const { profileId } = params;
    this.disconnect(profileId);

    if (params.transport === 'ubus') {
      const ubusHttp = new UbusHttpSession({
        host: params.host,
        port: params.port,
        useHttps: params.useHttps,
        allowSelfSigned: params.allowSelfSigned ?? true,
        username: params.username,
        password: params.secret ?? '',
      });
      try {
        await ubusHttp.login();
        const board = await collectBoardInfo((obj, method, args) =>
          ubusHttp.call(obj, method, args),
        );
        const connection: ActiveConnection = {
          profileId,
          profileName: params.profileName,
          transport: 'ubus',
          host: params.host,
          port: params.port,
          status: 'connected',
          board,
        };
        this.sessions.set(profileId, { transport: 'ubus', ubusHttp, connection });
        if (params.persistTimestamp) this.storage.updateLastConnected(profileId);
        return { ok: true, board };
      } catch (err) {
        ubusHttp.close();
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to connect via ubus.',
        };
      }
    }

    try {
      const client = await this.openSshClient({
        host: params.host,
        port: params.port,
        username: params.username,
        authType: params.authType,
        privateKeyPath: params.privateKeyPath,
        secret: params.secret,
      });

      const board = await collectBoardInfo(this.makeSshUbusCaller(client));
      const connection: ActiveConnection = {
        profileId,
        profileName: params.profileName,
        transport: 'ssh',
        host: params.host,
        port: params.port,
        status: 'connected',
        board,
      };

      client.on('close', () => {
        const current = this.sessions.get(profileId);
        if (current && current.client === client) {
          this.sessions.delete(profileId);
        }
      });

      client.on('error', () => {
        const current = this.sessions.get(profileId);
        if (current && current.client === client) {
          this.sessions.delete(profileId);
        }
      });

      this.sessions.set(profileId, { transport: 'ssh', client, connection });
      if (params.persistTimestamp) this.storage.updateLastConnected(profileId);
      return { ok: true, board };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to connect to router.',
      };
    }
  }

  async connect(profileId: string): Promise<ConnectionResult> {
    const profile = this.storage.getProfile(profileId);
    if (!profile) {
      return { ok: false, error: 'Router profile not found.' };
    }

    let secret: string | undefined;
    try {
      secret = this.storage.getDecryptedSecret(profileId);
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to decrypt stored credentials.',
      };
    }

    return this.openManagedSession({
      profileId: profile.id,
      profileName: profile.name,
      transport: profile.transport,
      host: profile.host,
      port: profile.port,
      useHttps: profile.useHttps,
      allowSelfSigned: profile.allowSelfSigned,
      username: profile.username,
      authType: profile.authType,
      privateKeyPath: profile.privateKeyPath,
      secret,
      persistTimestamp: true,
    });
  }

  async connectDirect(input: RouterProfileInput): Promise<DirectConnectResult> {
    const transport: TransportMode = input.transport ?? 'ubus';
    const parsed = parseConnectTarget(input.host, transport, input.port, input.useHttps);
    if (!parsed.host) {
      return { ok: false, error: 'Host or IP address is required.' };
    }

    let secret = input.secret;
    if (!secret && input.id && !input.clearSecret) {
      try {
        secret = this.storage.getDecryptedSecret(input.id);
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to load stored secret.',
        };
      }
    }

    const profileId = input.id || `direct-${parsed.host}-${parsed.port}`;
    const label =
      input.name.trim() ||
      (parsed.port !== 80 && parsed.port !== 22 ? `${parsed.host}:${parsed.port}` : parsed.host);

    const res = await this.openManagedSession({
      profileId,
      profileName: label,
      transport,
      host: parsed.host,
      port: parsed.port,
      useHttps: parsed.useHttps,
      allowSelfSigned: input.allowSelfSigned ?? true,
      username: input.username.trim() || 'root',
      authType: input.authType ?? 'password',
      privateKeyPath: input.privateKeyPath,
      secret,
      persistTimestamp: Boolean(input.id),
    });

    if (!res.ok) {
      return { ok: false, error: res.error };
    }
    return { ok: true, profileId, board: res.board };
  }

  disconnect(profileId: string): void {
    this.closePty(profileId);
    const existing = this.sessions.get(profileId);
    if (!existing) {
      return;
    }
    this.sessions.delete(profileId);
    if (existing.ubusHttp) {
      existing.ubusHttp.close();
    }
    if (existing.client) {
      try {
        existing.client.end();
      } catch {
        // ignore
      }
    }
  }

  startPty(
    profileId: string,
    cols: number,
    rows: number,
    onData: (data: string) => void,
    onExit: () => void,
  ): Promise<ActionResult> {
    const entry = this.sessions.get(profileId);
    if (!entry) {
      return Promise.resolve({ ok: false, error: 'Router is not connected.' });
    }
    if (entry.transport !== 'ssh' || !entry.client) {
      return Promise.resolve({
        ok: false,
        error: 'Interactive PTY requires an SSH connection. Use Command Mode over Web API.',
      });
    }
    this.closePty(profileId);
    const safeCols = Math.max(20, Math.min(400, Math.floor(cols) || 80));
    const safeRows = Math.max(5, Math.min(200, Math.floor(rows) || 24));

    return new Promise((resolve) => {
      entry.client!.shell(
        { term: 'xterm-256color', cols: safeCols, rows: safeRows },
        (err, stream) => {
          if (err) {
            resolve({ ok: false, error: err.message || 'Failed to open SSH shell.' });
            return;
          }
          this.ptyStreams.set(profileId, stream);
          stream.on('data', (chunk: Buffer) => onData(chunk.toString('utf8')));
          stream.stderr.on('data', (chunk: Buffer) => onData(chunk.toString('utf8')));
          stream.on('close', () => {
            if (this.ptyStreams.get(profileId) === stream) {
              this.ptyStreams.delete(profileId);
            }
            onExit();
          });
          resolve({ ok: true });
        },
      );
    });
  }

  writePty(profileId: string, data: string): void {
    const stream = this.ptyStreams.get(profileId);
    if (stream && !stream.destroyed) {
      stream.write(data);
    }
  }

  resizePty(profileId: string, cols: number, rows: number): void {
    const stream = this.ptyStreams.get(profileId);
    if (stream && !stream.destroyed) {
      const safeCols = Math.max(20, Math.min(400, Math.floor(cols) || 80));
      const safeRows = Math.max(5, Math.min(200, Math.floor(rows) || 24));
      try {
        stream.setWindow(safeRows, safeCols, 0, 0);
      } catch {
        // ignore transient resize error
      }
    }
  }

  closePty(profileId: string): void {
    const stream = this.ptyStreams.get(profileId);
    if (!stream) return;
    this.ptyStreams.delete(profileId);
    try {
      stream.end();
    } catch {
      // ignore
    }
  }

  disconnectAll(): void {
    for (const id of Array.from(this.sessions.keys())) {
      this.disconnect(id);
    }
  }

  getConnections(): ActiveConnection[] {
    return Array.from(this.sessions.values()).map((entry) => entry.connection);
  }

  async fetchBoard(profileId: string): Promise<ConnectionResult> {
    try {
      const { entry, caller } = this.getSessionCaller(profileId);
      const board = await collectBoardInfo(caller);
      entry.connection = {
        ...entry.connection,
        status: 'connected',
        board,
        error: undefined,
      };
      return { ok: true, board };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to refresh board info.';
      const entry = this.sessions.get(profileId);
      if (entry) {
        entry.connection = { ...entry.connection, status: 'error', error: message };
      }
      return { ok: false, error: message };
    }
  }

  async fetchDashboard(profileId: string): Promise<DataResult<DashboardSnapshot>> {
    try {
      const { entry, caller } = this.getSessionCaller(profileId);
      const data = await collectDashboardSnapshot(caller);
      entry.connection = {
        ...entry.connection,
        status: 'connected',
        board: data.board,
        error: undefined,
      };
      return { ok: true, data };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to fetch dashboard metrics.',
      };
    }
  }

  async fetchInterfaces(profileId: string): Promise<DataResult<InterfacesSnapshot>> {
    try {
      const { caller } = this.getSessionCaller(profileId);
      const data = await collectInterfacesSnapshot(caller);
      return { ok: true, data };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to fetch interfaces.',
      };
    }
  }

  async interfaceAction(
    profileId: string,
    interfaceName: string,
    action: 'reconnect' | 'up' | 'down',
  ): Promise<ActionResult> {
    if (!/^[a-zA-Z0-9_.-]+$/.test(interfaceName)) {
      return { ok: false, error: 'Invalid interface name.' };
    }
    try {
      const { caller } = this.getSessionCaller(profileId);
      const obj = `network.interface.${interfaceName}`;
      if (action === 'up') {
        await caller(obj, 'up', {});
      } else if (action === 'down') {
        await caller(obj, 'down', {});
      } else {
        await caller(obj, 'down', {});
        await sleep(800);
        await caller(obj, 'up', {});
      }
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : `Failed to ${action} ${interfaceName}.`,
      };
    }
  }

  async fetchClients(profileId: string): Promise<DataResult<ConnectedClientInfo[]>> {
    try {
      const { caller } = this.getSessionCaller(profileId);
      const clients = await collectClients(caller);
      return { ok: true, data: clients };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to fetch connected clients.',
      };
    }
  }

  getTransportContext(profileId: string): {
    connection: ActiveConnection;
    ubusCall: UbusCaller;
    shExec: ShellExecutor;
  } {
    const { entry, caller } = this.getSessionCaller(profileId);
    const shExec: ShellExecutor = async (command, timeoutMs = 10000) => {
      if (entry.transport === 'ssh' && entry.client) {
        const res = await this.execOnClient(entry.client, command, timeoutMs);
        return { stdout: res.stdout, stderr: res.stderr, code: res.code ?? 0 };
      }
      if (entry.transport === 'ubus' && entry.ubusHttp) {
        const res = await entry.ubusHttp.call<{
          code?: number;
          stdout?: string;
          stderr?: string;
        }>('file', 'exec', { command: '/bin/sh', params: ['-c', command] }, true, timeoutMs);
        return {
          stdout: res.stdout ?? '',
          stderr: res.stderr ?? '',
          code: typeof res.code === 'number' ? res.code : 0,
        };
      }
      throw new Error('Active session transport is unavailable.');
    };
    return { connection: entry.connection, ubusCall: caller, shExec };
  }
}
