import React, { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, RefreshCw, RotateCw, Route, Trash2 } from 'lucide-react';
import type { PbrPolicyInput, PbrPolicyRule, PbrSnapshot } from '../shared/types';
import { useFeedback } from './FeedbackContext';

interface PbrViewProps {
  profileId: string;
}

export const PbrView: React.FC<PbrViewProps> = ({ profileId }) => {
  const { confirm, notify } = useFeedback();
  const [data, setData] = useState<PbrSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reloadingPbr, setReloadingPbr] = useState(false);
  const [form, setForm] = useState<PbrPolicyInput>({
    name: '',
    enabled: true,
    srcAddr: '',
    srcPort: '',
    destAddr: '',
    destPort: '',
    proto: '',
    interface: 'wan',
  });
  const [error, setError] = useState<string | null>(null);

  const loadPbr = useCallback(async () => {
    setLoading(true);
    try {
      const res = await window.openwrtApi.fetchPbr(profileId);
      if (res.ok) {
        setData(res.data);
        setError(null);
        if (res.data.interfaces.length > 0 && !res.data.interfaces.includes(form.interface)) {
          setForm((p) => ({ ...p, interface: res.data.interfaces[0] }));
        }
      } else {
        setError(res.error);
      }
    } finally {
      setLoading(false);
    }
  }, [profileId, form.interface]);

  useEffect(() => {
    setData(null);
    void loadPbr();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileId]);

  const handleSave = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await window.openwrtApi.savePbrPolicy(profileId, form);
      if (!res.ok) {
        setError(res.error ?? 'Failed to save PBR rule.');
        return;
      }
      setForm({
        name: '',
        enabled: true,
        srcAddr: '',
        srcPort: '',
        destAddr: '',
        destPort: '',
        proto: '',
        interface: data?.interfaces[0] ?? 'wan',
      });
      await loadPbr();
    } finally {
      setSaving(false);
    }
  };

  const handleToggleRule = async (rule: PbrPolicyRule): Promise<void> => {
    setError(null);
    const res = await window.openwrtApi.savePbrPolicy(profileId, {
      section: rule.section,
      name: rule.name,
      enabled: !rule.enabled,
      srcAddr: rule.srcAddr,
      srcPort: rule.srcPort,
      destAddr: rule.destAddr,
      destPort: rule.destPort,
      proto: rule.proto,
      interface: rule.interface,
    });
    if (!res.ok) {
      setError(res.error ?? 'Failed to toggle PBR rule.');
      return;
    }
    await loadPbr();
  };

  const handleDelete = async (rule: PbrPolicyRule): Promise<void> => {
    const ok = await confirm({
      title: `Delete PBR policy "${rule.name}"?`,
      message: `Remove policy routing rule "${rule.name}" (${rule.interface})?`,
      confirmLabel: 'Delete Policy',
    });
    if (!ok) return;
    setError(null);
    const res = await window.openwrtApi.deletePbrPolicy(profileId, rule.section);
    if (!res.ok) {
      setError(res.error ?? 'Failed to delete PBR rule.');
      return;
    }
    notify('success', `Deleted PBR policy "${rule.name}".`);
    await loadPbr();
  };

  const handleReloadService = async (): Promise<void> => {
    setReloadingPbr(true);
    setError(null);
    try {
      const res = await window.openwrtApi.serviceAction(profileId, 'pbr', 'restart');
      if (!res.ok) {
        setError(res.error ?? 'Failed to restart pbr service.');
        return;
      }
      await loadPbr();
    } finally {
      setReloadingPbr(false);
    }
  };

  if (data && !data.installed) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <div className="max-w-md rounded-2xl border border-dashed border-slate-300 bg-white/70 p-8 text-center dark:border-slate-800 dark:bg-slate-900/50">
          <Route className="mx-auto mb-3 h-9 w-9 text-slate-400" />
          <h2 className="text-base font-semibold">Policy Routing (pbr) Not Installed</h2>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            This router does not have the <span className="font-mono">pbr</span> package
            configured. Install <span className="font-mono">pbr</span> on OpenWrt to manage
            domain and subnet routing policies here.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-lg font-semibold tracking-tight">Policy Routing (pbr)</h1>
            {data && (
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                  data.serviceRunning
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                }`}
              >
                {data.serviceRunning ? 'Service Running' : 'Service Stopped'}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Route specific domains, CIDRs, or LAN subnets through WAN, WireGuard, or V2Ray tunnels.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleReloadService()}
            disabled={reloadingPbr}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <RotateCw className={`h-3.5 w-3.5 ${reloadingPbr ? 'animate-spin' : ''}`} />
            Reload PBR
          </button>
          <button
            type="button"
            onClick={() => void loadPbr()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="grid flex-1 grid-cols-1 gap-4 overflow-hidden lg:grid-cols-12">
        {/* Policy Table */}
        <div className="flex-1 overflow-auto rounded-xl border border-slate-200 bg-white lg:col-span-8 dark:border-slate-800 dark:bg-slate-900/70">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">Policy</th>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3">Destination / Domains</th>
                <th className="px-4 py-3">Target</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {(data?.policies ?? []).map((rule) => (
                <tr key={rule.section} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={rule.enabled}
                        onChange={() => void handleToggleRule(rule)}
                        title="Toggle enabled"
                      />
                      <span className={`font-medium ${rule.enabled ? '' : 'opacity-50 line-through'}`}>
                        {rule.name}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {rule.srcAddr || 'any'}
                    {rule.srcPort ? ` :${rule.srcPort}` : ''}
                  </td>
                  <td className="max-w-[260px] truncate px-4 py-3 font-mono text-[11px]">
                    {rule.destAddr || 'any'}
                    {rule.destPort ? ` :${rule.destPort}` : ''}
                  </td>
                  <td className="px-4 py-3">
                    <span className="rounded bg-sky-500/15 px-2 py-0.5 font-mono text-[11px] font-medium text-sky-700 dark:text-sky-300">
                      {rule.interface}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setForm({
                            section: rule.section,
                            name: rule.name,
                            enabled: rule.enabled,
                            srcAddr: rule.srcAddr ?? '',
                            srcPort: rule.srcPort ?? '',
                            destAddr: rule.destAddr ?? '',
                            destPort: rule.destPort ?? '',
                            proto: rule.proto ?? '',
                            interface: rule.interface,
                          })
                        }
                        className="rounded p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(rule)}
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

        {/* Add / Edit Policy Form */}
        <form
          onSubmit={handleSave}
          className="space-y-3 overflow-y-auto rounded-xl border border-slate-200 bg-white p-4 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900/70"
        >
          <h2 className="text-sm font-semibold">
            {form.section ? 'Edit Policy Rule' : 'Add Policy Rule'}
          </h2>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Rule Name
            </label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="e.g. Custom_Domains"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Source IP / Subnet
              </label>
              <input
                type="text"
                value={form.srcAddr ?? ''}
                onChange={(e) => setForm((p) => ({ ...p, srcAddr: e.target.value }))}
                placeholder="192.168.1.0/24"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Source Port (optional)
              </label>
              <input
                type="text"
                value={form.srcPort ?? ''}
                onChange={(e) => setForm((p) => ({ ...p, srcPort: e.target.value }))}
                placeholder="8080 or 1000-2000"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Destination IPs / Domains
            </label>
            <input
              type="text"
              value={form.destAddr ?? ''}
              onChange={(e) => setForm((p) => ({ ...p, destAddr: e.target.value }))}
              placeholder="example.com or 1.2.3.4/24"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Target Interface / Tunnel
            </label>
            <select
              value={form.interface}
              onChange={(e) => setForm((p) => ({ ...p, interface: e.target.value }))}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-950"
            >
              {(data?.interfaces ?? ['wan']).map((iface) => (
                <option key={iface} value={iface}>
                  {iface}
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={form.enabled}
              onChange={(e) => setForm((p) => ({ ...p, enabled: e.target.checked }))}
            />
            Rule Enabled
          </label>
          <div className="flex gap-2 pt-1">
            {form.section && (
              <button
                type="button"
                onClick={() =>
                  setForm({
                    name: '',
                    enabled: true,
                    srcAddr: '',
                    srcPort: '',
                    destAddr: '',
                    destPort: '',
                    proto: '',
                    interface: data?.interfaces[0] ?? 'wan',
                  })
                }
                className="flex-1 rounded-lg border border-slate-200 py-2 text-xs font-medium dark:border-slate-700"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-sky-600 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-60"
            >
              <Plus className="h-3.5 w-3.5" />
              {saving ? 'Applying...' : form.section ? 'Update & Reload' : 'Add & Reload'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
