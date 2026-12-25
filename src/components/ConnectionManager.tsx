import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  Download,
  Globe,
  Pencil,
  Plug,
  Plus,
  Radar,
  RefreshCw,
  Router,
  Search,
  Server,
  Terminal,
  Trash2,
  Upload,
} from 'lucide-react';
import { APP_NAME, APP_TAGLINE } from '../shared/brand';
import type {
  ActiveConnection,
  ConnectionResult,
  DiscoveredNeighbor,
  RouterProfile,
} from '../shared/types';
import { useFeedback } from './FeedbackContext';
import {
  createEmptyRouterForm,
  getTagDotClass,
  neighborToRouterForm,
  profileToRouterForm,
  RouterForm,
  type RouterFormState,
} from './RouterForm';

export { getTagDotClass } from './RouterForm';

interface ConnectionManagerProps {
  profiles: RouterProfile[];
  connections: ActiveConnection[];
  onRefreshProfiles: () => Promise<void>;
  onConnected: (profileId: string, result: Extract<ConnectionResult, { ok: true }>) => void;
  onSelectActiveTab: (profileId: string) => void;
}

function formatLastConnected(iso?: string): string {
  if (!iso) return 'Never connected';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? 'Never connected' : date.toLocaleString();
}

function getTransportBadge(profile: RouterProfile): string {
  if (profile.transport === 'ssh') {
    return profile.authType === 'key' ? 'SSH Key' : 'SSH';
  }
  if (profile.useHttps === true) return 'HTTPS';
  if (profile.useHttps === false) return 'HTTP';
  return 'Web API';
}

export const ConnectionManager: React.FC<ConnectionManagerProps> = ({
  profiles,
  connections,
  onRefreshProfiles,
  onConnected,
  onSelectActiveTab,
}) => {
  const { confirm, notify } = useFeedback();
  const [leftTab, setLeftTab] = useState<'managed' | 'neighbors'>('managed');
  const [search, setSearch] = useState('');
  const [neighbors, setNeighbors] = useState<DiscoveredNeighbor[]>([]);
  const [scanning, setScanning] = useState(false);
  const [scannedOnce, setScannedOnce] = useState(false);
  const [form, setForm] = useState<RouterFormState>(createEmptyRouterForm);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [connectingId, setConnectingId] = useState<string | null>(null);
  const secretInputRef = useRef<HTMLInputElement>(null);
  const [banner, setBanner] = useState<{
    kind: 'success' | 'error';
    title: string;
    detail?: string;
  } | null>(null);

  const connectedIds = useMemo(
    () => new Set(connections.filter((c) => c.status === 'connected').map((c) => c.profileId)),
    [connections],
  );

  const filteredProfiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return profiles;
    return profiles.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.host.toLowerCase().includes(q) ||
        p.username.toLowerCase().includes(q),
    );
  }, [profiles, search]);

  const handleScanNeighbors = async (): Promise<void> => {
    setScanning(true);
    try {
      const list = await window.openwrtApi.discoverNeighbors();
      setNeighbors(list);
      setScannedOnce(true);
    } finally {
      setScanning(false);
    }
  };

  useEffect(() => {
    if (leftTab === 'neighbors' && !scannedOnce && !scanning) {
      void handleScanNeighbors();
    }
  }, [leftTab, scannedOnce, scanning]);

  const handleConnectExisting = async (profile: RouterProfile): Promise<void> => {
    if (connectedIds.has(profile.id)) {
      onSelectActiveTab(profile.id);
      return;
    }
    setConnectingId(profile.id);
    setBanner(null);
    try {
      const result = await window.openwrtApi.connect(profile.id);
      if (result.ok) {
        await onRefreshProfiles();
        onConnected(profile.id, result);
      } else {
        setBanner({
          kind: 'error',
          title: `Failed to connect to ${profile.name}`,
          detail: result.error,
        });
      }
    } finally {
      setConnectingId(null);
    }
  };

  const handleDelete = async (profile: RouterProfile): Promise<void> => {
    const ok = await confirm({
      title: `Delete "${profile.name}"?`,
      message: `Remove saved router profile ${profile.username}@${profile.host}:${profile.port} from your Managed list?`,
      confirmLabel: 'Delete Profile',
      tone: 'danger',
    });
    if (!ok) return;
    const deleted = await window.openwrtApi.deleteProfile(profile.id);
    if (deleted) {
      if (form.id === profile.id) {
        setForm(createEmptyRouterForm());
      }
      await onRefreshProfiles();
      notify('success', `Deleted router profile "${profile.name}".`);
    }
  };

  const handleDuplicate = (profile: RouterProfile): void => {
    const next = profileToRouterForm(profile);
    next.id = undefined;
    next.name = `${profile.name} (Copy)`;
    next.hasExistingSecret = false;
    next.secret = '';
    setForm(next);
    setShowAdvanced(next.transport === 'ssh');
    setBanner({
      kind: 'success',
      title: `Duplicated "${profile.name}"`,
      detail: 'Adjust host or label and click Save or Connect.',
    });
    window.setTimeout(() => secretInputRef.current?.focus(), 20);
  };

  const handleExportProfiles = async (): Promise<void> => {
    const res = await window.openwrtApi.exportProfiles();
    if (res.canceled) return;
    if (res.ok) {
      notify('success', `Exported ${res.count ?? 0} router profile(s) (passwords excluded).`);
    } else {
      notify('error', res.error ?? 'Failed to export router profiles.');
    }
  };

  const handleImportProfiles = async (): Promise<void> => {
    const res = await window.openwrtApi.importProfiles();
    if (res.canceled) return;
    if (res.ok) {
      await onRefreshProfiles();
      notify('success', `Imported ${res.count ?? 0} new router profile(s).`);
    } else {
      notify('error', res.error ?? 'Failed to import router profiles.');
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4 dark:border-slate-800 dark:bg-slate-900/70">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400">
            <Router className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-semibold tracking-tight">{APP_NAME}</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">{APP_TAGLINE}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleImportProfiles()}
            title="Import router profiles from JSON"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            <Upload className="h-3.5 w-3.5" />
            Import
          </button>
          {profiles.length > 0 && (
            <button
              type="button"
              onClick={() => void handleExportProfiles()}
              title="Export router profiles (without passwords)"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              <Download className="h-3.5 w-3.5" />
              Export
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setForm(createEmptyRouterForm());
              setBanner(null);
              setShowAdvanced(false);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white shadow-sm transition hover:bg-sky-500"
          >
            <Plus className="h-3.5 w-3.5" />
            New Router
          </button>
        </div>
      </div>

      <div className="grid flex-1 grid-cols-1 overflow-hidden lg:grid-cols-12">
        <section className="flex flex-col overflow-hidden border-b border-slate-200 lg:col-span-7 lg:border-b-0 lg:border-r dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-6 py-3 dark:border-slate-800">
            <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setLeftTab('managed')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  leftTab === 'managed'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Server className="h-3.5 w-3.5" />
                Managed ({profiles.length})
              </button>
              <button
                type="button"
                onClick={() => setLeftTab('neighbors')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  leftTab === 'neighbors'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Radar className="h-3.5 w-3.5" />
                Neighbors ({neighbors.length})
              </button>
            </div>

            {leftTab === 'managed' ? (
              <div className="relative min-w-[200px] flex-1 max-w-xs">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search saved routers..."
                  className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs outline-none transition focus:border-sky-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void handleScanNeighbors()}
                disabled={scanning}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${scanning ? 'animate-spin' : ''}`} />
                {scanning ? 'Scanning LAN...' : 'Scan Neighbors'}
              </button>
            )}
          </div>

          <div className="flex-1 space-y-2.5 overflow-y-auto p-6">
            {leftTab === 'managed' ? (
              filteredProfiles.length === 0 ? (
                <div className="flex h-full min-h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white/60 p-8 text-center dark:border-slate-800 dark:bg-slate-900/40">
                  <Server className="mb-3 h-8 w-8 text-slate-400" />
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                    {profiles.length === 0 ? 'No saved OpenWrt routers yet' : 'No matching routers'}
                  </p>
                  <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
                    Fill the form on the right and click <span className="font-semibold">Save</span> or{' '}
                    <span className="font-semibold">Connect</span>, or switch to the{' '}
                    <span className="font-semibold">Neighbors</span> tab to scan your LAN.
                  </p>
                </div>
              ) : (
                filteredProfiles.map((profile) => {
                  const isConnected = connectedIds.has(profile.id);
                  const isConnecting = connectingId === profile.id;
                  const isEditing = form.id === profile.id;

                  return (
                    <div
                      key={profile.id}
                      onClick={() => {
                        const next = profileToRouterForm(profile);
                        setForm(next);
                        setShowAdvanced(next.transport === 'ssh');
                        setBanner(null);
                      }}
                      onDoubleClick={() => void handleConnectExisting(profile)}
                      title="Click to load in form • Double-click to connect"
                      className={`flex cursor-pointer items-center justify-between gap-4 rounded-xl border p-4 transition ${
                        isEditing
                          ? 'border-sky-500 bg-sky-50/50 dark:border-sky-500/70 dark:bg-sky-950/20'
                          : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/70 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`h-2.5 w-2.5 shrink-0 rounded-full ${getTagDotClass(
                              profile.tagColor,
                            )}`}
                          />
                          <h3 className="truncate text-sm font-semibold">{profile.name}</h3>
                          {isConnected && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                              Connected
                            </span>
                          )}
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-mono">
                            {profile.username}@{profile.host}:{profile.port}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {profile.transport === 'ssh' ? (
                              <Terminal className="h-3 w-3" />
                            ) : (
                              <Globe className="h-3 w-3" />
                            )}
                            {getTransportBadge(profile)}
                          </span>
                          <span>Last: {formatLastConnected(profile.lastConnectedAt)}</span>
                        </div>
                      </div>

                      <div
                        className="flex shrink-0 items-center gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => handleConnectExisting(profile)}
                          disabled={isConnecting}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-white shadow-sm transition disabled:opacity-60 ${
                            isConnected
                              ? 'bg-emerald-600 hover:bg-emerald-500'
                              : 'bg-sky-600 hover:bg-sky-500'
                          }`}
                        >
                          <Plug className="h-3.5 w-3.5" />
                          {isConnected ? 'Open' : isConnecting ? 'Connecting...' : 'Connect'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const next = profileToRouterForm(profile);
                            setForm(next);
                            setShowAdvanced(next.transport === 'ssh');
                            setBanner(null);
                          }}
                          title="Edit profile"
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDuplicate(profile)}
                          title="Duplicate profile"
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(profile)}
                          title="Delete profile"
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-500 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:text-slate-400 dark:hover:border-rose-900 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )
            ) : neighbors.length === 0 ? (
              <div className="flex h-full min-h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white/60 p-8 text-center dark:border-slate-800 dark:bg-slate-900/40">
                <Radar className={`mb-3 h-8 w-8 text-sky-500 ${scanning ? 'animate-pulse' : ''}`} />
                <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                  {scanning ? 'Scanning local subnets for OpenWrt routers...' : 'No OpenWrt neighbors discovered'}
                </p>
                <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
                  Scans local LAN gateways, ARP entries, and active subnets for OpenWrt `/ubus` and Dropbear SSH routers.
                </p>
              </div>
            ) : (
              neighbors.map((nb) => (
                <div
                  key={nb.ip}
                  onClick={() => {
                    setForm(neighborToRouterForm(nb));
                    setShowAdvanced(false);
                    setBanner(null);
                    window.setTimeout(() => secretInputRef.current?.focus(), 20);
                  }}
                  className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 transition hover:border-sky-400 dark:border-slate-800 dark:bg-slate-900/70 dark:hover:border-sky-600"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2.5">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-500" />
                      <span className="font-mono text-sm font-semibold">{nb.ip}</span>
                      {nb.mac && (
                        <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {nb.mac}
                        </span>
                      )}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>Adapter: {nb.localInterface}</span>
                      {nb.services.map((svc) => (
                        <span
                          key={svc}
                          className="rounded bg-sky-500/15 px-1.5 py-0.5 font-mono text-[11px] text-sky-700 dark:text-sky-300"
                        >
                          {svc}
                        </span>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setForm(neighborToRouterForm(nb));
                      setShowAdvanced(false);
                      setBanner({
                        kind: 'success',
                        title: `Selected ${nb.ip}`,
                        detail: 'Enter your router password on the right and click Connect or Save.',
                      });
                      window.setTimeout(() => secretInputRef.current?.focus(), 20);
                    }}
                    className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
                  >
                    Select
                  </button>
                </div>
              ))
            )}
          </div>
        </section>

        <RouterForm
          form={form}
          setForm={setForm}
          showAdvanced={showAdvanced}
          setShowAdvanced={setShowAdvanced}
          banner={banner}
          setBanner={setBanner}
          onRefreshProfiles={onRefreshProfiles}
          onConnected={onConnected}
          secretInputRef={secretInputRef}
        />
      </div>
    </div>
  );
};
