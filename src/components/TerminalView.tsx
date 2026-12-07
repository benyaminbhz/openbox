import React, { useRef, useState } from 'react';
import { CornerDownLeft, Terminal, Trash2 } from 'lucide-react';

interface TerminalViewProps {
  profileId: string;
  hostname: string;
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

export const TerminalView: React.FC<TerminalViewProps> = ({ profileId, hostname }) => {
  const [command, setCommand] = useState('');
  const [entries, setEntries] = useState<TerminalEntry[]>([]);
  const [history, setHistory] = useState<string[]>([]);
  const [histIdx, setHistIdx] = useState<number>(-1);
  const [running, setRunning] = useState(false);
  const seqRef = useRef(1);
  const endRef = useRef<HTMLDivElement | null>(null);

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
          <h1 className="text-lg font-semibold tracking-tight">Command Terminal</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Execute router commands over your active Web API or SSH session.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setEntries([])}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Clear
        </button>
      </div>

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
    </div>
  );
};
