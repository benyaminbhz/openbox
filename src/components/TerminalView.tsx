import React, { useEffect, useRef, useState } from 'react';
import { FitAddon } from '@xterm/addon-fit';
import { Terminal as XTerm } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import { CornerDownLeft, RotateCw, Terminal, Trash2 } from 'lucide-react';
import type { TransportMode } from '../shared/types';

interface TerminalViewProps {
  profileId: string;
  hostname: string;
  transport?: TransportMode;
}

interface TerminalEntry {
  id: number;
  command: string;
  stdout: string;
  stderr: string;
  code: number;
}

const QUICK_COMMANDS = [
  'wg show',
  'ip -4 route',
  'df -h',
  'uptime',
  '/etc/init.d/pbr status',
  'ubus call system board',
];

export const TerminalView: React.FC<TerminalViewProps> = ({
  profileId,
  hostname,
  transport = 'ubus',
}) => {
  const canPty = transport === 'ssh';
  const [mode, setMode] = useState<'pty' | 'cmd'>(canPty ? 'pty' : 'cmd');
  const [command, setCommand] = useState('');
  const [entries, setEntries] = useState<TerminalEntry[]>([]);
  const [history, setHistory] = useState<string[]>([]);
  const [histIdx, setHistIdx] = useState<number>(-1);
  const [running, setRunning] = useState(false);
  const [ptyStatus, setPtyStatus] = useState<'connecting' | 'ready' | 'closed' | 'error'>('connecting');
  const [ptyError, setPtyError] = useState<string | null>(null);
  const [ptySeq, setPtySeq] = useState(0);

  const seqRef = useRef(1);
  const endRef = useRef<HTMLDivElement | null>(null);
  const xtermHostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMode(transport === 'ssh' ? 'pty' : 'cmd');
  }, [profileId, transport]);

  useEffect(() => {
    if (!canPty || mode !== 'pty') return;
    const host = xtermHostRef.current;
    if (!host) return;

    const term = new XTerm({
      cursorBlink: true,
      fontSize: 13,
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
      theme: {
        background: '#020617',
        foreground: '#e2e8f0',
        cursor: '#38bdf8',
        selectionBackground: '#0369a180',
      },
    });
    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(host);
    fitAddon.fit();

    setPtyStatus('connecting');
    setPtyError(null);

    let disposed = false;
    const offData = window.openwrtApi.onPtyData((id, data) => {
      if (id === profileId && !disposed) term.write(data);
    });
    const offExit = window.openwrtApi.onPtyExit((id) => {
      if (id === profileId && !disposed) {
        setPtyStatus('closed');
        term.writeln('\r\n\x1b[33m[SSH session closed]\x1b[0m');
      }
    });

    const inputDisposable = term.onData((data) => {
      window.openwrtApi.ptyWrite(profileId, data);
    });

    void window.openwrtApi.ptyStart(profileId, term.cols, term.rows).then((res) => {
      if (disposed) return;
      if (res.ok) {
        setPtyStatus('ready');
        term.focus();
      } else {
        setPtyStatus('error');
        setPtyError(res.error ?? 'Failed to open SSH PTY session.');
      }
    });

    const resizeObserver = new ResizeObserver(() => {
      if (disposed) return;
      try {
        fitAddon.fit();
        window.openwrtApi.ptyResize(profileId, term.cols, term.rows);
      } catch {
        // ignore transient layout measurements
      }
    });
    resizeObserver.observe(host);

    return () => {
      disposed = true;
      resizeObserver.disconnect();
      inputDisposable.dispose();
      offData();
      offExit();
      window.openwrtApi.ptyClose(profileId);
      term.dispose();
    };
  }, [profileId, canPty, mode, ptySeq]);

  const execute = async (cmdToRun: string): Promise<void> => {
    const trimmed = cmdToRun.trim();
    if (!trimmed || running) return;
    setRunning(true);
    setHistory((prev) => [trimmed, ...prev.slice(0, 49)]);
    setHistIdx(-1);
    setCommand('');
    try {
      const res = await window.openwrtApi.runCommand(profileId, trimmed);
      setEntries((prev) => [
        ...prev,
        {
          id: seqRef.current++,
          command: trimmed,
          stdout: res.stdout,
          stderr: res.stderr,
          code: res.code,
        },
      ]);
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 30);
    } finally {
      setRunning(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'ArrowUp' && history.length > 0) {
      e.preventDefault();
      const next = Math.min(history.length - 1, histIdx + 1);
      setHistIdx(next);
      setCommand(history[next]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (histIdx <= 0) {
        setHistIdx(-1);
        setCommand('');
      } else {
        const next = histIdx - 1;
        setHistIdx(next);
        setCommand(history[next]);
      }
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden p-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold tracking-tight">Terminal</h1>
            {canPty ? (
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                SSH PTY Ready
              </span>
            ) : (
              <span className="rounded-full bg-slate-500/15 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:text-slate-300">
                Web API Command Mode
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {mode === 'pty'
              ? 'Full interactive SSH shell (supports htop, vim, tcpdump, and color output).'
              : 'Execute router commands over your active Web API or SSH session.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {canPty && (
            <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setMode('pty')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                  mode === 'pty'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Interactive
              </button>
              <button
                type="button"
                onClick={() => setMode('cmd')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                  mode === 'cmd'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Command
              </button>
            </div>
          )}
          {mode === 'pty' && canPty ? (
            <button
              type="button"
              onClick={() => setPtySeq((n) => n + 1)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <RotateCw className="h-3.5 w-3.5" />
              Reconnect Shell
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setEntries([])}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </button>
          )}
        </div>
      </div>

      {mode === 'pty' && canPty ? (
        <div className="flex flex-1 flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
          {ptyStatus === 'error' && ptyError && (
            <div className="mb-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {ptyError}
            </div>
          )}
          <div ref={xtermHostRef} className="min-h-0 flex-1 overflow-hidden" />
        </div>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap gap-1.5">
            {QUICK_COMMANDS.map((cmd) => (
              <button
                key={cmd}
                type="button"
                onClick={() => void execute(cmd)}
                disabled={running}
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1 font-mono text-[11px] text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {cmd}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-auto rounded-t-xl border border-b-0 border-slate-800 bg-slate-950 p-4 font-mono text-xs text-slate-200">
            {entries.length === 0 ? (
              <div className="flex h-full items-center justify-center text-slate-500">
                <div className="text-center">
                  <Terminal className="mx-auto mb-2 h-7 w-7 opacity-60" />
                  <p>Type a command below or click a quick preset above.</p>
                </div>
              </div>
            ) : (
              entries.map((item) => (
                <div key={item.id} className="mb-4">
                  <div className="flex items-center gap-2 text-sky-400">
                    <span className="text-emerald-400">root@{hostname}:~#</span>
                    <span>{item.command}</span>
                    {item.code !== 0 && (
                      <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] text-rose-300">
                        exit {item.code}
                      </span>
                    )}
                  </div>
                  {item.stdout && (
                    <pre className="mt-1 whitespace-pre-wrap break-words text-slate-200">
                      {item.stdout}
                    </pre>
                  )}
                  {item.stderr && (
                    <pre className="mt-1 whitespace-pre-wrap break-words text-rose-400">
                      {item.stderr}
                    </pre>
                  )}
                </div>
              ))
            )}
            <div ref={endRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void execute(command);
            }}
            className="flex items-center gap-2 rounded-b-xl border border-slate-800 bg-slate-900 px-3 py-2"
          >
            <span className="font-mono text-xs text-emerald-400">root@{hostname}:~#</span>
            <input
              type="text"
              value={command}
              onChange={(e) => setCommand(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={running}
              placeholder="Enter shell command (use ArrowUp/Down for history)..."
              className="min-w-0 flex-1 bg-transparent font-mono text-xs text-slate-100 outline-none placeholder:text-slate-500"
            />
            <button
              type="submit"
              disabled={running || !command.trim()}
              className="inline-flex items-center gap-1 rounded-md bg-sky-600 px-3 py-1 text-xs font-medium text-white hover:bg-sky-500 disabled:opacity-50"
            >
              <CornerDownLeft className="h-3 w-3" />
              {running ? 'Running...' : 'Run'}
            </button>
          </form>
        </>
      )}
    </div>
  );
};
