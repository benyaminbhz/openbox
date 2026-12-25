import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Pause, Play, RefreshCw, Search, X } from 'lucide-react';

interface LogsViewProps {
  profileId: string;
}

type TopicFilter = 'all' | 'errors' | 'network' | 'dns';

export const LogsView: React.FC<LogsViewProps> = ({ profileId }) => {
  const [lines, setLines] = useState<string[]>([]);
  const [lineLimit, setLineLimit] = useState<number>(250);
  const [search, setSearch] = useState('');
  const [topic, setTopic] = useState<TopicFilter>('all');
  const [live, setLive] = useState(true);
  const [autoScroll, setAutoScroll] = useState(true);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inFlightRef = useRef(false);

  const loadLogs = useCallback(async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setLoading(true);
    try {
      const res = await window.openwrtApi.fetchLogs(profileId, lineLimit);
      if (res.ok) {
        setLines(res.data);
        setError(null);
      } else {
        setError(res.error);
      }
    } finally {
      inFlightRef.current = false;
      setLoading(false);
    }
  }, [profileId, lineLimit]);

  useEffect(() => {
    setLines([]);
    void loadLogs();
  }, [loadLogs]);

  useEffect(() => {
    if (!live) return;
    const timer = setInterval(() => void loadLogs(), 3000);
    return () => clearInterval(timer);
  }, [live, loadLogs]);

  const filteredLines = useMemo(() => {
    const q = search.trim().toLowerCase();
    return lines.filter((line) => {
      const lower = line.toLowerCase();
      if (topic === 'errors' && !/(err|warn|fail|crit|alert|emerg|denied)/.test(lower)) {
        return false;
      }
      if (topic === 'network' && !/(netifd|wireguard|openvpn|pbr|wan|firewall|link)/.test(lower)) {
        return false;
      }
      if (topic === 'dns' && !/(dnsmasq|dhcp|odhcpd)/.test(lower)) {
        return false;
      }
      if (q && !lower.includes(q)) return false;
      return true;
    });
  }, [lines, search, topic]);

  useEffect(() => {
    if (autoScroll) {
      bottomRef.current?.scrollIntoView({ behavior: 'auto' });
    }
  }, [filteredLines, autoScroll]);

  const handleCopy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(filteredLines.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  const handleDownload = (): void => {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const blob = new Blob([`${filteredLines.join('\n')}\n`], {
      type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `openwrt-logs-${stamp}.log`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex h-full flex-col overflow-hidden p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-lg font-semibold tracking-tight">Live System Logs</h1>
            <span className="rounded-full bg-slate-200/80 px-2 py-0.5 font-mono text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {filteredLines.length} / {lines.length} lines
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Streaming router ring buffer (<span className="font-mono">logread</span>) with instant filtering and export.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={lineLimit}
            onChange={(e) => setLineLimit(Number(e.target.value))}
            title="Number of log lines to fetch"
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <option value={100}>100 lines</option>
            <option value={250}>250 lines</option>
            <option value={500}>500 lines</option>
            <option value={1000}>1000 lines</option>
          </select>
          <button
            type="button"
            onClick={() => setLive((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
              live
                ? 'border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            {live ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {live ? 'Live (3s)' : 'Paused'}
          </button>
          <button
            type="button"
            onClick={() => void handleCopy()}
            disabled={filteredLines.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            disabled={filteredLines.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Download className="h-3.5 w-3.5" />
            Export .log
          </button>
          <button
            type="button"
            onClick={() => void loadLogs()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'errors', label: 'Errors & Warnings' },
              { id: 'network', label: 'Network & VPN' },
              { id: 'dns', label: 'DNS & DHCP' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTopic(item.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                topic === item.id
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <label className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <input
              type="checkbox"
              checked={autoScroll}
              onChange={(e) => setAutoScroll(e.target.checked)}
            />
            Auto-scroll
          </label>
          <div className="relative w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search logs..."
              className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-7 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-auto rounded-xl border border-slate-800 bg-slate-950 p-4 font-mono text-[11px] leading-relaxed text-slate-200">
        {filteredLines.length === 0 ? (
          <div className="text-slate-500">
            {loading && lines.length === 0 ? 'Loading system logs...' : 'No matching log lines.'}
          </div>
        ) : (
          filteredLines.map((line, idx) => {
            const isErr = /(error|fail|crit|alert|emerg)/i.test(line);
            const isWarn = !isErr && /warn/i.test(line);
            return (
              <div
                key={`${idx}-${line.slice(0, 24)}`}
                className={`whitespace-pre-wrap break-all py-0.5 ${
                  isErr ? 'text-rose-400' : isWarn ? 'text-amber-300' : 'text-slate-300'
                }`}
              >
                {line}
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>
    </div>
  );
};
