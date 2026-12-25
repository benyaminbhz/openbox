import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  EyeOff,
  Package,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import { formatBytes } from '../shared/format';
import type { DiagToolType, PackageManagerSnapshot, UciChangesSnapshot } from '../shared/types';
import { useFeedback } from './FeedbackContext';

interface ToolsViewProps {
  profileId: string;
}

export const ToolsView: React.FC<ToolsViewProps> = ({ profileId }) => {
  const { confirm, notify } = useFeedback();
  const [subTab, setSubTab] = useState<'diag' | 'packages' | 'cron' | 'system'>('diag');
  const [scriptKind, setScriptKind] = useState<'cron' | 'startup'>('cron');
  const [tool, setTool] = useState<DiagToolType>('ping');
  const [target, setTarget] = useState('1.1.1.1');
  const [sourceIface, setSourceIface] = useState('');
  const [ifaceList, setIfaceList] = useState<string[]>([]);
  const [diagRunning, setDiagRunning] = useState(false);
  const [diagOutput, setDiagOutput] = useState('');

  const [pkgSnap, setPkgSnap] = useState<PackageManagerSnapshot | null>(null);
  const [pkgSearch, setPkgSearch] = useState('');
  const [newPkg, setNewPkg] = useState('');
  const [pkgBusy, setPkgBusy] = useState(false);
  const [pkgLog, setPkgLog] = useState('');

  const [hostname, setHostname] = useState('');
  const [zonename, setZonename] = useState('');
  const [crontab, setCrontab] = useState('');
  const [rcLocal, setRcLocal] = useState('');
  const [newRootPw, setNewRootPw] = useState('');
  const [confirmRootPw, setConfirmRootPw] = useState('');
  const [showRootPw, setShowRootPw] = useState(false);

  const [backupBusy, setBackupBusy] = useState(false);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [uciChanges, setUciChanges] = useState<UciChangesSnapshot | null>(null);
  const [uciBusy, setUciBusy] = useState(false);
  const [confirmReboot, setConfirmReboot] = useState(false);
  const [rebootBusy, setRebootBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSystemData = useCallback(async () => {
    const [ifRes, sysRes] = await Promise.all([
      window.openwrtApi.fetchInterfaces(profileId),
      window.openwrtApi.fetchSystemSettings(profileId),
    ]);
    if (ifRes.ok) {
      setIfaceList(ifRes.data.devices.filter((d) => d.up && d.name !== 'lo').map((d) => d.name));
    }
    if (sysRes.ok) {
      setHostname(sysRes.data.hostname);
      setZonename(sysRes.data.zonename);
      setCrontab(sysRes.data.crontab);
      setRcLocal(sysRes.data.rcLocal ?? '');
    }
  }, [profileId]);

  const loadPackages = useCallback(async () => {
    setPkgBusy(true);
    try {
      const res = await window.openwrtApi.fetchPackages(profileId);
      if (res.ok) setPkgSnap(res.data);
      else setError(res.error);
    } finally {
      setPkgBusy(false);
    }
  }, [profileId]);

  useEffect(() => {
    void loadSystemData();
  }, [loadSystemData]);

  const loadUciChanges = useCallback(async () => {
    setUciBusy(true);
    try {
      const res = await window.openwrtApi.fetchUciChanges(profileId);
      if (res.ok) setUciChanges(res.data);
      else setError(res.error);
    } finally {
      setUciBusy(false);
    }
  }, [profileId]);

  useEffect(() => {
    if (subTab === 'packages' && !pkgSnap && !pkgBusy) {
      void loadPackages();
    }
    if (subTab === 'system' && !uciChanges && !uciBusy) {
      void loadUciChanges();
    }
  }, [subTab, pkgSnap, pkgBusy, loadPackages, uciChanges, uciBusy, loadUciChanges]);

  const filteredPkgs = useMemo(() => {
    const list = pkgSnap?.installed ?? [];
    const q = pkgSearch.trim().toLowerCase();
    return q ? list.filter((p) => p.name.toLowerCase().includes(q)) : list;
  }, [pkgSnap, pkgSearch]);

  const handlePkgAction = async (
    action: 'update' | 'install' | 'remove',
    name?: string,
  ): Promise<void> => {
    if (action === 'remove' && name) {
      const ok = await confirm({
        title: `Remove package "${name}"?`,
        message: `Uninstall "${name}" from this router? Removing core system or network packages may break remote management.`,
        confirmLabel: 'Remove Package',
        tone: 'danger',
      });
      if (!ok) return;
    }
    setPkgBusy(true);
    setError(null);
    try {
      const res = await window.openwrtApi.packageAction(profileId, action, name);
      setPkgLog([res.stdout, res.stderr].filter(Boolean).join('\n'));
      if (!res.ok) setError(res.stderr || `Package ${action} failed.`);
      if (action === 'install' && res.ok) setNewPkg('');
      await loadPackages();
    } finally {
      setPkgBusy(false);
    }
  };

  const handleRunDiag = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setDiagRunning(true);
    setDiagOutput('');
    setError(null);
    try {
      const res = await window.openwrtApi.runDiagnostic(
        profileId,
        tool,
        target,
        sourceIface || undefined,
      );
      setDiagOutput([res.stdout, res.stderr].filter(Boolean).join('\n') || '(No output)');
    } finally {
      setDiagRunning(false);
    }
  };

  const handleBackup = async (): Promise<void> => {
    setBackupBusy(true);
    setNotice(null);
    setError(null);
    try {
      const res = await window.openwrtApi.downloadBackup(profileId);
      if (res.canceled) return;
      if (res.ok && res.savedPath) {
        setNotice(`Saved backup (${formatBytes(res.sizeBytes ?? 0)}) to ${res.savedPath}`);
      } else {
        setError(res.error ?? 'Backup download failed.');
      }
    } finally {
      setBackupBusy(false);
    }
  };

  const handleRestoreBackup = async (): Promise<void> => {
    const ok = await confirm({
      title: 'Restore configuration backup?',
      message:
        'Uploading a .tar.gz backup archive overwrites current OpenWrt /etc configurations. Make sure the archive matches this router model.',
      confirmLabel: 'Choose Backup & Restore',
      tone: 'warning',
    });
    if (!ok) return;
    setRestoreBusy(true);
    setNotice(null);
    setError(null);
    try {
      const res = await window.openwrtApi.restoreBackup(profileId);
      if (res.canceled) return;
      if (res.ok && res.restoredPath) {
        setNotice(
          `Restored backup (${formatBytes(res.sizeBytes ?? 0)}) from ${res.restoredPath}. Reboot the router to apply all restored settings.`,
        );
        void loadUciChanges();
      } else {
        setError(res.error ?? 'Backup restore failed.');
      }
    } finally {
      setRestoreBusy(false);
    }
  };

  const handleRevertUci = async (config?: string): Promise<void> => {
    const ok = await confirm({
      title: config ? `Revert uncommitted changes in "${config}"?` : 'Revert all uncommitted UCI changes?',
      message: 'Staged edits that have not been committed yet will be discarded.',
      confirmLabel: 'Revert Changes',
      tone: 'warning',
    });
    if (!ok) return;
    setUciBusy(true);
    setNotice(null);
    setError(null);
    try {
      const res = await window.openwrtApi.revertUciChanges(profileId, config);
      if (res.ok) {
        setNotice(config ? `Reverted uncommitted changes in ${config}.` : 'Reverted all uncommitted UCI changes.');
        await loadUciChanges();
      } else {
        setError(res.error ?? 'Failed to revert UCI changes.');
      }
    } finally {
      setUciBusy(false);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Tools, Packages & System</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Diagnostics, package installer, cron scheduler, hostname/password settings, and backups.
          </p>
        </div>

        <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900">
          {(
            [
              { id: 'diag', label: 'Diagnostics', icon: Activity },
              { id: 'packages', label: 'Packages', icon: Package },
              { id: 'cron', label: 'Cron & Startup', icon: Clock },
              { id: 'system', label: 'System & Backup', icon: Settings },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubTab(item.id)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
                subTab === item.id
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <item.icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="mb-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-3 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span className="break-all">{notice}</span>
        </div>
      )}

      {subTab === 'diag' && (
        <div className="flex flex-1 flex-col rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/70">
          <form onSubmit={handleRunDiag} className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-12">
            <select
              value={tool}
              onChange={(e) => setTool(e.target.value as DiagToolType)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium sm:col-span-3 dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="ping">Ping</option>
              <option value="traceroute">Traceroute</option>
              <option value="nslookup">DNS Lookup</option>
            </select>
            <input
              type="text"
              required
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              placeholder="1.1.1.1 or google.com"
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs sm:col-span-4 dark:border-slate-700 dark:bg-slate-950"
            />
            <select
              value={sourceIface}
              onChange={(e) => setSourceIface(e.target.value)}
              disabled={tool === 'nslookup'}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs disabled:opacity-50 sm:col-span-3 dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="">Default route</option>
              {ifaceList.map((dev) => (
                <option key={dev} value={dev}>
                  {dev}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={diagRunning}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-3 py-2 text-xs font-semibold text-white hover:bg-sky-500 sm:col-span-2"
            >
              <Play className="h-3.5 w-3.5" />
              {diagRunning ? 'Running...' : 'Run'}
            </button>
          </form>
          <pre className="flex-1 overflow-auto rounded-xl border border-slate-800 bg-slate-950 p-4 font-mono text-xs text-slate-200">
            {diagOutput || (diagRunning ? 'Running...' : 'Output will appear here.')}
          </pre>
        </div>
      )}

      {subTab === 'packages' && (
        <div className="flex flex-1 flex-col gap-3 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900/70">
            <div className="flex items-center gap-2">
              <span className="rounded bg-sky-500/15 px-2 py-0.5 font-mono text-xs font-semibold text-sky-600 dark:text-sky-300">
                {pkgSnap?.manager?.toUpperCase() || '...'}
              </span>
              <input
                type="text"
                value={newPkg}
                onChange={(e) => setNewPkg(e.target.value)}
                placeholder="Package name to install (e.g. htop)"
                className="w-60 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <button
                type="button"
                disabled={pkgBusy || !newPkg.trim()}
                onClick={() => void handlePkgAction('install', newPkg)}
                className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
              >
                Install
              </button>
              <button
                type="button"
                disabled={pkgBusy}
                onClick={() => void handlePkgAction('update')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium dark:border-slate-700"
              >
                <RefreshCw className={`h-3 w-3 ${pkgBusy ? 'animate-spin' : ''}`} />
                Update Lists
              </button>
            </div>
            <div className="relative w-56">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={pkgSearch}
                onChange={(e) => setPkgSearch(e.target.value)}
                placeholder="Filter installed..."
                className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>
          {pkgLog && (
            <pre className="max-h-28 overflow-auto rounded-lg border border-slate-800 bg-slate-950 p-2.5 font-mono text-[11px] text-slate-300">
              {pkgLog}
            </pre>
          )}
          <div className="flex-1 overflow-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/70">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                <tr>
                  <th className="px-4 py-2.5">Package ({filteredPkgs.length})</th>
                  <th className="px-4 py-2.5">Version</th>
                  <th className="px-4 py-2.5 text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredPkgs.slice(0, 300).map((p) => (
                  <tr key={p.name}>
                    <td className="px-4 py-2 font-mono font-medium">{p.name}</td>
                    <td className="px-4 py-2 font-mono text-slate-500">{p.version}</td>
                    <td className="px-4 py-2 text-right">
                      <button
                        type="button"
                        disabled={pkgBusy}
                        onClick={() => void handlePkgAction('remove', p.name)}
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'cron' && (
        <div className="flex flex-1 flex-col gap-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/70">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => setScriptKind('cron')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                    scriptKind === 'cron'
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Crontab
                </button>
                <button
                  type="button"
                  onClick={() => setScriptKind('startup')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                    scriptKind === 'startup'
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Startup (rc.local)
                </button>
              </div>
              <p className="text-xs text-slate-500">
                {scriptKind === 'cron' ? (
                  <>
                    Edit <span className="font-mono">/etc/crontabs/root</span> scheduled jobs.
                  </>
                ) : (
                  <>
                    Edit <span className="font-mono">/etc/rc.local</span> commands executed at boot.
                  </>
                )}
              </p>
            </div>
            {scriptKind === 'cron' ? (
              <button
                type="button"
                onClick={() =>
                  void window.openwrtApi.saveCrontab(profileId, crontab).then((r) => {
                    if (r.ok) {
                      setNotice('Crontab saved and cron restarted.');
                      notify('success', 'Crontab saved and cron restarted.');
                    } else setError(r.error ?? 'Failed to save crontab.');
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
              >
                <Save className="h-3.5 w-3.5" />
                Save & Restart Cron
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  void window.openwrtApi.saveStartupScript(profileId, rcLocal).then((r) => {
                    if (r.ok) {
                      setNotice('Saved /etc/rc.local startup script.');
                      notify('success', 'Saved /etc/rc.local startup script.');
                    } else setError(r.error ?? 'Failed to save /etc/rc.local.');
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
              >
                <Save className="h-3.5 w-3.5" />
                Save rc.local
              </button>
            )}
          </div>
          {scriptKind === 'cron' ? (
            <textarea
              value={crontab}
              onChange={(e) => setCrontab(e.target.value)}
              placeholder="# * * * * * /usr/bin/script.sh"
              className="flex-1 resize-none rounded-xl border border-slate-800 bg-slate-950 p-4 font-mono text-xs text-slate-200 outline-none"
            />
          ) : (
            <textarea
              value={rcLocal}
              onChange={(e) => setRcLocal(e.target.value)}
              placeholder={'# Put your custom commands here that should be executed once\n# the system init finished. By default this file does nothing.\n\nexit 0'}
              className="flex-1 resize-none rounded-xl border border-slate-800 bg-slate-950 p-4 font-mono text-xs text-slate-200 outline-none"
            />
          )}
        </div>
      )}

      {subTab === 'system' && (
        <div className="grid grid-cols-1 gap-4 overflow-y-auto md:grid-cols-2">
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/70">
            <h2 className="text-sm font-semibold">Router Identity</h2>
            <input
              type="text"
              value={hostname}
              onChange={(e) => setHostname(e.target.value)}
              placeholder="Hostname"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="text"
              value={zonename}
              onChange={(e) => setZonename(e.target.value)}
              placeholder="Timezone (e.g. Asia/Tehran or UTC)"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="button"
              onClick={() =>
                void window.openwrtApi.saveSystemSettings(profileId, hostname, zonename).then((r) => {
                  if (r.ok) setNotice('System hostname and timezone updated.');
                  else setError(r.error ?? 'Failed to update settings.');
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500"
            >
              <Save className="h-3.5 w-3.5" />
              Save Identity
            </button>
          </div>

          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/70">
            <h2 className="text-sm font-semibold">Change Root Password</h2>
            <div className="relative">
              <input
                type={showRootPw ? 'text' : 'password'}
                value={newRootPw}
                onChange={(e) => setNewRootPw(e.target.value)}
                placeholder="New root password (min 4 chars)"
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-3 pr-9 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <button
                type="button"
                onClick={() => setShowRootPw((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400"
              >
                {showRootPw ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
            <input
              type={showRootPw ? 'text' : 'password'}
              value={confirmRootPw}
              onChange={(e) => setConfirmRootPw(e.target.value)}
              placeholder="Confirm new root password"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            {confirmRootPw.length > 0 && newRootPw !== confirmRootPw && (
              <p className="text-[11px] text-rose-500">Passwords do not match.</p>
            )}
            <button
              type="button"
              disabled={newRootPw.length < 4 || newRootPw !== confirmRootPw}
              onClick={() =>
                void window.openwrtApi.changeRootPassword(profileId, newRootPw).then((r) => {
                  if (r.ok) {
                    setNewRootPw('');
                    setConfirmRootPw('');
                    setNotice('Root password updated.');
                    notify('success', 'Root password updated.');
                  } else {
                    setError(r.error ?? 'Failed to update root password.');
                  }
                })
              }
              className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
            >
              Update Password
            </button>
          </div>

          <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/70">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <Download className="h-4 w-4 text-emerald-500" />
              Configuration Backup & Restore
            </h2>
            <p className="text-xs text-slate-500">
              Download or restore a full <span className="font-mono">.tar.gz</span> OpenWrt backup archive.
            </p>
            <button
              type="button"
              onClick={() => void handleBackup()}
              disabled={backupBusy || restoreBusy}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5" />
              {backupBusy ? 'Creating Archive...' : 'Download Backup (.tar.gz)'}
            </button>
            <button
              type="button"
              onClick={() => void handleRestoreBackup()}
              disabled={backupBusy || restoreBusy}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-60 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-300"
            >
              <Upload className="h-3.5 w-3.5" />
              {restoreBusy ? 'Validating & Restoring...' : 'Restore Backup (.tar.gz)'}
            </button>
          </div>

          <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-5 md:col-span-2 dark:border-slate-800 dark:bg-slate-900/70">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold">Pending UCI Changes (Diff / Revert)</h2>
                <p className="text-xs text-slate-500">
                  Inspect staged configuration edits before committing or discard uncommitted changes.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={uciBusy}
                  onClick={() => void loadUciChanges()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${uciBusy ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
                <button
                  type="button"
                  disabled={uciBusy || !uciChanges || uciChanges.lines.length === 0}
                  onClick={() => void handleRevertUci()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  Revert All
                </button>
              </div>
            </div>
            {uciChanges && uciChanges.configs.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {uciChanges.configs.map((cfg) => (
                  <button
                    key={cfg}
                    type="button"
                    disabled={uciBusy}
                    onClick={() => void handleRevertUci(cfg)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] hover:border-rose-300 hover:text-rose-600 dark:border-slate-700 dark:bg-slate-800/70"
                  >
                    <Undo2 className="h-3 w-3" />
                    revert {cfg}
                  </button>
                ))}
              </div>
            )}
            <pre className="max-h-44 overflow-auto rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] text-slate-200">
              {uciChanges?.raw || (uciBusy ? 'Checking staged changes...' : 'No uncommitted UCI changes.')}
            </pre>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/70">
            <h2 className="mb-1.5 flex items-center gap-2 text-sm font-semibold">
              <RotateCcw className="h-4 w-4 text-rose-500" />
              System Power
            </h2>
            {!confirmReboot ? (
              <button
                type="button"
                onClick={() => setConfirmReboot(true)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reboot Router
              </button>
            ) : (
              <div className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
                <div className="flex items-center gap-2 font-medium text-amber-600 dark:text-amber-300">
                  <AlertTriangle className="h-4 w-4" />
                  Confirm router reboot now?
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmReboot(false)}
                    className="flex-1 rounded border border-slate-300 bg-white py-1.5 dark:border-slate-700 dark:bg-slate-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={rebootBusy}
                    onClick={() => {
                      setRebootBusy(true);
                      void window.openwrtApi.rebootRouter(profileId).then((r) => {
                        setRebootBusy(false);
                        setConfirmReboot(false);
                        if (r.ok) setNotice('Reboot command sent.');
                        else setError(r.error ?? 'Reboot failed.');
                      });
                    }}
                    className="flex-1 rounded bg-rose-600 py-1.5 font-semibold text-white"
                  >
                    Confirm
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
