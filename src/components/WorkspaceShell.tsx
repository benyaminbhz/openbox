import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  Command,
  Flame,
  Laptop,
  LayoutDashboard,
  Moon,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RotateCw,
  Route,
  ScrollText,
  Search,
  Server,
  Shield,
  Sun,
  Terminal,
  Users,
  Wifi,
  Wrench,
  X,
} from 'lucide-react';
import { APP_SHORT_NAME, APP_VERSION } from '../shared/brand';
import type {
  ActiveConnection,
  ConnectionResult,
  RouterProfile,
  UpdateCheckResult,
} from '../shared/types';
import { ClientsView } from './ClientsView';
import { getTagDotClass } from './ConnectionManager';
import { DashboardView } from './DashboardView';
import { useFeedback } from './FeedbackContext';
import { FirewallView } from './FirewallView';
import { InterfacesView } from './InterfacesView';
import { LogsView } from './LogsView';
import { PbrView } from './PbrView';
import { ServicesView } from './ServicesView';
import { ToolsView } from './ToolsView';
import { UsersView } from './UsersView';
import { VpnView } from './VpnView';
import { WirelessView } from './WirelessView';

const LazyTerminalView = React.lazy(() =>
  import('./TerminalView').then((mod) => ({ default: mod.TerminalView })),
);

export type NavSectionId =
  | 'dashboard'
  | 'interfaces'
  | 'clients'
  | 'wireless'
  | 'firewall'
  | 'vpn'
  | 'pbr'
  | 'services'
  | 'users'
  | 'logs'
  | 'terminal'
  | 'tools';

interface NavItem {
  id: NavSectionId;
  label: string;
  group: 'Overview' | 'Network' | 'Security & VPN' | 'System';
  keywords: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    group: 'Overview',
    keywords: 'home status cpu ram memory traffic wan uptime',
    icon: LayoutDashboard,
  },
  {
    id: 'clients',
    label: 'Clients & DHCP',
    group: 'Overview',
    keywords: 'devices stations wifi wired static lease mac wol wake',
    icon: Laptop,
  },
  {
    id: 'interfaces',
    label: 'Interfaces & DNS',
    group: 'Network',
    keywords: 'wan lan pppoe static dhcp routes custom dns domain',
    icon: Network,
  },
  {
    id: 'wireless',
    label: 'Wireless',
    group: 'Network',
    keywords: 'wifi ssid radio channel wpa2 wpa3 password',
    icon: Wifi,
  },
  {
    id: 'firewall',
    label: 'Firewall',
    group: 'Security & VPN',
    keywords: 'port forward dnat rules zones nat masquerade',
    icon: Flame,
  },
  {
    id: 'vpn',
    label: 'VPN & Tunnels',
    group: 'Security & VPN',
    keywords: 'wireguard openvpn xray sing-box passwall peers ovpn',
    icon: Shield,
  },
  {
    id: 'pbr',
    label: 'Policy Routing',
    group: 'Security & VPN',
    keywords: 'pbr split tunnel domain routing subnet rules',
    icon: Route,
  },
  {
    id: 'services',
    label: 'Services',
    group: 'System',
    keywords: 'init.d daemon autostart restart stop start',
    icon: Server,
  },
  {
    id: 'users',
    label: 'Users & Access',
    group: 'System',
    keywords: 'rbac rpcd acl permissions operator readonly admin',
    icon: Users,
  },
  {
    id: 'logs',
    label: 'Live Logs',
    group: 'System',
    keywords: 'syslog logread errors dmesg stream export',
    icon: ScrollText,
  },
  {
    id: 'terminal',
    label: 'Terminal',
    group: 'System',
    keywords: 'ssh pty shell console cli xterm command',
    icon: Terminal,
  },
  {
    id: 'tools',
    label: 'Tools & System',
    group: 'System',
    keywords: 'ping traceroute nslookup packages opkg apk cron rc.local backup restore uci reboot',
    icon: Wrench,
  },
];

const NAV_GROUPS: Array<NavItem['group']> = [
  'Overview',
  'Network',
  'Security & VPN',
  'System',
];

const SIDEBAR_STORAGE_KEY = 'openbox-sidebar-collapsed';

interface PaletteAction {
  id: string;
  label: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
  run: () => void;
}

interface WorkspaceShellProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  profiles: RouterProfile[];
  connections: ActiveConnection[];
  activeTabId: string;
  onSelectTab: (tabId: string) => void;
  onDisconnect: (profileId: string) => Promise<void>;
  onReconnect: (profileId: string) => Promise<ConnectionResult>;
  onRefreshConnections: () => Promise<void>;
  updateInfo?: UpdateCheckResult | null;
  onDismissUpdate?: () => void;
  children: React.ReactNode;
}

export const WorkspaceShell: React.FC<WorkspaceShellProps> = ({
  theme,
  onToggleTheme,
  profiles,
  connections,
  activeTabId,
  onSelectTab,
  onDisconnect,
  onReconnect,
  onRefreshConnections,
  updateInfo,
  onDismissUpdate,
  children,
}) => {
  const { notify } = useFeedback();
  const [navByTab, setNavByTab] = useState<Record<string, NavSectionId>>({});
  const [collapsed, setCollapsed] = useState<boolean>(
    () => localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1',
  );
  const [reconnectingId, setReconnectingId] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [paletteIdx, setPaletteIdx] = useState(0);
  const paletteInputRef = useRef<HTMLInputElement | null>(null);

  const activeConnection =
    activeTabId !== 'routers'
      ? connections.find((c) => c.profileId === activeTabId)
      : undefined;

  const activeProfile = activeConnection
    ? profiles.find((p) => p.id === activeConnection.profileId)
    : undefined;

  const activeNav: NavSectionId = activeConnection
    ? navByTab[activeConnection.profileId] ?? 'dashboard'
    : 'dashboard';

  const setActiveNav = (section: NavSectionId): void => {
    if (!activeConnection) return;
    setNavByTab((prev) => ({ ...prev, [activeConnection.profileId]: section }));
  };

  useEffect(() => {
    localStorage.setItem(SIDEBAR_STORAGE_KEY, collapsed ? '1' : '0');
  }, [collapsed]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
        setPaletteQuery('');
        setPaletteIdx(0);
        return;
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey && /^[1-9]$/.test(e.key)) {
        const idx = Number(e.key) - 1;
        if (activeConnection && idx < NAV_ITEMS.length) {
          e.preventDefault();
          setActiveNav(NAV_ITEMS[idx].id);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  useEffect(() => {
    if (paletteOpen) {
      window.setTimeout(() => paletteInputRef.current?.focus(), 10);
    }
  }, [paletteOpen]);

  const handleReconnectClick = async (conn: ActiveConnection): Promise<void> => {
    const isSaved = profiles.some((p) => p.id === conn.profileId);
    if (!isSaved) {
      onSelectTab('routers');
      notify('info', 'Direct session expired — enter password to reconnect.');
      return;
    }
    setReconnectingId(conn.profileId);
    try {
      const res = await onReconnect(conn.profileId);
      if (res.ok) {
        notify('success', `Reconnected to ${res.board.hostname}.`);
      } else {
        notify('error', res.error || `Failed to reconnect to ${conn.profileName}.`);
      }
    } finally {
      setReconnectingId(null);
    }
  };

  const paletteActions = useMemo<PaletteAction[]>(() => {
    const items: PaletteAction[] = [];
    if (activeConnection) {
      for (const nav of NAV_ITEMS) {
        items.push({
          id: `nav-${nav.id}`,
          label: `Go to ${nav.label}`,
          hint: `${nav.group} • ${nav.keywords}`,
          icon: nav.icon,
          run: () => setActiveNav(nav.id),
        });
      }
    }
    for (const conn of connections) {
      items.push({
        id: `tab-${conn.profileId}`,
        label: `Switch Router: ${conn.profileName}`,
        hint: `${conn.host}:${conn.port}`,
        icon: Server,
        run: () => onSelectTab(conn.profileId),
      });
    }
    items.push({
      id: 'tab-routers',
      label: 'Open Router Connection Manager',
      hint: 'Managed routers & LAN neighbor discovery',
      icon: Plus,
      run: () => onSelectTab('routers'),
    });
    items.push({
      id: 'toggle-theme',
      label: theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme',
      hint: 'Appearance',
      icon: theme === 'dark' ? Sun : Moon,
      run: onToggleTheme,
    });
    return items;
  }, [activeConnection, connections, onSelectTab, onToggleTheme, theme]);

  const filteredPalette = useMemo(() => {
    const q = paletteQuery.trim().toLowerCase();
    if (!q) return paletteActions;
    return paletteActions.filter(
      (a) => a.label.toLowerCase().includes(q) || a.hint.toLowerCase().includes(q),
    );
  }, [paletteActions, paletteQuery]);

  const renderRouterContent = (): React.ReactNode => {
    if (!activeConnection) {
      return children;
    }

    switch (activeNav) {
      case 'dashboard':
        return (
          <DashboardView
            connection={activeConnection}
            tagColor={activeProfile?.tagColor}
            onDisconnect={onDisconnect}
            onReconnect={() => handleReconnectClick(activeConnection)}
            onConnectionError={() => void onRefreshConnections()}
            onNavigate={setActiveNav}
          />
        );
      case 'interfaces':
        return <InterfacesView profileId={activeConnection.profileId} />;
      case 'clients':
        return <ClientsView profileId={activeConnection.profileId} />;
      case 'wireless':
        return <WirelessView profileId={activeConnection.profileId} />;
      case 'firewall':
        return <FirewallView profileId={activeConnection.profileId} />;
      case 'vpn':
        return <VpnView profileId={activeConnection.profileId} />;
      case 'pbr':
        return <PbrView profileId={activeConnection.profileId} />;
      case 'services':
        return <ServicesView profileId={activeConnection.profileId} />;
      case 'users':
        return <UsersView profileId={activeConnection.profileId} />;
      case 'logs':
        return <LogsView profileId={activeConnection.profileId} />;
      case 'terminal':
        return (
          <Suspense
            fallback={
              <div className="flex h-full items-center justify-center text-xs text-slate-400">
                Loading terminal engine...
              </div>
            }
          >
            <LazyTerminalView
              profileId={activeConnection.profileId}
              hostname={activeConnection.board?.hostname || activeConnection.profileName}
              transport={activeConnection.transport}
            />
          </Suspense>
        );
      case 'tools':
        return <ToolsView profileId={activeConnection.profileId} />;
    }
  };

  return (
    <div className="flex h-screen flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="flex h-11 shrink-0 items-center justify-between border-b border-slate-200 bg-slate-100 px-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
          <button
            type="button"
            onClick={() => onSelectTab('routers')}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              activeTabId === 'routers'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-800/60'
            }`}
          >
            <Plus className="h-3.5 w-3.5" />
            Routers
          </button>

          {connections.map((conn) => {
            const prof = profiles.find((p) => p.id === conn.profileId);
            const isActive = activeTabId === conn.profileId;
            const isReconnecting = reconnectingId === conn.profileId;
            return (
              <div
                key={conn.profileId}
                onAuxClick={(e) => {
                  if (e.button === 1) {
                    e.preventDefault();
                    void onDisconnect(conn.profileId);
                  }
                }}
                title={`${conn.profileName} (${conn.host}:${conn.port}) — Middle-click to close`}
                className={`group flex shrink-0 items-center rounded-lg text-xs font-medium transition ${
                  isActive
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-800/60'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectTab(conn.profileId)}
                  className="flex items-center gap-2 py-1.5 pl-3 pr-1.5"
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      conn.status === 'connected'
                        ? getTagDotClass(prof?.tagColor)
                        : 'animate-pulse bg-rose-500'
                    }`}
                  />
                  <span className="max-w-[140px] truncate">{conn.profileName}</span>
                </button>
                {conn.status === 'error' && (
                  <button
                    type="button"
                    title="Reconnect session"
                    disabled={isReconnecting}
                    onClick={() => void handleReconnectClick(conn)}
                    className="rounded p-1 text-amber-500 hover:bg-amber-500/15"
                  >
                    <RotateCw className={`h-3 w-3 ${isReconnecting ? 'animate-spin' : ''}`} />
                  </button>
                )}
                <button
                  type="button"
                  title="Disconnect tab"
                  onClick={() => void onDisconnect(conn.profileId)}
                  className="mr-1 rounded p-1 text-slate-400 opacity-70 hover:bg-slate-200 hover:text-slate-900 hover:opacity-100 dark:hover:bg-slate-700 dark:hover:text-white"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            );
          })}
        </div>

        <div className="flex shrink-0 items-center gap-2 pl-3">
          <button
            type="button"
            onClick={() => {
              setPaletteOpen(true);
              setPaletteQuery('');
              setPaletteIdx(0);
            }}
            title="Quick Jump (Ctrl+K)"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            <Command className="h-3 w-3" />
            <span className="hidden md:inline">Quick Jump</span>
            <kbd className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px] dark:bg-slate-900">
              Ctrl+K
            </kbd>
          </button>
          <span className="hidden text-[11px] font-medium text-slate-400 sm:inline">
            {APP_SHORT_NAME} v{APP_VERSION}
          </span>
          <button
            type="button"
            onClick={onToggleTheme}
            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>
        </div>
      </header>

      {updateInfo?.hasUpdate && (
        <div className="flex items-center justify-between gap-3 border-b border-sky-500/30 bg-sky-500/10 px-4 py-1.5 text-xs text-sky-800 dark:text-sky-200">
          <span>
            New version available: <strong className="font-mono">v{updateInfo.latestVersion}</strong>{' '}
            (current: <span className="font-mono">v{updateInfo.currentVersion}</span>)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void window.openwrtApi.openExternalUrl(updateInfo.releaseUrl)}
              className="rounded-md bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-500"
            >
              Download Release
            </button>
            {onDismissUpdate && (
              <button
                type="button"
                onClick={onDismissUpdate}
                className="rounded p-0.5 text-sky-700 hover:bg-sky-500/20 dark:text-sky-300"
                title="Dismiss"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-1 overflow-hidden">
        {activeConnection && (
          <aside
            className={`flex shrink-0 flex-col justify-between border-r border-slate-200 bg-white transition-all dark:border-slate-800 dark:bg-slate-900/60 ${
              collapsed ? 'w-14 p-2' : 'w-52 p-2.5'
            }`}
          >
            <nav className="space-y-3 overflow-y-auto">
              {NAV_GROUPS.map((group) => {
                const items = NAV_ITEMS.filter((i) => i.group === group);
                return (
                  <div key={group} className="space-y-0.5">
                    {!collapsed && (
                      <div className="px-2.5 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                        {group}
                      </div>
                    )}
                    {items.map((item) => {
                      const Icon = item.icon;
                      const selected = activeNav === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          title={collapsed ? item.label : undefined}
                          onClick={() => setActiveNav(item.id)}
                          className={`flex w-full items-center rounded-lg py-2 text-xs font-medium transition ${
                            collapsed ? 'justify-center px-0' : 'gap-2.5 px-2.5'
                          } ${
                            selected
                              ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-200'
                          }`}
                        >
                          <Icon className="h-4 w-4 shrink-0" />
                          {!collapsed && <span className="truncate">{item.label}</span>}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </nav>

            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className={`mt-2 flex items-center rounded-lg border border-slate-200/80 py-1.5 text-[11px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200 ${
                collapsed ? 'justify-center px-0' : 'gap-2 px-2.5'
              }`}
            >
              {collapsed ? (
                <PanelLeftOpen className="h-3.5 w-3.5" />
              ) : (
                <>
                  <PanelLeftClose className="h-3.5 w-3.5" />
                  <span>Collapse Menu</span>
                </>
              )}
            </button>
          </aside>
        )}

        <main className="min-w-0 flex-1 overflow-hidden">{renderRouterContent()}</main>
      </div>

      {paletteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 p-4 pt-20 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setPaletteOpen(false);
          }}
        >
          <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2.5 border-b border-slate-200 px-3.5 py-2.5 dark:border-slate-800">
              <Search className="h-4 w-4 text-slate-400" />
              <input
                ref={paletteInputRef}
                type="text"
                value={paletteQuery}
                onChange={(e) => {
                  setPaletteQuery(e.target.value);
                  setPaletteIdx(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    setPaletteOpen(false);
                  } else if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setPaletteIdx((i) =>
                      filteredPalette.length > 0 ? (i + 1) % filteredPalette.length : 0,
                    );
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setPaletteIdx((i) =>
                      filteredPalette.length > 0
                        ? (i - 1 + filteredPalette.length) % filteredPalette.length
                        : 0,
                    );
                  } else if (e.key === 'Enter' && filteredPalette[paletteIdx]) {
                    e.preventDefault();
                    filteredPalette[paletteIdx].run();
                    setPaletteOpen(false);
                  }
                }}
                placeholder="Jump to page, switch router tab, or run action..."
                className="min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-slate-400"
              />
              <kbd className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:bg-slate-800">
                ESC
              </kbd>
            </div>
            <div className="max-h-72 overflow-y-auto p-1.5">
              {filteredPalette.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-400">No matching commands.</div>
              ) : (
                filteredPalette.map((item, idx) => {
                  const Icon = item.icon;
                  const active = idx === paletteIdx;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setPaletteIdx(idx)}
                      onClick={() => {
                        item.run();
                        setPaletteOpen(false);
                      }}
                      className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-xs ${
                        active
                          ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                          : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 font-medium">
                        <Icon className="h-4 w-4 shrink-0" />
                        {item.label}
                      </span>
                      <span className="max-w-[180px] truncate text-[11px] text-slate-400">
                        {item.hint.split('•')[0]}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
