import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Power, RefreshCw, RotateCw, Search } from 'lucide-react';
import type { InitServiceInfo, ServiceActionType } from '../shared/types';

interface ServicesViewProps {
  profileId: string;
}

const CRITICAL_SERVICES = new Set(['network', 'uhttpd', 'firewall', 'dropbear', 'rpcd']);

export const ServicesView: React.FC<ServicesViewProps> = ({ profileId }) => {
  const [services, setServices] = useState<InitServiceInfo[]>([]);
  const [filter, setFilter] = useState<'all' | 'running' | 'enabled'>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [busySvc, setBusySvc] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ name: string; action: ServiceActionType } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadServices = useCallback(async () => {
    setLoading(true);
    try {
      const res = await window.openwrtApi.fetchServices(profileId);
      if (res.ok) {
        setServices(res.data);
        setError(null);
      } else {
        setError(res.error);
      }
    } finally {
      setLoading(false);
    }
  }, [profileId]);

  useEffect(() => {
    setServices([]);
    void loadServices();
  }, [loadServices]);

  const execute = async (name: string, action: ServiceActionType): Promise<void> => {
    setConfirm(null);
    setBusySvc(name);
    setError(null);
    try {
      const res = await window.openwrtApi.serviceAction(profileId, name, action);
      if (!res.ok) setError(res.error ?? `Failed to ${action} ${name}`);
      await loadServices();
    } finally {
      setBusySvc(null);
    }
  };

  const triggerAction = (name: string, action: ServiceActionType): void => {
    if (CRITICAL_SERVICES.has(name) && (action === 'stop' || action === 'restart' || action === 'disable')) {
      setConfirm({ name, action });
      return;
    }
    void execute(name, action);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return services.filter((s) => {
      if (filter === 'running' && !s.running) return false;
      if (filter === 'enabled' && !s.enabled) return false;
      if (q && !s.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [services, filter, search]);

  return (
    <div className="flex h-full flex-col overflow-hidden p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">System Services</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Start, stop, restart, and configure startup autostart for <span className="font-mono">/etc/init.d</span> services.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadServices()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {confirm && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
            <span>
              <span className="font-mono font-semibold">{confirm.name}</span> is a critical router
              service. Running <span className="font-semibold">{confirm.action}</span> may disrupt
              your active management connection.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirm(null)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void execute(confirm.name, confirm.action)}
              className="rounded-lg bg-amber-600 px-3 py-1 font-semibold text-white hover:bg-amber-500"
            >
              Confirm {confirm.action}
            </button>
          </div>
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900">
          {(['all', 'running', 'enabled'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition ${
                filter === tab
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter services..."
            className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900"
          />
        </div>
      </div>

      <div className="flex-1 overflow-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/70">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
            <tr>
              <th className="px-4 py-3">Service</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Autostart</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {filtered.map((svc) => {
              const isBusy = busySvc === svc.name;
              return (
                <tr key={svc.name} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-2.5 font-mono font-semibold">{svc.name}</td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        svc.running
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          svc.running ? 'bg-emerald-500' : 'bg-slate-400'
                        }`}
                      />
                      {svc.running ? 'Running' : 'Stopped'}
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        triggerAction(svc.name, svc.enabled ? 'disable' : 'enable')
                      }
                      className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                        svc.enabled
                          ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                          : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {svc.enabled ? 'Enabled' : 'Disabled'}
                    </button>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => triggerAction(svc.name, 'restart')}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800"
                      >
                        <RotateCw className={`h-3 w-3 ${isBusy ? 'animate-spin' : ''}`} />
                        Restart
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => triggerAction(svc.name, svc.running ? 'stop' : 'start')}
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium ${
                          svc.running
                            ? 'border border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300'
                            : 'border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                        }`}
                      >
                        <Power className="h-3 w-3" />
                        {svc.running ? 'Stop' : 'Start'}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
