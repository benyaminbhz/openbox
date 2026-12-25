import React, { useState } from 'react';
import {
  Bookmark,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  FolderOpen,
  Globe,
  KeyRound,
  Lock,
  Plug,
  ShieldCheck,
  Terminal,
  XCircle,
} from 'lucide-react';
import type {
  AuthType,
  ConnectionResult,
  DiscoveredNeighbor,
  RouterProfile,
  RouterProfileInput,
  TagColor,
  TransportMode,
} from '../shared/types';

export const TAG_COLORS: { value: TagColor; label: string; dotClass: string }[] = [
  { value: 'sky', label: 'Sky', dotClass: 'bg-sky-500' },
  { value: 'emerald', label: 'Emerald', dotClass: 'bg-emerald-500' },
  { value: 'amber', label: 'Amber', dotClass: 'bg-amber-500' },
  { value: 'rose', label: 'Rose', dotClass: 'bg-rose-500' },
  { value: 'violet', label: 'Violet', dotClass: 'bg-violet-500' },
  { value: 'slate', label: 'Slate', dotClass: 'bg-slate-400' },
];

export function getTagDotClass(color?: TagColor): string {
  return TAG_COLORS.find((item) => item.value === color)?.dotClass ?? 'bg-sky-500';
}

export interface RouterFormState {
  id?: string;
  name: string;
  transport: TransportMode;
  connectTo: string;
  username: string;
  secret: string;
  useHttps: 'auto' | 'https' | 'http';
  allowSelfSigned: boolean;
  authType: AuthType;
  privateKeyPath: string;
  tagColor: TagColor;
  hasExistingSecret: boolean;
  clearSecret: boolean;
  saveOnConnect: boolean;
}

export function createEmptyRouterForm(): RouterFormState {
  return {
    name: '',
    transport: 'ubus',
    connectTo: '',
    username: 'root',
    secret: '',
    useHttps: 'auto',
    allowSelfSigned: true,
    authType: 'password',
    privateKeyPath: '~/.ssh/id_ed25519',
    tagColor: 'sky',
    hasExistingSecret: false,
    clearSecret: false,
    saveOnConnect: true,
  };
}

export function profileToRouterForm(profile: RouterProfile): RouterFormState {
  const defaultPort = profile.transport === 'ssh' ? 22 : profile.useHttps ? 443 : 80;
  const connectTo =
    profile.port && profile.port !== defaultPort
      ? `${profile.host}:${profile.port}`
      : profile.host;
  return {
    id: profile.id,
    name: profile.name,
    transport: profile.transport ?? 'ubus',
    connectTo,
    username: profile.username,
    secret: '',
    useHttps: profile.useHttps === true ? 'https' : profile.useHttps === false ? 'http' : 'auto',
    allowSelfSigned: profile.allowSelfSigned ?? true,
    authType: profile.authType,
    privateKeyPath: profile.privateKeyPath ?? '~/.ssh/id_ed25519',
    tagColor: profile.tagColor ?? 'sky',
    hasExistingSecret: profile.hasSecret,
    clearSecret: false,
    saveOnConnect: true,
  };
}

export function neighborToRouterForm(nb: DiscoveredNeighbor): RouterFormState {
  return {
    name: nb.label,
    transport: nb.transport,
    connectTo: nb.suggestedTarget,
    username: 'root',
    secret: '',
    useHttps: nb.useHttps === true ? 'https' : nb.useHttps === false ? 'http' : 'auto',
    allowSelfSigned: true,
    authType: nb.transport === 'ssh' ? 'key' : 'password',
    privateKeyPath: '~/.ssh/id_ed25519',
    tagColor: 'emerald',
    hasExistingSecret: false,
    clearSecret: false,
    saveOnConnect: true,
  };
}

interface RouterFormProps {
  form: RouterFormState;
  setForm: React.Dispatch<React.SetStateAction<RouterFormState>>;
  showAdvanced: boolean;
  setShowAdvanced: React.Dispatch<React.SetStateAction<boolean>>;
  banner: { kind: 'success' | 'error'; title: string; detail?: string } | null;
  setBanner: React.Dispatch<
    React.SetStateAction<{ kind: 'success' | 'error'; title: string; detail?: string } | null>
  >;
  onRefreshProfiles: () => Promise<void>;
  onConnected: (profileId: string, result: Extract<ConnectionResult, { ok: true }>) => void;
  secretInputRef?: React.RefObject<HTMLInputElement>;
}

export const RouterForm: React.FC<RouterFormProps> = ({
  form,
  setForm,
  showAdvanced,
  setShowAdvanced,
  banner,
  setBanner,
  onRefreshProfiles,
  onConnected,
  secretInputRef,
}) => {
  const [testing, setTesting] = useState(false);
  const [savingOnly, setSavingOnly] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [showSecret, setShowSecret] = useState(false);

  const buildInput = (): RouterProfileInput => {
    const useHttps =
      form.transport === 'ubus'
        ? form.useHttps === 'https'
          ? true
          : form.useHttps === 'http'
            ? false
            : undefined
        : undefined;

    return {
      id: form.id,
      name: form.name.trim(),
      transport: form.transport,
      host: form.connectTo.trim(),
      useHttps,
      allowSelfSigned: form.allowSelfSigned,
      username: form.username.trim() || 'root',
      authType: form.transport === 'ubus' ? 'password' : form.authType,
      privateKeyPath:
        form.transport === 'ssh' && form.authType === 'key'
          ? form.privateKeyPath.trim()
          : undefined,
      tagColor: form.tagColor,
      secret: form.secret || undefined,
      clearSecret: form.clearSecret || undefined,
    };
  };

  const handleBrowseKey = async (): Promise<void> => {
    const picked = await window.openwrtApi.pickKeyFile();
    if (picked) setForm((prev) => ({ ...prev, privateKeyPath: picked }));
  };

  const handleSaveOnly = async (): Promise<void> => {
    setSavingOnly(true);
    setBanner(null);
    try {
      const saved = await window.openwrtApi.saveProfile(buildInput());
      if (!saved.ok || !saved.profile) {
        setBanner({
          kind: 'error',
          title: 'Could not save router profile',
          detail: saved.error ?? 'Unknown error',
        });
        return;
      }
      await onRefreshProfiles();
      setForm(profileToRouterForm(saved.profile));
      setBanner({
        kind: 'success',
        title: `Saved "${saved.profile.name}" to Managed list`,
        detail: `${saved.profile.username}@${saved.profile.host}:${saved.profile.port}`,
      });
    } finally {
      setSavingOnly(false);
    }
  };

  const handleTest = async (): Promise<void> => {
    setTesting(true);
    setBanner(null);
    try {
      const result = await window.openwrtApi.testConnection(buildInput());
      if (result.ok) {
        setBanner({
          kind: 'success',
          title: `Connected to ${result.board.hostname}`,
          detail: `${result.board.model} — ${result.board.releaseDescription} (Kernel ${result.board.kernel})`,
        });
      } else {
        setBanner({ kind: 'error', title: 'Connection failed', detail: result.error });
      }
    } finally {
      setTesting(false);
    }
  };

  const handleConnect = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setConnecting(true);
    setBanner(null);
    try {
      const input = buildInput();
      if (form.saveOnConnect) {
        const saved = await window.openwrtApi.saveProfile(input);
        if (!saved.ok || !saved.profile) {
          setBanner({
            kind: 'error',
            title: 'Could not save router profile',
            detail: saved.error ?? 'Unknown error',
          });
          return;
        }
        await onRefreshProfiles();
        setForm(profileToRouterForm(saved.profile));
        const res = await window.openwrtApi.connect(saved.profile.id);
        if (res.ok) {
          await onRefreshProfiles();
          onConnected(saved.profile.id, res);
        } else {
          setBanner({ kind: 'error', title: 'Saved, but connection failed', detail: res.error });
        }
        return;
      }

      const direct = await window.openwrtApi.connectDirect(input);
      if (direct.ok && direct.profileId && direct.board) {
        onConnected(direct.profileId, { ok: true, board: direct.board });
      } else {
        setBanner({
          kind: 'error',
          title: 'Direct connection failed',
          detail: direct.error ?? 'Unknown error',
        });
      }
    } finally {
      setConnecting(false);
    }
  };

  const busy = testing || savingOnly || connecting;

  return (
    <section className="overflow-y-auto bg-white p-6 lg:col-span-5 dark:bg-slate-900/40">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold">
            {form.id ? 'Edit Router Profile' : 'WinBox-Style Quick Connect'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Save routers to Managed list or connect directly without saving.
          </p>
        </div>
        <ShieldCheck className="h-5 w-5 text-emerald-500" />
      </div>

      {banner && (
        <div
          className={`mb-4 flex items-start gap-2.5 rounded-xl border p-3 text-xs ${
            banner.kind === 'success'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
          }`}
        >
          {banner.kind === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <div className="min-w-0">
            <p className="font-semibold">{banner.title}</p>
            {banner.detail && <p className="mt-0.5 break-words opacity-90">{banner.detail}</p>}
          </div>
        </div>
      )}

      <form onSubmit={handleConnect} className="space-y-4">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
            Connect To
          </label>
          <input
            type="text"
            required
            value={form.connectTo}
            onChange={(e) => setForm((p) => ({ ...p, connectTo: e.target.value }))}
            placeholder="192.168.1.1 or router.example.com:8443"
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Login
            </label>
            <input
              type="text"
              required
              value={form.username}
              onChange={(e) => setForm((p) => ({ ...p, username: e.target.value }))}
              placeholder="root"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                {form.transport === 'ssh' && form.authType === 'key'
                  ? 'Key Passphrase'
                  : 'Password'}
              </label>
              {form.id && form.hasExistingSecret && !form.clearSecret && (
                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, clearSecret: true, secret: '' }))}
                  className="text-[11px] text-rose-500 hover:underline"
                >
                  Clear
                </button>
              )}
            </div>
            <div className="relative">
              <input
                ref={secretInputRef}
                type={showSecret ? 'text' : 'password'}
                value={form.secret}
                onChange={(e) =>
                  setForm((p) => ({ ...p, secret: e.target.value, clearSecret: false }))
                }
                placeholder={
                  form.id && form.hasExistingSecret && !form.clearSecret
                    ? '•••••• (saved)'
                    : 'Router password'
                }
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-3 pr-8 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900"
              />
              <button
                type="button"
                tabIndex={-1}
                onClick={() => setShowSecret((v) => !v)}
                title={showSecret ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                {showSecret ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Note / Label (optional)
            </label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="e.g. Second Office"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Tag Color
            </label>
            <div className="flex h-[38px] items-center justify-between rounded-lg border border-slate-200 bg-white px-2.5 dark:border-slate-700 dark:bg-slate-900">
              {TAG_COLORS.map((color) => (
                <button
                  key={color.value}
                  type="button"
                  title={color.label}
                  onClick={() => setForm((p) => ({ ...p, tagColor: color.value }))}
                  className={`h-3.5 w-3.5 rounded-full transition ${color.dotClass} ${
                    form.tagColor === color.value
                      ? 'ring-2 ring-slate-900 ring-offset-2 dark:ring-white dark:ring-offset-slate-900'
                      : 'opacity-45 hover:opacity-100'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <input
            type="checkbox"
            checked={form.saveOnConnect}
            onChange={(e) => setForm((p) => ({ ...p, saveOnConnect: e.target.checked }))}
          />
          Save to Managed routers when connecting
        </label>

        <div className="rounded-xl border border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/60">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-medium text-slate-600 dark:text-slate-300"
          >
            <span className="flex items-center gap-1.5">
              {showAdvanced ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
              Advanced Options
            </span>
            <span className="font-mono text-[11px] text-slate-400">
              {form.transport === 'ubus' ? 'Web API (ubus)' : 'SSH'}
            </span>
          </button>

          {showAdvanced && (
            <div className="space-y-3 border-t border-slate-200 p-3.5 dark:border-slate-800">
              <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-700 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, transport: 'ubus' }))}
                  className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition ${
                    form.transport === 'ubus'
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <Globe className="h-3.5 w-3.5" />
                  Web API
                </button>
                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, transport: 'ssh' }))}
                  className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition ${
                    form.transport === 'ssh'
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <Terminal className="h-3.5 w-3.5" />
                  SSH
                </button>
              </div>

              {form.transport === 'ubus' ? (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-3 gap-2">
                    {(['auto', 'https', 'http'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setForm((p) => ({ ...p, useHttps: mode }))}
                        className={`rounded-lg border px-2 py-1.5 text-xs font-medium uppercase transition ${
                          form.useHttps === mode
                            ? 'border-sky-500 bg-sky-500/15 text-sky-600 dark:text-sky-300'
                            : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                        }`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                  <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={form.allowSelfSigned}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, allowSelfSigned: e.target.checked }))
                      }
                    />
                    Allow self-signed HTTPS certificates
                  </label>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-700 dark:bg-slate-900">
                    <button
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, authType: 'key' }))}
                      className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium ${
                        form.authType === 'key'
                          ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      SSH Key
                    </button>
                    <button
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, authType: 'password' }))}
                      className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium ${
                        form.authType === 'password'
                          ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <Lock className="h-3.5 w-3.5" />
                      Password
                    </button>
                  </div>

                  {form.authType === 'key' && (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={form.privateKeyPath}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, privateKeyPath: e.target.value }))
                        }
                        placeholder="~/.ssh/id_ed25519"
                        className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900"
                      />
                      <button
                        type="button"
                        onClick={handleBrowseKey}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                        Browse
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2 pt-1">
          <button
            type="button"
            onClick={() => void handleTest()}
            disabled={busy}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {testing ? 'Testing...' : 'Test'}
          </button>
          <button
            type="button"
            onClick={() => void handleSaveOnly()}
            disabled={busy}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-200 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
          >
            <Bookmark className="h-3.5 w-3.5" />
            {savingOnly ? 'Saving...' : 'Save'}
          </button>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-500 disabled:opacity-60"
          >
            <Plug className="h-3.5 w-3.5" />
            {connecting ? 'Connecting...' : 'Connect'}
          </button>
        </div>
      </form>
    </section>
  );
};
