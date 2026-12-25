import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Clock,
  Cpu,
  Globe,
  HardDrive,
  Pause,
  Play,
  RefreshCw,
  RotateCw,
  Server,
  Unplug,
} from 'lucide-react';
import { formatBitrate, formatBytes, formatMemoryMb, formatUptime } from '../shared/format';
import type { ActiveConnection, DashboardSnapshot, TagColor } from '../shared/types';
import { getTagDotClass } from './ConnectionManager';
import type { NavSectionId } from './WorkspaceShell';

interface DashboardViewProps {
  connection: ActiveConnection;
  tagColor?: TagColor;
  onDisconnect: (profileId: string) => Promise<void>;
  onReconnect?: () => Promise<void>;
  onConnectionError?: () => void;
  onNavigate?: (section: NavSectionId) => void;
}

interface TelemetryPoint {
  timestamp: number;
  rxRate: number;
  txRate: number;
  memPct: number;
  load1: number;
}

const MAX_HISTORY = 30;

interface SparklineSeries {
  label: string;
  color: string;
  fillColor: string;
  values: number[];
}

const SparklineChart: React.FC<{
  series: SparklineSeries[];
  height?: number;
  maxValueHint?: number;
}> = ({ series, height = 110, maxValueHint }) => {
  const width = 460;
  const allVals = series.flatMap((s) => s.values);
  const rawMax = Math.max(maxValueHint ?? 1, ...allVals, 1);
  const maxVal = rawMax * 1.1;

  const buildPath = (values: number[]): { line: string; area: string } => {
    if (values.length === 0) return { line: '', area: '' };
    if (values.length === 1) {
      const y = height - (values[0] / maxVal) * (height - 10) - 4;
      return {
        line: `M 0 ${y} L ${width} ${y}`,
        area: `M 0 ${height} L 0 ${y} L ${width} ${y} L ${width} ${height} Z`,
      };
    }
    const step = width / Math.max(MAX_HISTORY - 1, values.length - 1);
    const startOffset = width - (values.length - 1) * step;
    const coords = values.map((v, idx) => {
      const x = startOffset + idx * step;
      const y = height - (Math.max(0, v) / maxVal) * (height - 12) - 4;
      return { x, y };
    });
    const line = coords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');
    const last = coords[coords.length - 1];
    const first = coords[0];
    const area = `${line} L ${last.x.toFixed(1)} ${height} L ${first.x.toFixed(1)} ${height} Z`;
    return { line, area };
  };

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full overflow-visible">
      <line
        x1={0}
        y1={height * 0.25}
        x2={width}
        y2={height * 0.25}
        className="stroke-slate-200 dark:stroke-slate-800"
        strokeDasharray="3 3"
      />
      <line
        x1={0}
        y1={height * 0.5}
        x2={width}
        y2={height * 0.5}
        className="stroke-slate-200 dark:stroke-slate-800"
        strokeDasharray="3 3"
      />
      <line
        x1={0}
        y1={height * 0.75}
        x2={width}
        y2={height * 0.75}
        className="stroke-slate-200 dark:stroke-slate-800"
        strokeDasharray="3 3"
      />
      {series.map((s) => {
        const { line, area } = buildPath(s.values);
        if (!line) return null;
        return (
          <g key={s.label}>
            <path d={area} fill={s.fillColor} />
            <path d={line} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" />
          </g>
        );
      })}
    </svg>
  );
};

function computeAppMemUsed(board?: DashboardSnapshot['board']): {
  used: number;
  cache: number;
  pct: number;
} {
  const total = board?.memTotal ?? 0;
  if (!board || total <= 0) return { used: 0, cache: 0, pct: 0 };
  const cache = (board.memBuffered ?? 0) + (board.memCached ?? 0);
  const avail =
    board.memAvailable !== undefined && board.memAvailable > 0
      ? board.memAvailable
      : board.memFree + cache;
  const used = Math.max(0, Math.min(total, total - avail));
  const pct = Math.min(100, Math.round((used / total) * 100));
  return { used, cache, pct };
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  connection,
  tagColor,
  onDisconnect,
  onReconnect,
  onConnectionError,
  onNavigate,
}) => {
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [history, setHistory] = useState<TelemetryPoint[]>([]);
  const [selectedDevice, setSelectedDevice] = useState<string>('auto');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [loading, setLoading] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const prevSampleRef = useRef<{ device: string; ts: number; rx: number; tx: number } | null>(null);
  const inFlightRef = useRef(false);

  const loadSnapshot = useCallback(async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setLoading(true);
    try {
      const res = await window.openwrtApi.fetchDashboard(connection.profileId);
      if (!res.ok) {
        setError(res.error);
        onConnectionError?.();
        return;
      }
      setError(null);
      const snap = res.data;
      setSnapshot(snap);

      const chosenDev =
        selectedDevice !== 'auto'
          ? snap.primaryDevices.find((d) => d.name === selectedDevice)
          : undefined;
      const counterKey = chosenDev ? chosenDev.name : 'auto';
      const curRx = chosenDev ? chosenDev.rxBytes : snap.totalRxBytes;
      const curTx = chosenDev ? chosenDev.txBytes : snap.totalTxBytes;

      const prev = prevSampleRef.current;
      let rxRate = 0;
      let txRate = 0;
      if (prev && prev.device === counterKey) {
        const dtSec = (snap.timestamp - prev.ts) / 1000;
        if (dtSec > 0.2) {
          const dRx = curRx - prev.rx;
          const dTx = curTx - prev.tx;
          rxRate = dRx >= 0 ? dRx / dtSec : 0;
          txRate = dTx >= 0 ? dTx / dtSec : 0;
        }
      }
      prevSampleRef.current = {
        device: counterKey,
        ts: snap.timestamp,
        rx: curRx,
        tx: curTx,
      };

      const { pct: memPct } = computeAppMemUsed(snap.board);

      setHistory((prevHist) =>
        [
          ...prevHist,
          {
            timestamp: snap.timestamp,
            rxRate,
            txRate,
            memPct,
            load1: snap.board.loadAvg[0] ?? 0,
          },
        ].slice(-MAX_HISTORY),
      );
    } finally {
      inFlightRef.current = false;
      setLoading(false);
    }
  }, [connection.profileId, onConnectionError, selectedDevice]);

  useEffect(() => {
    prevSampleRef.current = null;
    setHistory([]);
    setSnapshot(null);
    setSelectedDevice('auto');
    void loadSnapshot();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connection.profileId]);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = setInterval(() => {
      void loadSnapshot();
    }, 3000);
    return () => clearInterval(timer);
  }, [autoRefresh, loadSnapshot]);

  const handleSelectTrafficDevice = (deviceName: string): void => {
    const next = selectedDevice === deviceName ? 'auto' : deviceName;
    prevSampleRef.current = null;
    setHistory((prev) => prev.map((p) => ({ ...p, rxRate: 0, txRate: 0 })));
    setSelectedDevice(next);
  };

  const board = snapshot?.board ?? connection.board;
  const latest = history[history.length - 1];

  const memTotal = board?.memTotal ?? 0;
  const { used: memUsed, cache: memCache, pct: memPct } = computeAppMemUsed(board);

  const rootTotal = board?.rootTotalBytes ?? 0;
  const rootUsed = board?.rootUsedBytes ?? 0;
  const rootPct = rootTotal > 0 ? Math.min(100, Math.round((rootUsed / rootTotal) * 100)) : 0;

  const wan = snapshot?.wanInterface;
  const activeDev =
    selectedDevice !== 'auto'
      ? snapshot?.primaryDevices.find((d) => d.name === selectedDevice)
      : undefined;
  const chartLabel = activeDev ? activeDev.name : wan?.name ?? 'WAN';
  const chartTotalRx = activeDev ? activeDev.rxBytes : snapshot?.totalRxBytes ?? 0;
  const chartTotalTx = activeDev ? activeDev.txBytes : snapshot?.totalTxBytes ?? 0;

  const rxSeries = useMemo(() => history.map((h) => h.rxRate), [history]);
  const txSeries = useMemo(() => history.map((h) => h.txRate), [history]);
  const memSeries = useMemo(() => history.map((h) => h.memPct), [history]);

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <span className={`h-2.5 w-2.5 rounded-full ${getTagDotClass(tagColor)}`} />
            <h1 className="text-lg font-semibold tracking-tight">
              {board?.hostname || connection.profileName}
            </h1>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                error
                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                  : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {error
                ? 'Connection Interrupted'
                : connection.transport === 'ubus'
                  ? 'Web API Connected'
                  : 'SSH Connected'}
            </span>
          </div>
          <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400">
            {connection.profileName} • {connection.host}:{connection.port}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAutoRefresh((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              autoRefresh
                ? 'border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            {autoRefresh ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {autoRefresh ? 'Live (3s)' : 'Paused'}
          </button>
          <button
            type="button"
            onClick={() => void loadSnapshot()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => void onDisconnect(connection.profileId)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 transition hover:bg-rose-100 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/70"
          >
            <Unplug className="h-3.5 w-3.5" />
            Disconnect
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
          <span>{error}</span>
          {onReconnect && (
            <button
              type="button"
              disabled={reconnecting}
              onClick={() => {
                setReconnecting(true);
                void onReconnect()
                  .then(() => loadSnapshot())
                  .finally(() => setReconnecting(false));
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-500 disabled:opacity-60"
            >
              <RotateCw className={`h-3.5 w-3.5 ${reconnecting ? 'animate-spin' : ''}`} />
              {reconnecting ? 'Reconnecting...' : 'Reconnect Now'}
            </button>
          )}
        </div>
      )}

      {/* Live Charts Row */}
      <div className="mb-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/70">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Live Traffic (<span className="font-mono">{chartLabel}</span>)
                </p>
                {selectedDevice !== 'auto' && (
                  <button
                    type="button"
                    onClick={() => handleSelectTrafficDevice('auto')}
                    className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
                  >
                    Reset to WAN
                  </button>
                )}
              </div>
              <div className="mt-1 flex items-center gap-4 text-sm font-semibold">
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                  <ArrowDownRight className="h-4 w-4" />
                  {formatBitrate(latest?.rxRate ?? 0)}
                </span>
                <span className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400">
                  <ArrowUpRight className="h-4 w-4" />
                  {formatBitrate(latest?.txRate ?? 0)}
                </span>
              </div>
            </div>
            <div className="text-right font-mono text-[11px] text-slate-500 dark:text-slate-400">
              <div>Total Rx: {formatBytes(chartTotalRx)}</div>
              <div>Total Tx: {formatBytes(chartTotalTx)}</div>
            </div>
          </div>
          <SparklineChart
            series={[
              {
                label: 'Download',
                color: '#10b981',
                fillColor: 'rgba(16, 185, 129, 0.14)',
                values: rxSeries,
              },
              {
                label: 'Upload',
                color: '#0ea5e9',
                fillColor: 'rgba(14, 165, 233, 0.12)',
                values: txSeries,
              },
            ]}
          />
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/70">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Application Memory & Load History
              </p>
              <div className="mt-1 flex items-center gap-4 text-sm font-semibold">
                <span className="text-violet-600 dark:text-violet-400">RAM {memPct}%</span>
                <span className="font-mono text-xs text-slate-500 dark:text-slate-300">
                  Load: {board ? `${board.loadAvg[0]} / ${board.loadAvg[1]} / ${board.loadAvg[2]}` : '0'}
                </span>
              </div>
            </div>
            <Cpu className="h-4 w-4 text-violet-500" />
          </div>
          <SparklineChart
            maxValueHint={100}
            series={[
              {
                label: 'Memory %',
                color: '#8b5cf6',
                fillColor: 'rgba(139, 92, 246, 0.16)',
                values: memSeries,
              },
            ]}
          />
        </div>
      </div>

      {/* System Summary Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <div
          onClick={() => onNavigate?.('tools')}
          className="cursor-pointer rounded-xl border border-slate-200 bg-white p-4 transition hover:border-sky-400 dark:border-slate-800 dark:bg-slate-900/70 dark:hover:border-sky-700"
          title="Open System & Backup settings"
        >
          <div className="mb-2 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Device & Release</span>
            <Server className="h-4 w-4 text-sky-500" />
          </div>
          <p className="truncate text-sm font-semibold">{board?.model ?? 'Unknown'}</p>
          <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">
            {board?.releaseDescription ?? 'OpenWrt'}
          </p>
        </div>

        <div
          onClick={() => onNavigate?.('interfaces')}
          className="cursor-pointer rounded-xl border border-slate-200 bg-white p-4 transition hover:border-emerald-400 dark:border-slate-800 dark:bg-slate-900/70 dark:hover:border-emerald-700"
          title="Open Interfaces & Routes"
        >
          <div className="mb-2 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>WAN Uplink</span>
            <Globe className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="font-mono text-sm font-semibold">
            {wan?.ipv4Addresses[0] ?? (wan?.up ? 'Connected' : 'Down')}
          </p>
          <p className="mt-1 truncate font-mono text-xs text-slate-500 dark:text-slate-400">
            GW: {wan?.gateway ?? 'N/A'} ({wan?.proto ?? '-'})
          </p>
        </div>

        <div
          onClick={() => onNavigate?.('logs')}
          className="cursor-pointer rounded-xl border border-slate-200 bg-white p-4 transition hover:border-amber-400 dark:border-slate-800 dark:bg-slate-900/70 dark:hover:border-amber-700"
          title="Open Live System Logs"
        >
          <div className="mb-2 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Kernel & Uptime</span>
            <Clock className="h-4 w-4 text-amber-500" />
          </div>
          <p className="text-sm font-semibold">{formatUptime(board?.uptimeSeconds ?? 0)}</p>
          <p className="mt-1 font-mono text-xs text-slate-500 dark:text-slate-400">
            Linux {board?.kernel ?? 'Unknown'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/70">
          <div className="mb-2 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Memory & Overlay</span>
            <HardDrive className="h-4 w-4 text-violet-500" />
          </div>
          <div className="space-y-2">
            <div>
              <div className="flex justify-between text-xs">
                <span title={memCache > 0 ? `Buffered/Cached: ${formatMemoryMb(memCache)}` : undefined}>
                  RAM {memCache > 0 ? `(+${formatMemoryMb(memCache)} cache)` : ''}
                </span>
                <span className="font-mono">
                  {formatMemoryMb(memUsed)} / {formatMemoryMb(memTotal)}
                </span>
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div className="h-full rounded-full bg-violet-500" style={{ width: `${memPct}%` }} />
              </div>
            </div>
            {rootTotal > 0 && (
              <div>
                <div className="flex justify-between text-xs">
                  <span>Disk</span>
                  <span className="font-mono">
                    {formatBytes(rootUsed)} / {formatBytes(rootTotal)}
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full ${rootPct > 85 ? 'bg-rose-500' : 'bg-sky-500'}`}
                    style={{ width: `${rootPct}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Active Network Devices */}
      {snapshot && snapshot.primaryDevices.length > 0 && (
        <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/70">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Activity className="h-3.5 w-3.5 text-sky-500" />
              Active Network Devices
            </h2>
            <span className="text-[11px] text-slate-400">
              Click any device to monitor its live Rx/Tx chart
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {snapshot.primaryDevices.map((dev) => {
              const isSelected = selectedDevice === dev.name;
              return (
                <button
                  key={dev.name}
                  type="button"
                  onClick={() => handleSelectTrafficDevice(dev.name)}
                  className={`flex items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition ${
                    isSelected
                      ? 'border-sky-500 bg-sky-500/10 ring-1 ring-sky-500/40'
                      : 'border-slate-200/80 bg-slate-50 hover:border-sky-400 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:border-sky-700'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-emerald-500" />
                      <span className="truncate font-mono font-semibold">{dev.name}</span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {dev.speed || dev.type || 'link up'}
                    </div>
                  </div>
                  <div className="text-right font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    <div>↓ {formatBytes(dev.rxBytes)}</div>
                    <div>↑ {formatBytes(dev.txBytes)}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
