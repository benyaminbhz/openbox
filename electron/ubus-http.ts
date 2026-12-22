import http from 'node:http';
import https from 'node:https';

interface JsonRpcResponse {
  jsonrpc?: string;
  id?: number | string | null;
  result?: [number, unknown?];
  error?: { code?: number; message?: string };
}

export interface UbusHttpConfig {
  host: string;
  port: number;
  useHttps?: boolean;
  allowSelfSigned?: boolean;
  username: string;
  password: string;
}

interface EndpointTarget {
  https: boolean;
  port: number;
}

function postJsonRpc(
  target: EndpointTarget,
  host: string,
  allowSelfSigned: boolean,
  body: string,
  timeoutMs = 8000,
): Promise<JsonRpcResponse> {
  return new Promise((resolve, reject) => {
    const payloadLength = Buffer.byteLength(body, 'utf8');
    const options: https.RequestOptions = {
      hostname: host,
      port: target.port,
      path: '/ubus',
      method: 'POST',
      timeout: timeoutMs,
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': payloadLength,
      },
    };

    if (target.https) {
      options.rejectUnauthorized = !allowSelfSigned;
    }

    const client = target.https ? https : http;
    const req = client.request(options, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        if (res.statusCode && res.statusCode >= 400) {
          reject(new Error(`HTTP ${res.statusCode} from ${host}:${target.port}/ubus`));
          return;
        }
        try {
          const parsed = JSON.parse(raw) as JsonRpcResponse;
          resolve(parsed);
        } catch {
          reject(new Error(`Invalid JSON response from ${host}:${target.port}/ubus`));
        }
      });
    });

    req.on('timeout', () => {
      req.destroy(new Error(`Connection timed out (${host}:${target.port})`));
    });

    req.on('error', (err) => {
      reject(err);
    });

    req.write(body);
    req.end();
  });
}

function describeUbusStatus(code: number): string {
  switch (code) {
    case 1:
      return 'Invalid ubus command';
    case 2:
      return 'Invalid ubus parameters';
    case 3:
      return 'Method not found';
    case 4:
      return 'Object not found';
    case 5:
      return 'No data';
    case 6:
      return 'Permission denied (invalid username/password or expired session)';
    case 7:
      return 'Timed out';
    default:
      return `ubus error code ${code}`;
  }
}

export class UbusHttpSession {
  private token: string | null = null;
  private activeTarget: EndpointTarget | null = null;
  private reqId = 1;

  constructor(private readonly config: UbusHttpConfig) {}

  private buildCandidateTargets(): EndpointTarget[] {
    if (this.activeTarget) {
      return [this.activeTarget];
    }
    const { port, useHttps } = this.config;
    if (useHttps === true) {
      return [{ https: true, port }];
    }
    if (useHttps === false) {
      return [{ https: false, port }];
    }
    // Auto-detect protocol cleanly
    const list: EndpointTarget[] = [{ https: true, port }];
    list.push({ https: false, port });
    if (port === 80) {
      list.unshift({ https: true, port: 443 });
    } else if (port === 443) {
      list.push({ https: false, port: 80 });
    }
    return list;
  }

  async login(): Promise<void> {
    const candidates = this.buildCandidateTargets();
    const allowSelfSigned = this.config.allowSelfSigned ?? true;
    const body = JSON.stringify({
      jsonrpc: '2.0',
      id: this.reqId++,
      method: 'call',
      params: [
        '00000000000000000000000000000000',
        'session',
        'login',
        {
          username: this.config.username || 'root',
          password: this.config.password,
          timeout: 3600,
        },
      ],
    });

    let lastError: Error | null = null;
    for (const target of candidates) {
      try {
        const res = await postJsonRpc(target, this.config.host, allowSelfSigned, body);
        if (res.error) {
          throw new Error(res.error.message || 'ubus RPC error');
        }
        const tuple = res.result;
        if (!Array.isArray(tuple)) {
          throw new Error('Unexpected ubus login response format.');
        }
        const statusCode = tuple[0];
        if (statusCode !== 0) {
          // Credentials error is authoritative on the reachable endpoint — don't fall back.
          if (statusCode === 6) {
            throw new Error('Invalid username or password.');
          }
          throw new Error(describeUbusStatus(statusCode));
        }
        const data = tuple[1] as Record<string, unknown> | undefined;
        const sessionToken = typeof data?.ubus_rpc_session === 'string' ? data.ubus_rpc_session : '';
        if (!sessionToken) {
          throw new Error('Router did not return a session token.');
        }
        this.activeTarget = target;
        this.token = sessionToken;
        return;
      } catch (err) {
        const e = err instanceof Error ? err : new Error('Connection failed');
        lastError = e;
        if (e.message === 'Invalid username or password.') {
          throw e;
        }
      }
    }

    throw lastError ?? new Error(`Failed to connect to ${this.config.host}:${this.config.port}`);
  }

  async call<T = Record<string, unknown>>(
    object: string,
    method: string,
    args: Record<string, unknown> = {},
    allowRelogin = true,
    timeoutMs = 8000,
  ): Promise<T> {
    if (!this.token || !this.activeTarget) {
      await this.login();
    }

    const body = JSON.stringify({
      jsonrpc: '2.0',
      id: this.reqId++,
      method: 'call',
      params: [this.token, object, method, args],
    });

    const res = await postJsonRpc(
      this.activeTarget!,
      this.config.host,
      this.config.allowSelfSigned ?? true,
      body,
      timeoutMs,
    );

    if (res.error) {
      if (res.error.code === -32002 && allowRelogin) {
        this.token = null;
        await this.login();
        return this.call<T>(object, method, args, false, timeoutMs);
      }
      throw new Error(res.error.message || 'ubus RPC error');
    }

    const tuple = res.result;
    if (!Array.isArray(tuple)) {
      throw new Error(`Unexpected response from ${object}.${method}`);
    }

    const statusCode = tuple[0];
    if (statusCode === 6 && allowRelogin) {
      this.token = null;
      await this.login();
      return this.call<T>(object, method, args, false, timeoutMs);
    }
    if (statusCode !== 0) {
      throw new Error(`${object}.${method}: ${describeUbusStatus(statusCode)}`);
    }

    return (tuple[1] ?? {}) as T;
  }

  close(): void {
    this.token = null;
    this.activeTarget = null;
  }
}
