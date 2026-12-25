import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  Cable,
  Check,
  Copy,
  Laptop,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserX,
  Wifi,
  Zap,
} from 'lucide-react';
import { formatUptime } from '../shared/format';
import type { ConnectedClientInfo, StaticLeaseInput, StaticLeaseItem } from '../shared/types';
import { useFeedback } from './FeedbackContext';

interface ClientsViewProps {
  profileId: string;
}

function getSignalColor(dbm?: number): string {
  if (dbm === undefined) return 'text-slate-400';
  if (dbm >= -60) return 'text-emerald-600 dark:text-emerald-400';
  if (dbm >= -70) return 'text-sky-600 dark:text-sky-400';
  if (dbm >= -80) return 'text-amber-600 dark:text-amber-400';
  return 'text-rose-600 dark:text-rose-400';
}

export const ClientsView: React.FC<ClientsViewProps> = ({ profileId }) => {
  const { confirm, notify } = useFeedback();
  const [tab, setTab] = useState<'active' | 'static'>('active');
  const [clients, setClients] = useState<ConnectedClientInfo[]>([]);
  const [staticLeases, setStaticLeases] = useState<StaticLeaseItem[]>([]);
  const [filter, setFilter] = useState<'all' | 'wifi' | 'wired'>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedMac, setCopiedMac] = useState<string | null>(null);
  const [leaseForm, setLeaseForm] = useState<StaticLeaseInput | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, sRes] = await Promise.all([
        window.openwrtApi.fetchClients(profileId),
        window.openwrtApi.fetchStaticLeases(profileId),
      ]);
      if (cRes.ok) {
        setClients(cRes.data);
        setError(null);
      } else {
        setError(cRes.error);
      }
      if (sRes.ok) {
        setStaticLeases(sRes.data);
      }
    } finally {
      setLoading(false);
    }
  }, [profileId]);

  useEffect(() => {
    setClients([]);
    setStaticLeases([]);
    setLeaseForm(null);
    void loadAll();
  }, [loadAll]);

  const staticByMac = useMemo(
    () => new Map(staticLeases.map((l) => [l.mac.toUpperCase(), l])),
    [staticLeases],
  );

  const handleWake = async (mac: string, label: string): Promise<void> => {
    setError(null);
    const res = await window.openwrtApi.wakeOnLan(profileId, mac);
    if (res.ok) {
      notify('success', `Sent Wake-on-LAN magic packet to ${label} (${mac}).`);
    } else {
      setError(res.error ?? 'Wake-on-LAN failed.');
    }
  };

  const handleKick = async (client: ConnectedClientInfo): Promise<void> => {
    if (!client.wifiDevice) return;
    const ok = await confirm({
      title: `Disconnect "${client.hostname}"?`,
      message: `Deauthenticate wireless station ${client.mac} from ${client.ssid || client.wifiDevice}?`,
      confirmLabel: 'Kick Client',
      tone: 'warning',
    });
    if (!ok) return;
    setError(null);
    const res = await window.openwrtApi.kickWifiClient(profileId, client.wifiDevice, client.mac);
    if (!res.ok) {
      setError(res.error ?? 'Failed to kick wireless client.');
      return;
    }
    notify('success', `Disconnected ${client.hostname}.`);
    await loadAll();
  };

  const handleDeleteLease = async (lease: StaticLeaseItem): Promise<void> => {
    const ok = await confirm({
      title: `Delete static lease "${lease.name}"?`,
      message: `Remove DHCP IP reservation ${lease.ip} (${lease.mac})?`,
      confirmLabel: 'Delete Lease',
    });
    if (!ok) return;
    setError(null);
    const res = await window.openwrtApi.deleteStaticLease(profileId, lease.section);
    if (!res.ok) {
      setError(res.error ?? 'Failed to delete static lease.');
      return;
    }
    notify('success', `Deleted static lease "${lease.name}".`);
    await loadAll();
  };

  const counts = useMemo(() => {
    let wifi = 0;
    let wired = 0;
    for (const c of clients) {
      if (c.connectionType === 'wifi') wifi += 1;
      else wired += 1;
    }
    return { all: clients.length, wifi, wired };
  }, [clients]);

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clients.filter((c) => {
      if (filter !== 'all' && c.connectionType !== filter) return false;
      if (!q) return true;
      return (
        c.hostname.toLowerCase().includes(q) ||
        c.mac.toLowerCase().includes(q) ||
        (c.ip?.toLowerCase().includes(q) ?? false) ||
        (c.ssid?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [clients, filter, search]);

  const handleCopyMac = async (mac: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(mac);
      setCopiedMac(mac);
      setTimeout(() => setCopiedMac((prev) => (prev === mac ? null : prev)), 1500);
    } catch {
      // ignore
    }
  };

  const handleSaveLease = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!leaseForm) return;
    setSaving(true);
    setError(null);
    try {
      const res = await window.openwrtApi.saveStaticLease(profileId, leaseForm);
      if (!res.ok) {
        setError(res.error ?? 'Failed to save static DHCP lease.');
        return;
      }
      setLeaseForm(null);
      notify('success', 'Static DHCP reservation saved.');
      await loadAll();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Clients & Static DHCP</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Monitor active Wi-Fi/wired stations, reserve static IPs, or disconnect wireless clients.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setTab('active')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                tab === 'active'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Active ({clients.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('static')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                tab === 'static'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Static Leases ({staticLeases.length})
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setTab('static');
              setLeaseForm({ name: '', mac: '', ip: '', leasetime: '12h' });
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Static IP
          </button>

          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {leaseForm && (
        <form
          onSubmit={handleSaveLease}
          className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-sky-500/40 bg-white p-4 dark:bg-slate-900/80"
        >
          <input
            type="text"
            required
            value={leaseForm.name}
            onChange={(e) => setLeaseForm((p) => (p ? { ...p, name: e.target.value } : p))}
            placeholder="Hostname (e.g. office-printer)"
            className="min-w-[160px] flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            required
            value={leaseForm.mac}
            onChange={(e) => setLeaseForm((p) => (p ? { ...p, mac: e.target.value } : p))}
            placeholder="MAC (AA:BB:CC:DD:EE:FF)"
            className="w-44 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            required
            value={leaseForm.ip}
            onChange={(e) => setLeaseForm((p) => (p ? { ...p, ip: e.target.value } : p))}
            placeholder="Static IP (192.168.1.50)"
            className="w-40 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <button
            type="button"
            onClick={() => setLeaseForm(null)}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Static Lease'}
          </button>
        </form>
      )}

      {tab === 'active' ? (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900">
              {(
                [
                  { id: 'all', label: `All (${counts.all})` },
                  { id: 'wifi', label: `Wireless (${counts.wifi})` },
                  { id: 'wired', label: `Wired / DHCP (${counts.wired})` },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setFilter(item.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                    filter === item.id
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="relative w-full max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search hostname, IP, MAC, SSID..."
                className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
          </div>

          <div className="flex-1 overflow-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/70">
            {filteredClients.length === 0 ? (
              <div className="flex h-full min-h-[200px] flex-col items-center justify-center p-8 text-center">
                <Laptop className="mb-2 h-8 w-8 text-slate-400" />
                <p className="text-sm font-medium">
                  {loading ? 'Loading connected clients...' : 'No connected clients found'}
                </p>
              </div>
            ) : (
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                  <tr>
                    <th className="px-4 py-3">Device</th>
                    <th className="px-4 py-3">IPv4 Address</th>
                    <th className="px-4 py-3">MAC Address</th>
                    <th className="px-4 py-3">Connection</th>
                    <th className="px-4 py-3">Signal / Rate</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredClients.map((client) => {
                    const existingStatic = staticByMac.get(client.mac.toUpperCase());
                    return (
                    <tr key={client.mac} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-2.5 font-medium">
                        <div className="flex items-center gap-1.5">
                          <span>{client.hostname}</span>
                          {existingStatic && (
                            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                              Static
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 font-mono">{client.ip ?? '-'}</td>
                      <td className="px-4 py-2.5">
                        <button
                          type="button"
                          onClick={() => void handleCopyMac(client.mac)}
                          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[11px] hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          {client.mac}
                          {copiedMac === client.mac ? (
                            <Check className="h-3 w-3 text-emerald-500" />
                          ) : (
                            <Copy className="h-3 w-3 opacity-50" />
                          )}
                        </button>
                      </td>
                      <td className="px-4 py-2.5">
                        {client.connectionType === 'wifi' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2 py-0.5 text-[11px] font-medium text-sky-700 dark:text-sky-300">
                            <Wifi className="h-3 w-3" />
                            {client.band ? `${client.band} • ` : ''}
                            {client.ssid || 'Wi-Fi'}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            <Cable className="h-3 w-3" />
                            Wired / DHCP
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px]">
                        {client.signalDbm !== undefined ? (
                          <div>
                            <span className={`font-semibold ${getSignalColor(client.signalDbm)}`}>
                              {client.signalDbm} dBm
                            </span>
                            {(client.rxRateMbps || client.txRateMbps) && (
                              <div className="text-[10px] text-slate-400">
                                {client.rxRateMbps ? `↓${client.rxRateMbps}` : ''}
                                {client.rxRateMbps && client.txRateMbps ? ' / ' : ''}
                                {client.txRateMbps ? `↑${client.txRateMbps}` : ''} Mbps
                              </div>
                            )}
                          </div>
                        ) : client.leaseExpiresIn !== undefined ? (
                          <span className="text-slate-400">
                            Lease: {formatUptime(client.leaseExpiresIn)}
                          </span>
                        ) : (
                          '-'
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleWake(client.mac, client.hostname)}
                            title="Send Wake-on-LAN packet"
                            className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                          >
                            <Zap className="h-3 w-3 text-amber-500" />
                            Wake
                          </button>
                          {client.ip && (
                            <button
                              type="button"
                              onClick={() =>
                                setLeaseForm(
                                  existingStatic
                                    ? { ...existingStatic }
                                    : {
                                        name: client.hostname,
                                        mac: client.mac,
                                        ip: client.ip!,
                                        leasetime: '12h',
                                      },
                                )
                              }
                              title={existingStatic ? 'Edit Static DHCP IP' : 'Reserve Static DHCP IP'}
                              className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                            >
                              <Bookmark className="h-3 w-3" />
                              {existingStatic ? 'Edit Static' : 'Make Static'}
                            </button>
                          )}
                          {client.connectionType === 'wifi' && client.wifiDevice && (
                            <button
                              type="button"
                              onClick={() => void handleKick(client)}
                              title="Disconnect Wi-Fi client"
                              className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
                            >
                              <UserX className="h-3 w-3" />
                              Kick
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </>
      ) : (
        <div className="flex-1 overflow-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/70">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-900">
              <tr>
                <th className="px-4 py-3">Hostname</th>
                <th className="px-4 py-3">MAC Address</th>
                <th className="px-4 py-3">Reserved IPv4</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {staticLeases.map((lease) => (
                <tr key={lease.section}>
                  <td className="px-4 py-2.5 font-medium">{lease.name}</td>
                  <td className="px-4 py-2.5 font-mono">{lease.mac}</td>
                  <td className="px-4 py-2.5 font-mono">{lease.ip}</td>
                  <td className="px-4 py-2.5 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleWake(lease.mac, lease.name)}
                        title="Send Wake-on-LAN packet"
                        className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                      >
                        <Zap className="h-3 w-3 text-amber-500" />
                        Wake
                      </button>
                      <button
                        type="button"
                        onClick={() => setLeaseForm({ ...lease })}
                        className="rounded p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteLease(lease)}
                        className="rounded p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
