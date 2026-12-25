import React, { useCallback, useEffect, useState } from 'react';
import { Flame, Pencil, Plus, RefreshCw, Shield, Trash2 } from 'lucide-react';
import type {
  FirewallRedirectInput,
  FirewallRuleInput,
  FirewallSnapshot,
  FirewallZoneItem,
} from '../shared/types';
import { useFeedback } from './FeedbackContext';

interface FirewallViewProps {
  profileId: string;
}

export const FirewallView: React.FC<FirewallViewProps> = ({ profileId }) => {
  const { confirm, notify } = useFeedback();
  const [data, setData] = useState<FirewallSnapshot | null>(null);
  const [tab, setTab] = useState<'redirects' | 'rules' | 'zones'>('redirects');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [redirectForm, setRedirectForm] = useState<FirewallRedirectInput | null>(null);
  const [ruleForm, setRuleForm] = useState<FirewallRuleInput | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadFirewall = useCallback(async () => {
    setLoading(true);
    try {
      const res = await window.openwrtApi.fetchFirewall(profileId);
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
    setRedirectForm(null);
    setRuleForm(null);
    void loadFirewall();
  }, [loadFirewall]);

  const handleSaveRedirect = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!redirectForm) return;
    setSaving(true);
    setError(null);
    try {
      const res = await window.openwrtApi.saveFirewallRedirect(profileId, redirectForm);
      if (!res.ok) {
        setError(res.error ?? 'Failed to save port forward.');
        return;
      }
      setRedirectForm(null);
      notify('success', 'Port forward rule saved.');
      await loadFirewall();
    } finally {
      setSaving(false);
    }
  };

  const handleSaveRule = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!ruleForm) return;
    setSaving(true);
    setError(null);
    try {
      const res = await window.openwrtApi.saveFirewallRule(profileId, ruleForm);
      if (!res.ok) {
        setError(res.error ?? 'Failed to save firewall rule.');
        return;
      }
      setRuleForm(null);
      notify('success', 'Firewall traffic rule saved.');
      await loadFirewall();
    } finally {
      setSaving(false);
    }
  };

  const handleZoneChange = async (
    zone: FirewallZoneItem,
    patch: Partial<Pick<FirewallZoneItem, 'input' | 'output' | 'forward' | 'masq'>>,
  ): Promise<void> => {
    setError(null);
    const res = await window.openwrtApi.updateFirewallZone(profileId, {
      section: zone.section,
      input: patch.input ?? zone.input,
      output: patch.output ?? zone.output,
      forward: patch.forward ?? zone.forward,
      masq: patch.masq ?? zone.masq,
    });
    if (!res.ok) setError(res.error ?? 'Failed to update zone.');
    else notify('success', `Updated firewall zone "${zone.name}".`);
    await loadFirewall();
  };

  return (
    <div className="flex h-full flex-col overflow-hidden p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Firewall</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Create and manage Port Forwards (DNAT), Traffic Rules, and Zone policies.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setTab('redirects')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
                tab === 'redirects'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Flame className="h-3.5 w-3.5" />
              Port Forwards ({data?.redirects.length ?? 0})
            </button>
            <button
              type="button"
              onClick={() => setTab('rules')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
                tab === 'rules'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Shield className="h-3.5 w-3.5" />
              Traffic Rules ({data?.rules.length ?? 0})
            </button>
            <button
              type="button"
              onClick={() => setTab('zones')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                tab === 'zones'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Zones ({data?.zones.length ?? 0})
            </button>
          </div>

          {tab === 'redirects' && (
            <button
              type="button"
              onClick={() =>
                setRedirectForm({
                  name: '',
                  enabled: true,
                  src: 'wan',
                  srcDport: '',
                  dest: 'lan',
                  destIp: '',
                  destPort: '',
                  proto: 'tcp',
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Port Forward
            </button>
          )}
          {tab === 'rules' && (
            <button
              type="button"
              onClick={() =>
                setRuleForm({
                  name: '',
                  enabled: true,
                  src: 'wan',
                  dest: '',
                  destPort: '',
                  proto: 'tcp',
                  target: 'ACCEPT',
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Traffic Rule
            </button>
          )}

          <button
            type="button"
            onClick={() => void loadFirewall()}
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

      {tab === 'redirects' && redirectForm && (
        <form
          onSubmit={handleSaveRedirect}
          className="mb-4 grid grid-cols-1 gap-2 rounded-xl border border-sky-500/40 bg-white p-4 sm:grid-cols-6 dark:bg-slate-900/80"
        >
          <input
            type="text"
            required
            value={redirectForm.name}
            onChange={(e) => setRedirectForm((p) => (p ? { ...p, name: e.target.value } : p))}
            placeholder="Name (e.g. Web Server)"
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <select
            value={redirectForm.proto}
            onChange={(e) => setRedirectForm((p) => (p ? { ...p, proto: e.target.value } : p))}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="tcp">TCP</option>
            <option value="udp">UDP</option>
            <option value="tcp udp">TCP+UDP</option>
          </select>
          <input
            type="text"
            required
            value={redirectForm.srcDport}
            onChange={(e) => setRedirectForm((p) => (p ? { ...p, srcDport: e.target.value } : p))}
            placeholder="External port (8080)"
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            required
            value={redirectForm.destIp}
            onChange={(e) => setRedirectForm((p) => (p ? { ...p, destIp: e.target.value } : p))}
            placeholder="Internal IP (192.168.1.50)"
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            value={redirectForm.destPort ?? ''}
            onChange={(e) => setRedirectForm((p) => (p ? { ...p, destPort: e.target.value } : p))}
            placeholder="Internal port (80)"
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setRedirectForm(null)}
              className="flex-1 rounded-lg border border-slate-200 py-1.5 text-xs dark:border-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 rounded-lg bg-sky-600 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
            >
              Save
            </button>
          </div>
        </form>
      )}

      {tab === 'rules' && ruleForm && (
        <form
          onSubmit={handleSaveRule}
          className="mb-4 grid grid-cols-1 gap-2 rounded-xl border border-sky-500/40 bg-white p-4 sm:grid-cols-6 dark:bg-slate-900/80"
        >
          <input
            type="text"
            required
            value={ruleForm.name}
            onChange={(e) => setRuleForm((p) => (p ? { ...p, name: e.target.value } : p))}
            placeholder="Rule Name"
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            list="openbox-fw-zones"
            value={ruleForm.src ?? ''}
            onChange={(e) => setRuleForm((p) => (p ? { ...p, src: e.target.value } : p))}
            placeholder="Src zone (wan, lan, *)"
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            list="openbox-fw-zones"
            value={ruleForm.dest ?? ''}
            onChange={(e) => setRuleForm((p) => (p ? { ...p, dest: e.target.value } : p))}
            placeholder="Dest zone (empty=router)"
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <select
            value={ruleForm.proto ?? ''}
            onChange={(e) => setRuleForm((p) => (p ? { ...p, proto: e.target.value } : p))}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="">Any Protocol</option>
            <option value="tcp">TCP</option>
            <option value="udp">UDP</option>
            <option value="tcp udp">TCP + UDP</option>
            <option value="icmp">ICMP (Ping)</option>
          </select>
          <select
            value={ruleForm.target}
            onChange={(e) =>
              setRuleForm((p) =>
                p ? { ...p, target: e.target.value as 'ACCEPT' | 'REJECT' | 'DROP' } : p,
              )
            }
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="ACCEPT">ACCEPT</option>
            <option value="REJECT">REJECT</option>
            <option value="DROP">DROP</option>
          </select>
          <input
            type="text"
            value={ruleForm.srcIp ?? ''}
            onChange={(e) => setRuleForm((p) => (p ? { ...p, srcIp: e.target.value } : p))}
            placeholder="Source IP / CIDR (optional)"
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            value={ruleForm.destIp ?? ''}
            onChange={(e) => setRuleForm((p) => (p ? { ...p, destIp: e.target.value } : p))}
            placeholder="Dest IP / CIDR (optional)"
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            value={ruleForm.destPort ?? ''}
            onChange={(e) => setRuleForm((p) => (p ? { ...p, destPort: e.target.value } : p))}
            placeholder="Dest Port(s) (e.g. 443 or 1000-2000)"
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setRuleForm(null)}
              className="flex-1 rounded-lg border border-slate-200 py-1.5 text-xs dark:border-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 rounded-lg bg-sky-600 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
            >
              Save
            </button>
          </div>
          <datalist id="openbox-fw-zones">
            {(data?.zones ?? []).map((z) => (
              <option key={z.name} value={z.name} />
            ))}
          </datalist>
        </form>
      )}

      {tab === 'redirects' && (
        <div className="flex-1 overflow-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/70">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-900">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Match</th>
                <th className="px-4 py-3">Forward To</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {(data?.redirects ?? []).length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                    No Port Forwards configured yet.
                  </td>
                </tr>
              ) : (
                data!.redirects.map((r) => (
                  <tr key={r.section}>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={r.enabled}
                          title="Toggle port forward"
                          onChange={async () => {
                            setError(null);
                            const res = await window.openwrtApi.saveFirewallRedirect(profileId, {
                              ...r,
                              enabled: !r.enabled,
                            });
                            if (!res.ok) {
                              setError(res.error ?? 'Failed to toggle port forward.');
                              return;
                            }
                            await loadFirewall();
                          }}
                        />
                        <span className={r.enabled ? 'font-medium' : 'opacity-50 line-through'}>
                          {r.name}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 font-mono">
                      {r.src} :{r.srcDport} ({r.proto})
                    </td>
                    <td className="px-4 py-2.5 font-mono">
                      {r.dest} → {r.destIp}:{r.destPort || r.srcDport}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex gap-1">
                        <button
                          type="button"
                          onClick={() => setRedirectForm({ ...r })}
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await confirm({
                              title: `Delete port forward "${r.name}"?`,
                              message: `Remove DNAT redirect ${r.src}:${r.srcDport} → ${r.destIp}?`,
                              confirmLabel: 'Delete Redirect',
                            });
                            if (!ok) return;
                            setError(null);
                            const res = await window.openwrtApi.deleteFirewallRedirect(
                              profileId,
                              r.section,
                            );
                            if (!res.ok) {
                              setError(res.error ?? 'Failed to delete port forward.');
                              return;
                            }
                            notify('success', `Deleted port forward "${r.name}".`);
                            await loadFirewall();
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

      {tab === 'rules' && (
        <div className="flex-1 overflow-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/70">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-900">
              <tr>
                <th className="px-4 py-3">Rule Name</th>
                <th className="px-4 py-3">From → To</th>
                <th className="px-4 py-3">Match</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {(data?.rules ?? []).map((rule) => (
                <tr key={rule.section}>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={rule.enabled}
                        onChange={async () => {
                          setError(null);
                          const res = await window.openwrtApi.saveFirewallRule(profileId, {
                            ...rule,
                            enabled: !rule.enabled,
                          });
                          if (!res.ok) {
                            setError(res.error ?? 'Failed to toggle firewall rule.');
                            return;
                          }
                          await loadFirewall();
                        }}
                      />
                      <span className={rule.enabled ? 'font-medium' : 'opacity-50 line-through'}>
                        {rule.name}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px]">
                    {rule.src || 'any'} → {rule.dest || 'router'}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px]">
                    {[rule.proto, rule.destPort ? `:${rule.destPort}` : '', rule.destIp]
                      .filter(Boolean)
                      .join(' ') || 'any'}
                  </td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`rounded px-2 py-0.5 font-mono text-[11px] font-semibold ${
                        rule.target === 'ACCEPT'
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {rule.target}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <div className="inline-flex gap-1">
                      <button
                        type="button"
                        onClick={() => setRuleForm({ ...rule })}
                        className="rounded p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await confirm({
                            title: `Delete firewall rule "${rule.name}"?`,
                            message: `Permanently delete traffic rule "${rule.name}"?`,
                            confirmLabel: 'Delete Rule',
                          });
                          if (!ok) return;
                          setError(null);
                          const res = await window.openwrtApi.deleteFirewallRule(
                            profileId,
                            rule.section,
                          );
                          if (!res.ok) {
                            setError(res.error ?? 'Failed to delete firewall rule.');
                            return;
                          }
                          notify('success', `Deleted firewall rule "${rule.name}".`);
                          await loadFirewall();
                        }}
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

      {tab === 'zones' && (
        <div className="flex-1 overflow-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/70">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-900">
              <tr>
                <th className="px-4 py-3">Zone</th>
                <th className="px-4 py-3">Networks</th>
                <th className="px-4 py-3">Input</th>
                <th className="px-4 py-3">Output</th>
                <th className="px-4 py-3">Forward</th>
                <th className="px-4 py-3">Masquerade</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {(data?.zones ?? []).map((z) => (
                <tr key={z.section}>
                  <td className="px-4 py-2.5 font-mono font-semibold">{z.name}</td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">
                    {z.networks.join(', ') || '-'}
                  </td>
                  {(['input', 'output', 'forward'] as const).map((field) => (
                    <td key={field} className="px-4 py-2.5">
                      <select
                        value={z[field]}
                        onChange={(e) => void handleZoneChange(z, { [field]: e.target.value })}
                        className="rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-950"
                      >
                        <option value="ACCEPT">ACCEPT</option>
                        <option value="REJECT">REJECT</option>
                        <option value="DROP">DROP</option>
                      </select>
                    </td>
                  ))}
                  <td className="px-4 py-2.5">
                    <input
                      type="checkbox"
                      checked={z.masq}
                      onChange={() => void handleZoneChange(z, { masq: !z.masq })}
                    />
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
