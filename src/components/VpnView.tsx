import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  KeyRound,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  RotateCw,
  Shield,
  Trash2,
} from 'lucide-react';
import { formatBytes, splitEndpointHostPort } from '../shared/format';
import type {
  ServiceActionType,
  VpnSnapshot,
  WireGuardPeerInput,
  WireGuardTunnelInput,
} from '../shared/types';
import { useFeedback } from './FeedbackContext';
import { OpenVpnMgmtCard } from './OpenVpnMgmtCard';

interface VpnViewProps {
  profileId: string;
}

function formatHandshakeAge(epochSec: number): { label: string; healthy: boolean } {
  if (!epochSec || epochSec <= 0) return { label: 'Never', healthy: false };
  const ageSec = Math.max(0, Math.floor(Date.now() / 1000) - epochSec);
  const healthy = ageSec < 180;
  if (ageSec < 60) return { label: `${ageSec}s ago`, healthy };
  if (ageSec < 3600) return { label: `${Math.floor(ageSec / 60)}m ago`, healthy };
  return { label: `${Math.floor(ageSec / 3600)}h ago`, healthy };
}

export const VpnView: React.FC<VpnViewProps> = ({ profileId }) => {
  const { confirm, notify } = useFeedback();
  const [data, setData] = useState<VpnSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyItem, setBusyItem] = useState<string | null>(null);
  const [tunnelForm, setTunnelForm] = useState<WireGuardTunnelInput | null>(null);
  const [generatedPub, setGeneratedPub] = useState('');
  const [peerForm, setPeerForm] = useState<WireGuardPeerInput | null>(null);
  const [clientPrivKey, setClientPrivKey] = useState('');
  const [clientServerHost, setClientServerHost] = useState('router.example.com');
  const [clientDns, setClientDns] = useState('1.1.1.1');
  const [copiedConf, setCopiedConf] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadVpn = useCallback(async () => {
    setLoading(true);
    try {
      const res = await window.openwrtApi.fetchVpn(profileId);
      if (res.ok) {
        setData(res.data);
        setError(null);
      } else {
        setError(res.error);
      }
    } finally {
      setLoading(false);
    }
  }, [profileId]);

  useEffect(() => {
    setData(null);
    setTunnelForm(null);
    setPeerForm(null);
    setClientPrivKey('');
    void loadVpn();
  }, [loadVpn]);

  const handleRestartWg = async (ifaceName: string): Promise<void> => {
    setBusyItem(ifaceName);
    try {
      const res = await window.openwrtApi.interfaceAction(profileId, ifaceName, 'reconnect');
      if (!res.ok) setError(res.error ?? `Failed to restart ${ifaceName}`);
      await loadVpn();
    } finally {
      setBusyItem(null);
    }
  };

  const handleServiceAction = async (name: string, action: ServiceActionType): Promise<void> => {
    setBusyItem(name);
    try {
      const res = await window.openwrtApi.serviceAction(profileId, name, action);
      if (!res.ok) setError(res.error ?? `Failed to ${action} ${name}`);
      await loadVpn();
    } finally {
      setBusyItem(null);
    }
  };

  const handleGenKeys = async (): Promise<void> => {
    const res = await window.openwrtApi.generateWgKeypair(profileId);
    if (res.ok) {
      setTunnelForm((p) => (p ? { ...p, privateKey: res.data.privateKey } : p));
      setGeneratedPub(res.data.publicKey);
    } else {
      setError(res.error);
    }
  };

  const handleCreateTunnel = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!tunnelForm) return;
    setSaving(true);
    setError(null);
    try {
      const res = await window.openwrtApi.createWgTunnel(profileId, tunnelForm);
      if (!res.ok) {
        setError(res.error ?? 'Failed to create WireGuard tunnel.');
        return;
      }
      setTunnelForm(null);
      setGeneratedPub('');
      notify('success', `Created WireGuard interface "${tunnelForm.name}".`);
      await loadVpn();
    } finally {
      setSaving(false);
    }
  };

  const handleSavePeer = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!peerForm) return;
    setSaving(true);
    setError(null);
    try {
      const res = await window.openwrtApi.saveWgPeer(profileId, peerForm);
      if (!res.ok) {
        setError(res.error ?? 'Failed to save peer.');
        return;
      }
      setPeerForm(null);
      setClientPrivKey('');
      notify('success', 'WireGuard peer saved.');
      await loadVpn();
    } finally {
      setSaving(false);
    }
  };

  const handleGenClientPeerKeys = async (): Promise<void> => {
    setError(null);
    const res = await window.openwrtApi.generateWgKeypair(profileId);
    if (res.ok) {
      setPeerForm((p) => (p ? { ...p, publicKey: res.data.publicKey } : p));
      setClientPrivKey(res.data.privateKey);
      notify('info', 'Generated client keypair — download or copy the .conf before saving!');
    } else {
      setError(res.error);
    }
  };

  const peerParentWg = useMemo(
    () =>
      peerForm ? (data?.wireguard ?? []).find((w) => w.name === peerForm.interfaceName) : undefined,
    [data, peerForm],
  );

  const clientConfText = useMemo(() => {
    if (!peerForm || !clientPrivKey || !peerParentWg) return '';
    const clientAddr = peerForm.allowedIps.split(/[\s,]+/)[0] || '10.10.0.2/32';
    const port = peerParentWg.listenPort || 51820;
    const lines = [
      '[Interface]',
      `PrivateKey = ${clientPrivKey}`,
      `Address = ${clientAddr}`,
      ...(clientDns.trim() ? [`DNS = ${clientDns.trim()}`] : []),
      '',
      '[Peer]',
      `PublicKey = ${peerParentWg.publicKey || '<ROUTER_PUBLIC_KEY>'}`,
      `Endpoint = ${clientServerHost.trim() || 'YOUR_ROUTER_IP'}:${port}`,
      'AllowedIPs = 0.0.0.0/0, ::/0',
      `PersistentKeepalive = ${peerForm.persistentKeepalive ?? 25}`,
    ];
    return lines.join('\n');
  }, [clientDns, clientPrivKey, clientServerHost, peerForm, peerParentWg]);

  const handleDownloadClientConf = (): void => {
    if (!clientConfText || !peerForm) return;
    const safeDesc = (peerForm.description.trim() || peerForm.interfaceName).replace(
      /[^a-zA-Z0-9._-]/g,
      '_',
    );
    const blob = new Blob([`${clientConfText}\n`], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeDesc}.conf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">VPN & Tunnels</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Create WireGuard interfaces, add or edit peers, and manage OpenVPN/proxy tunnels.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setTunnelForm({ name: 'wg0', listenPort: 51820, addresses: '10.10.0.1/24' });
              setGeneratedPub('');
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
          >
            <Plus className="h-3.5 w-3.5" />
            Add WireGuard Tunnel
          </button>
          <button
            type="button"
            onClick={() => void loadVpn()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {tunnelForm && (
        <form
          onSubmit={handleCreateTunnel}
          className="mb-5 space-y-3 rounded-xl border border-sky-500/40 bg-white p-4 dark:bg-slate-900/80"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Create WireGuard Interface</h2>
            <button
              type="button"
              onClick={() => void handleGenKeys()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <KeyRound className="h-3.5 w-3.5 text-sky-500" />
              Generate Keys on Router
            </button>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <input
              type="text"
              required
              value={tunnelForm.name}
              onChange={(e) => setTunnelForm((p) => (p ? { ...p, name: e.target.value } : p))}
              placeholder="Interface name (wg0)"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="number"
              value={tunnelForm.listenPort ?? ''}
              onChange={(e) =>
                setTunnelForm((p) =>
                  p ? { ...p, listenPort: Number(e.target.value) || undefined } : p,
                )
              }
              placeholder="Listen port (51820)"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="text"
              required
              value={tunnelForm.addresses}
              onChange={(e) => setTunnelForm((p) => (p ? { ...p, addresses: e.target.value } : p))}
              placeholder="CIDR (10.10.0.1/24)"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <input
            type="password"
            value={tunnelForm.privateKey ?? ''}
            onChange={(e) => setTunnelForm((p) => (p ? { ...p, privateKey: e.target.value } : p))}
            placeholder="Private key (leave blank to auto-generate on router)"
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          {generatedPub && (
            <p className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
              Generated Public Key: {generatedPub}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setTunnelForm(null)}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
            >
              {saving ? 'Creating...' : 'Create Tunnel'}
            </button>
          </div>
        </form>
      )}

      {peerForm && (
        <form
          onSubmit={handleSavePeer}
          className="mb-5 space-y-3 rounded-xl border border-sky-500/40 bg-white p-4 dark:bg-slate-900/80"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">
              {peerForm.section ? 'Edit WireGuard Peer' : `Add Peer to ${peerForm.interfaceName}`}
            </h2>
            {!peerForm.section && (
              <button
                type="button"
                onClick={() => void handleGenClientPeerKeys()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                <KeyRound className="h-3.5 w-3.5 text-emerald-500" />
                Generate Client Keys & .conf
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="text"
              value={peerForm.description}
              onChange={(e) => setPeerForm((p) => (p ? { ...p, description: e.target.value } : p))}
              placeholder="Peer Name (e.g. Mobile / Laptop)"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="text"
              required
              value={peerForm.publicKey}
              onChange={(e) => setPeerForm((p) => (p ? { ...p, publicKey: e.target.value } : p))}
              placeholder="Peer Public Key (base64)"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="text"
              required
              value={peerForm.allowedIps}
              onChange={(e) => setPeerForm((p) => (p ? { ...p, allowedIps: e.target.value } : p))}
              placeholder="Allowed IPs (e.g. 10.10.0.2/32 or 0.0.0.0/0)"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                value={peerForm.endpointHost ?? ''}
                onChange={(e) =>
                  setPeerForm((p) => (p ? { ...p, endpointHost: e.target.value } : p))
                }
                placeholder="Endpoint Host (opt)"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="number"
                value={peerForm.endpointPort ?? ''}
                onChange={(e) =>
                  setPeerForm((p) =>
                    p ? { ...p, endpointPort: Number(e.target.value) || undefined } : p,
                  )
                }
                placeholder="Port"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="number"
                value={peerForm.persistentKeepalive ?? ''}
                onChange={(e) =>
                  setPeerForm((p) =>
                    p
                      ? {
                          ...p,
                          persistentKeepalive:
                            e.target.value === '' ? undefined : Number(e.target.value),
                        }
                      : p,
                  )
                }
                placeholder="Keepalive (25)"
                title="Persistent Keepalive (seconds)"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          {clientConfText && (
            <div className="space-y-2 rounded-xl border border-emerald-500/35 bg-emerald-500/5 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  Ready-to-Use WireGuard Client Configuration (.conf)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(clientConfText);
                      setCopiedConf(true);
                      window.setTimeout(() => setCopiedConf(false), 1500);
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900"
                  >
                    {copiedConf ? (
                      <Check className="h-3 w-3 text-emerald-500" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    {copiedConf ? 'Copied' : 'Copy .conf'}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadClientConf}
                    className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500"
                  >
                    <Download className="h-3 w-3" />
                    Download .conf
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  value={clientServerHost}
                  onChange={(e) => setClientServerHost(e.target.value)}
                  placeholder="Router Public IP or Domain"
                  className="rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="text"
                  value={clientDns}
                  onChange={(e) => setClientDns(e.target.value)}
                  placeholder="Client DNS (1.1.1.1)"
                  className="rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <pre className="max-h-36 overflow-auto rounded-lg border border-slate-800 bg-slate-950 p-2.5 font-mono text-[11px] text-slate-200">
                {clientConfText}
              </pre>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={peerForm.routeAllowedIps}
                onChange={(e) =>
                  setPeerForm((p) => (p ? { ...p, routeAllowedIps: e.target.checked } : p))
                }
              />
              Route Allowed IPs automatically
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setPeerForm(null);
                  setClientPrivKey('');
                }}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
              >
                Save Peer
              </button>
            </div>
          </div>
        </form>
      )}

      <OpenVpnMgmtCard profileId={profileId} />

      <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
        WireGuard Interfaces ({data?.wireguard.length ?? 0})
      </h2>
      <div className="mb-6 space-y-4">
        {(data?.wireguard ?? []).map((wg) => (
          <div
            key={wg.name}
            className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/70"
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <Shield className="h-4 w-4 text-sky-500" />
                  <span className="font-mono text-sm font-semibold">{wg.name}</span>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-500 dark:bg-slate-800">
                    :{wg.listenPort}
                  </span>
                </div>
                {wg.publicKey && (
                  <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                    PubKey: {wg.publicKey}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setClientPrivKey('');
                    setPeerForm({
                      interfaceName: wg.name,
                      description: '',
                      publicKey: '',
                      allowedIps: `10.10.0.${Math.min(254, wg.peers.length + 2)}/32`,
                      persistentKeepalive: 25,
                      routeAllowedIps: true,
                    });
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Peer
                </button>
                <button
                  type="button"
                  disabled={busyItem === wg.name}
                  onClick={() => void handleRestartWg(wg.name)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800"
                >
                  <RotateCw className={`h-3.5 w-3.5 ${busyItem === wg.name ? 'animate-spin' : ''}`} />
                  Restart
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await confirm({
                      title: `Delete WireGuard tunnel "${wg.name}"?`,
                      message: `Permanently delete interface "${wg.name}" and all ${wg.peers.length} configured peer(s)?`,
                      confirmLabel: 'Delete Tunnel',
                    });
                    if (!ok) return;
                    setError(null);
                    const res = await window.openwrtApi.deleteWgTunnel(profileId, wg.name);
                    if (!res.ok) {
                      setError(res.error ?? 'Failed to delete WireGuard tunnel.');
                      return;
                    }
                    notify('success', `Deleted WireGuard tunnel "${wg.name}".`);
                    await loadVpn();
                  }}
                  title="Delete WireGuard tunnel"
                  className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:hover:bg-rose-950/40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {wg.peers.map((peer) => {
                const hs = formatHandshakeAge(peer.latestHandshakeEpoch);
                const parsedEp = splitEndpointHostPort(peer.endpoint);
                return (
                  <div
                    key={peer.publicKey}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200/80 bg-slate-50 px-3 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/60"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2 w-2 rounded-full ${
                            hs.healthy ? 'bg-emerald-500' : 'bg-amber-500'
                          }`}
                        />
                        <span className="font-semibold">
                          {peer.name || `${peer.publicKey.slice(0, 12)}…`}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500">
                          {peer.endpoint || 'Dynamic endpoint'}
                        </span>
                      </div>
                      <div className="mt-1 truncate font-mono text-[11px] text-slate-400">
                        Allowed: {peer.allowedIps.join(', ') || '-'}
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="text-right font-mono text-[11px]">
                        <div className={hs.healthy ? 'text-emerald-500' : 'text-amber-500'}>
                          Handshake: {hs.label}
                        </div>
                        <div className="text-slate-500">
                          ↓ {formatBytes(peer.rxBytes)} / ↑ {formatBytes(peer.txBytes)}
                        </div>
                      </div>
                      {peer.section && (
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setClientPrivKey('');
                              setPeerForm({
                                section: peer.section,
                                interfaceName: wg.name,
                                description: peer.name ?? '',
                                publicKey: peer.publicKey,
                                endpointHost: parsedEp.host,
                                endpointPort: parsedEp.port,
                                allowedIps: peer.allowedIps.join(', '),
                                persistentKeepalive: peer.persistentKeepalive
                                  ? Number(peer.persistentKeepalive)
                                  : undefined,
                                routeAllowedIps: peer.routeAllowedIps ?? true,
                              });
                            }}
                            className="rounded p-1 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const label = peer.name || `${peer.publicKey.slice(0, 12)}…`;
                              const ok = await confirm({
                                title: `Delete peer "${label}"?`,
                                message: `Remove WireGuard peer "${label}" from ${wg.name}?`,
                                confirmLabel: 'Delete Peer',
                              });
                              if (!ok) return;
                              setError(null);
                              const res = await window.openwrtApi.deleteWgPeer(
                                profileId,
                                peer.section!,
                                wg.name,
                              );
                              if (!res.ok) {
                                setError(res.error ?? 'Failed to delete peer.');
                                return;
                              }
                              notify('success', `Deleted peer "${label}".`);
                              await loadVpn();
                            }}
                            className="rounded p-1 text-slate-500 hover:bg-rose-100 hover:text-rose-600 dark:hover:bg-rose-950/40"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
        OpenVPN & Proxy Services ({data?.services.length ?? 0})
      </h2>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {(data?.services ?? []).map((svc) => (
          <div
            key={svc.name}
            className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/70"
          >
            <div>
              <div className="flex items-center gap-2">
                <span
                  className={`h-2 w-2 rounded-full ${
                    svc.running ? 'bg-emerald-500' : 'bg-rose-500'
                  }`}
                />
                <span className="font-mono text-sm font-semibold">{svc.name}</span>
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] uppercase text-slate-500 dark:bg-slate-800">
                  {svc.kind}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">{svc.detail || (svc.running ? 'Running' : 'Stopped')}</p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={busyItem === svc.name}
                onClick={() => void handleServiceAction(svc.name, 'restart')}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium dark:border-slate-700 dark:bg-slate-800"
              >
                <RotateCw className={`h-3 w-3 ${busyItem === svc.name ? 'animate-spin' : ''}`} />
                Restart
              </button>
              <button
                type="button"
                disabled={busyItem === svc.name}
                onClick={() => void handleServiceAction(svc.name, svc.running ? 'stop' : 'start')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium ${
                  svc.running
                    ? 'border border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300'
                    : 'border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                }`}
              >
                <Power className="h-3 w-3" />
                {svc.running ? 'Stop' : 'Start'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
