import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Eye,
  EyeOff,
  Globe,
  Network,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  RotateCw,
  Route,
  Search,
  Trash2,
} from 'lucide-react';
import { formatBytes, formatUptime } from '../shared/format';
import type {
  CustomDnsDomainInput,
  InterfaceSaveInput,
  InterfacesSnapshot,
  LogicalInterfaceInfo,
  StaticRouteInput,
} from '../shared/types';
import { useFeedback } from './FeedbackContext';

interface InterfacesViewProps {
  profileId: string;
}

export const InterfacesView: React.FC<InterfacesViewProps> = ({ profileId }) => {
  const { confirm, notify } = useFeedback();
  const [data, setData] = useState<InterfacesSnapshot | null>(null);
  const [showPppPw, setShowPppPw] = useState(false);
  const [tab, setTab] = useState<'interfaces' | 'routes' | 'dns'>('interfaces');
  const [routeSearch, setRouteSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [busyIface, setBusyIface] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    iface: LogicalInterfaceInfo;
    action: 'reconnect' | 'up' | 'down';
  } | null>(null);
  const [ifaceForm, setIfaceForm] = useState<InterfaceSaveInput | null>(null);
  const [routeForm, setRouteForm] = useState<StaticRouteInput | null>(null);
  const [dnsForm, setDnsForm] = useState<CustomDnsDomainInput | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await window.openwrtApi.fetchInterfaces(profileId);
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
    setIfaceForm(null);
    setRouteForm(null);
    setDnsForm(null);
    void loadData();
  }, [loadData]);

  const executeAction = async (ifaceName: string, action: 'reconnect' | 'up' | 'down'): Promise<void> => {
    setConfirmAction(null);
    setBusyIface(ifaceName);
    setError(null);
    try {
      const res = await window.openwrtApi.interfaceAction(profileId, ifaceName, action);
      if (!res.ok) setError(res.error ?? `Failed to ${action} ${ifaceName}`);
      await loadData();
    } finally {
      setBusyIface(null);
    }
  };

  const requestAction = (iface: LogicalInterfaceInfo, action: 'reconnect' | 'up' | 'down'): void => {
    if ((iface.name === 'wan' || iface.name === 'lan') && action !== 'up') {
      setConfirmAction({ iface, action });
      return;
    }
    void executeAction(iface.name, action);
  };

  const handleSaveInterface = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!ifaceForm) return;
    setSaving(true);
    setError(null);
    try {
      const res = await window.openwrtApi.saveInterfaceConfig(profileId, ifaceForm);
      if (!res.ok) {
        setError(res.error ?? 'Failed to save interface.');
        return;
      }
      setIfaceForm(null);
      notify('success', 'Interface configuration saved.');
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  const handleSaveRoute = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!routeForm) return;
    setSaving(true);
    setError(null);
    try {
      const res = await window.openwrtApi.saveStaticRoute(profileId, routeForm);
      if (!res.ok) {
        setError(res.error ?? 'Failed to save route.');
        return;
      }
      setRouteForm(null);
      notify('success', 'Static route saved.');
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDns = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!dnsForm) return;
    setSaving(true);
    setError(null);
    try {
      const res = await window.openwrtApi.saveDnsDomain(profileId, dnsForm);
      if (!res.ok) {
        setError(res.error ?? 'Failed to save DNS entry.');
        return;
      }
      setDnsForm(null);
      notify('success', 'Local DNS host saved.');
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  const filteredRoutes = useMemo(() => {
    const routes = data?.routes ?? [];
    const q = routeSearch.trim().toLowerCase();
    if (!q) return routes;
    return routes.filter(
      (r) =>
        r.interface.toLowerCase().includes(q) ||
        r.target.toLowerCase().includes(q) ||
        r.nexthop.toLowerCase().includes(q) ||
        (r.source?.toLowerCase().includes(q) ?? false),
    );
  }, [data, routeSearch]);

  const cfgMap = useMemo(
    () => new Map((data?.configuredInterfaces ?? []).map((c) => [c.section, c])),
    [data],
  );

  return (
    <div className="flex h-full flex-col overflow-hidden p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Interfaces, Routes & DNS</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Create, edit, restart, or delete interfaces, static IPv4 routes, and local DNS hostnames.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setTab('interfaces')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                tab === 'interfaces'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Network className="h-3.5 w-3.5" />
              Interfaces ({data?.interfaces.length ?? 0})
            </button>
            <button
              type="button"
              onClick={() => setTab('routes')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                tab === 'routes'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Route className="h-3.5 w-3.5" />
              Routes ({data?.routes.length ?? 0})
            </button>
            <button
              type="button"
              onClick={() => setTab('dns')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                tab === 'dns'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Globe className="h-3.5 w-3.5" />
              DNS Hosts ({data?.dnsDomains?.length ?? 0})
            </button>
          </div>

          {tab === 'interfaces' && (
            <button
              type="button"
              onClick={() =>
                setIfaceForm({
                  name: '',
                  proto: 'dhcp',
                  device: data?.availableDevices?.[0] ?? 'eth0',
                  ipaddr: '',
                  netmask: '255.255.255.0',
                  gateway: '',
                  dns: '',
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Interface
            </button>
          )}
          {tab === 'routes' && (
            <button
              type="button"
              onClick={() =>
                setRouteForm({
                  interface: data?.interfaces[0]?.name ?? 'wan',
                  target: '',
                  netmask: '255.255.255.0',
                  gateway: '',
                  metric: '0',
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Static Route
            </button>
          )}
          {tab === 'dns' && (
            <button
              type="button"
              onClick={() => setDnsForm({ name: '', ip: '' })}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
            >
              <Plus className="h-3.5 w-3.5" />
              Add DNS Host
            </button>
          )}

          <button
            type="button"
            onClick={() => void loadData()}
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

      {confirmAction && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
            <span>
              Changing <span className="font-mono font-semibold">{confirmAction.iface.name}</span> (
              {confirmAction.action}) may briefly interrupt your connection. Continue?
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmAction(null)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void executeAction(confirmAction.iface.name, confirmAction.action)}
              className="rounded-lg bg-amber-600 px-3 py-1 font-semibold text-white hover:bg-amber-500"
            >
              Confirm {confirmAction.action}
            </button>
          </div>
        </div>
      )}

      {/* Inline Editor Forms */}
      {tab === 'interfaces' && ifaceForm && (
        <form
          onSubmit={handleSaveInterface}
          className="mb-4 grid grid-cols-1 gap-3 rounded-xl border border-sky-500/40 bg-white p-4 sm:grid-cols-6 dark:bg-slate-900/80"
        >
          <input
            type="text"
            required
            disabled={Boolean(ifaceForm.section)}
            value={ifaceForm.name}
            onChange={(e) => setIfaceForm((p) => (p ? { ...p, name: e.target.value } : p))}
            placeholder="Name (e.g. iot)"
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950"
          />
          <select
            value={ifaceForm.proto}
            onChange={(e) =>
              setIfaceForm((p) =>
                p ? { ...p, proto: e.target.value as InterfaceSaveInput['proto'] } : p,
              )
            }
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="dhcp">DHCP Client</option>
            <option value="static">Static IPv4</option>
            <option value="pppoe">PPPoE</option>
            <option value="none">Unmanaged</option>
          </select>
          <input
            type="text"
            list="openbox-net-devices"
            value={ifaceForm.device ?? ''}
            onChange={(e) => setIfaceForm((p) => (p ? { ...p, device: e.target.value } : p))}
            placeholder="Device (eth0, br-lan)"
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <datalist id="openbox-net-devices">
            {(data?.availableDevices ?? []).map((dev) => (
              <option key={dev} value={dev} />
            ))}
          </datalist>
          {ifaceForm.proto === 'static' && (
            <>
              <input
                type="text"
                required
                value={ifaceForm.ipaddr ?? ''}
                onChange={(e) => setIfaceForm((p) => (p ? { ...p, ipaddr: e.target.value } : p))}
                placeholder="IP (192.168.50.1)"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="text"
                value={ifaceForm.netmask ?? '255.255.255.0'}
                onChange={(e) => setIfaceForm((p) => (p ? { ...p, netmask: e.target.value } : p))}
                placeholder="Netmask"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="text"
                value={ifaceForm.gateway ?? ''}
                onChange={(e) => setIfaceForm((p) => (p ? { ...p, gateway: e.target.value } : p))}
                placeholder="Gateway (optional)"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </>
          )}
          {ifaceForm.proto === 'pppoe' && (
            <>
              <input
                type="text"
                required
                value={ifaceForm.pppUsername ?? ''}
                onChange={(e) =>
                  setIfaceForm((p) => (p ? { ...p, pppUsername: e.target.value } : p))
                }
                placeholder="PPPoE Username"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <div className="relative sm:col-span-2">
                <input
                  type={showPppPw ? 'text' : 'password'}
                  value={ifaceForm.pppPassword ?? ''}
                  onChange={(e) =>
                    setIfaceForm((p) => (p ? { ...p, pppPassword: e.target.value } : p))
                  }
                  placeholder={
                    ifaceForm.section
                      ? 'PPPoE Password (blank to keep)'
                      : 'PPPoE Password'
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-2.5 pr-8 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <button
                  type="button"
                  onClick={() => setShowPppPw((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400"
                >
                  {showPppPw ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
            </>
          )}
          <div className="flex flex-wrap items-center gap-2 sm:col-span-6">
            {ifaceForm.proto === 'static' && (
              <input
                type="text"
                value={ifaceForm.dns ?? ''}
                onChange={(e) => setIfaceForm((p) => (p ? { ...p, dns: e.target.value } : p))}
                placeholder="Custom DNS servers (space separated, optional)"
                className="min-w-[200px] flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            )}
            <input
              type="number"
              value={ifaceForm.mtu ?? ''}
              onChange={(e) => setIfaceForm((p) => (p ? { ...p, mtu: e.target.value } : p))}
              placeholder="MTU (opt, e.g. 1500)"
              className="w-40 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="ml-auto flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIfaceForm(null)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-60"
              >
                {saving ? 'Applying...' : 'Save Interface'}
              </button>
            </div>
          </div>
        </form>
      )}

      {tab === 'routes' && routeForm && (
        <form
          onSubmit={handleSaveRoute}
          className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-sky-500/40 bg-white p-4 dark:bg-slate-900/80"
        >
          <select
            value={routeForm.interface}
            onChange={(e) => setRouteForm((p) => (p ? { ...p, interface: e.target.value } : p))}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            {(data?.interfaces ?? []).map((i) => (
              <option key={i.name} value={i.name}>
                {i.name}
              </option>
            ))}
          </select>
          <input
            type="text"
            required
            value={routeForm.target}
            onChange={(e) => setRouteForm((p) => (p ? { ...p, target: e.target.value } : p))}
            placeholder="Target IP/Network (e.g. 10.50.0.0)"
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            value={routeForm.netmask ?? ''}
            onChange={(e) => setRouteForm((p) => (p ? { ...p, netmask: e.target.value } : p))}
            placeholder="Netmask (255.255.255.0)"
            className="w-36 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            value={routeForm.gateway ?? ''}
            onChange={(e) => setRouteForm((p) => (p ? { ...p, gateway: e.target.value } : p))}
            placeholder="Gateway IP"
            className="w-36 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <button
            type="button"
            onClick={() => setRouteForm(null)}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
          >
            Save Route
          </button>
        </form>
      )}

      {tab === 'dns' && dnsForm && (
        <form
          onSubmit={handleSaveDns}
          className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-sky-500/40 bg-white p-4 dark:bg-slate-900/80"
        >
          <input
            type="text"
            required
            value={dnsForm.name}
            onChange={(e) => setDnsForm((p) => (p ? { ...p, name: e.target.value } : p))}
            placeholder="Hostname (e.g. nas.local)"
            className="min-w-[200px] flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            required
            value={dnsForm.ip}
            onChange={(e) => setDnsForm((p) => (p ? { ...p, ip: e.target.value } : p))}
            placeholder="IP Address (e.g. 192.168.1.50)"
            className="min-w-[180px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <button
            type="button"
            onClick={() => setDnsForm(null)}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
          >
            Save DNS Host
          </button>
        </form>
      )}

      {tab === 'interfaces' && (
        <div className="flex-1 overflow-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/70">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">Interface</th>
                <th className="px-4 py-3">Protocol / Device</th>
                <th className="px-4 py-3">IPv4 Address</th>
                <th className="px-4 py-3">Traffic</th>
                <th className="px-4 py-3">Uptime</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {(data?.interfaces ?? []).map((iface) => {
                const isBusy = busyIface === iface.name;
                const cfg = cfgMap.get(iface.name);
                return (
                  <tr key={iface.name} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2 w-2 rounded-full ${
                            iface.up ? 'bg-emerald-500' : 'bg-rose-500'
                          }`}
                        />
                        <span className="font-mono font-semibold">{iface.name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{iface.proto}</div>
                      <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {iface.l3Device || iface.device || '-'}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono">
                      <div>{iface.ipv4Addresses.join(', ') || '-'}</div>
                      {iface.gateway && (
                        <div className="text-[11px] text-slate-500">GW: {iface.gateway}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px]">
                      <div>↓ {formatBytes(iface.rxBytes)}</div>
                      <div>↑ {formatBytes(iface.txBytes)}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-500 dark:text-slate-400">
                      {iface.up ? formatUptime(iface.uptimeSeconds) : 'Down'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        {cfg && (
                          <button
                            type="button"
                            onClick={() =>
                              setIfaceForm({
                                section: cfg.section,
                                name: cfg.section,
                                proto: (cfg.proto as InterfaceSaveInput['proto']) || 'dhcp',
                                device: cfg.device,
                                ipaddr: cfg.ipaddr,
                                netmask: cfg.netmask,
                                gateway: cfg.gateway,
                                dns: cfg.dns,
                                mtu: cfg.mtu,
                                pppUsername: cfg.username,
                              })
                            }
                            title="Edit UCI config"
                            className="rounded border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => requestAction(iface, 'reconnect')}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800"
                        >
                          <RotateCw className={`h-3 w-3 ${isBusy ? 'animate-spin' : ''}`} />
                          Restart
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => requestAction(iface, iface.up ? 'down' : 'up')}
                          className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium ${
                            iface.up
                              ? 'border border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300'
                              : 'border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                          }`}
                        >
                          <Power className="h-3 w-3" />
                          {iface.up ? 'Stop' : 'Start'}
                        </button>
                        {iface.name !== 'loopback' && iface.name !== 'lan' && iface.name !== 'wan' && (
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await confirm({
                                title: `Delete interface "${iface.name}"?`,
                                message: `Remove UCI network interface "${iface.name}" and reload network?`,
                                confirmLabel: 'Delete Interface',
                                tone: 'danger',
                              });
                              if (!ok) return;
                              const res = await window.openwrtApi.deleteInterfaceConfig(
                                profileId,
                                iface.name,
                              );
                              if (!res.ok) {
                                setError(res.error ?? 'Failed to delete interface.');
                                return;
                              }
                              notify('success', `Deleted interface "${iface.name}".`);
                              await loadData();
                            }}
                            title="Delete interface"
                            className="rounded border border-slate-200 p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:hover:bg-rose-950/40"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'routes' && (
        <div className="flex flex-1 flex-col gap-3 overflow-hidden">
          {(data?.staticRoutes?.length ?? 0) > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900/70">
              <h3 className="mb-2 text-[11px] font-semibold uppercase text-slate-500">
                Configured Static Routes
              </h3>
              <div className="flex flex-wrap gap-2">
                {data!.staticRoutes!.map((sr) => (
                  <div
                    key={sr.section}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] dark:border-slate-800 dark:bg-slate-950"
                  >
                    <span>
                      {sr.target}
                      {sr.netmask ? `/${sr.netmask}` : ''} → {sr.gateway || sr.interface}
                    </span>
                    <button
                      type="button"
                      title="Edit static route"
                      onClick={() => setRouteForm({ ...sr })}
                      className="text-slate-400 hover:text-sky-500"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      title="Delete static route"
                      onClick={async () => {
                        const ok = await confirm({
                          title: 'Delete static route?',
                          message: `Remove static route to ${sr.target}?`,
                          confirmLabel: 'Delete Route',
                        });
                        if (!ok) return;
                        const res = await window.openwrtApi.deleteStaticRoute(
                          profileId,
                          sr.section,
                        );
                        if (!res.ok) {
                          setError(res.error ?? 'Failed to delete route.');
                          return;
                        }
                        notify('success', 'Static route deleted.');
                        await loadData();
                      }}
                      className="text-rose-500 hover:text-rose-600"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/70">
            <div className="border-b border-slate-200 p-3 dark:border-slate-800">
              <div className="relative max-w-sm">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={routeSearch}
                  onChange={(e) => setRouteSearch(e.target.value)}
                  placeholder="Filter active routes..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>
            <div className="flex-1 overflow-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                  <tr>
                    <th className="px-4 py-3">Destination</th>
                    <th className="px-4 py-3">Next Hop</th>
                    <th className="px-4 py-3">Interface</th>
                    <th className="px-4 py-3">Metric</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredRoutes.map((route, idx) => (
                    <tr key={`${route.interface}-${route.target}-${idx}`}>
                      <td className="px-4 py-2 font-mono font-medium">
                        {route.target}/{route.mask}
                      </td>
                      <td className="px-4 py-2 font-mono">{route.nexthop}</td>
                      <td className="px-4 py-2">
                        <span className="rounded bg-sky-500/15 px-2 py-0.5 font-mono text-[11px] text-sky-700 dark:text-sky-300">
                          {route.interface}
                        </span>
                      </td>
                      <td className="px-4 py-2 font-mono text-slate-500">{route.metric ?? 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'dns' && (
        <div className="flex-1 overflow-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/70">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-900">
              <tr>
                <th className="px-4 py-3">Hostname / Domain</th>
                <th className="px-4 py-3">Resolved IPv4</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {(data?.dnsDomains ?? []).length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-4 py-8 text-center text-slate-500">
                    No custom local DNS hostnames configured. Click Add DNS Host to create one.
                  </td>
                </tr>
              ) : (
                data!.dnsDomains!.map((d) => (
                  <tr key={d.section}>
                    <td className="px-4 py-2.5 font-mono font-medium">{d.name}</td>
                    <td className="px-4 py-2.5 font-mono">{d.ip}</td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          title="Edit DNS host"
                          onClick={() => setDnsForm({ ...d })}
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Delete DNS host"
                          onClick={async () => {
                            const ok = await confirm({
                              title: `Delete "${d.name}"?`,
                              message: `Remove local DNS domain entry ${d.name} (${d.ip})?`,
                              confirmLabel: 'Delete DNS Host',
                            });
                            if (!ok) return;
                            const res = await window.openwrtApi.deleteDnsDomain(
                              profileId,
                              d.section,
                            );
                            if (!res.ok) {
                              setError(res.error ?? 'Failed to delete DNS entry.');
                              return;
                            }
                            notify('success', `Deleted DNS host "${d.name}".`);
                            await loadData();
                          }}
                          className="rounded p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
