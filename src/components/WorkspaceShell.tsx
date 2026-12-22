import React, { useState } from 'react';
import {
  Flame,
  Laptop,
  LayoutDashboard,
  Moon,
  Network,
  Plus,
  Route,
  ScrollText,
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
import type { ActiveConnection, RouterProfile, UpdateCheckResult } from '../shared/types';
import { ClientsView } from './ClientsView';
import { getTagDotClass } from './ConnectionManager';
import { DashboardView } from './DashboardView';
import { FirewallView } from './FirewallView';
import { InterfacesView } from './InterfacesView';
import { LogsView } from './LogsView';
import { PbrView } from './PbrView';
import { ServicesView } from './ServicesView';
import { TerminalView } from './TerminalView';
import { ToolsView } from './ToolsView';
import { UsersView } from './UsersView';
import { VpnView } from './VpnView';
import { WirelessView } from './WirelessView';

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
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'interfaces', label: 'Interfaces', icon: Network },
  { id: 'clients', label: 'Clients', icon: Laptop },
  { id: 'wireless', label: 'Wireless', icon: Wifi },
  { id: 'firewall', label: 'Firewall', icon: Flame },
  { id: 'vpn', label: 'VPN & Tunnels', icon: Shield },
  { id: 'pbr', label: 'Policy Routing', icon: Route },
  { id: 'services', label: 'Services', icon: Server },
  { id: 'users', label: 'Users & Access', icon: Users },
  { id: 'logs', label: 'Live Logs', icon: ScrollText },
  { id: 'terminal', label: 'Terminal', icon: Terminal },
  { id: 'tools', label: 'Tools', icon: Wrench },
];

interface WorkspaceShellProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  profiles: RouterProfile[];
  connections: ActiveConnection[];
  activeTabId: string;
  onSelectTab: (tabId: string) => void;
  onDisconnect: (profileId: string) => Promise<void>;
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
  updateInfo,
  onDismissUpdate,
  children,
}) => {
  const [activeNav, setActiveNav] = useState<NavSectionId>('dashboard');

  const activeConnection =
    activeTabId !== 'routers'
      ? connections.find((c) => c.profileId === activeTabId)
      : undefined;

  const activeProfile = activeConnection
    ? profiles.find((p) => p.id === activeConnection.profileId)
    : undefined;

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
          <TerminalView
            profileId={activeConnection.profileId}
            hostname={activeConnection.board?.hostname || activeConnection.profileName}
            transport={activeConnection.transport}
          />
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
            return (
              <div
                key={conn.profileId}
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
                        : 'bg-rose-500'
                    }`}
                  />
                  <span className="max-w-[140px] truncate">{conn.profileName}</span>
                </button>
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
          <aside className="flex w-52 shrink-0 flex-col border-r border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900/60">
            <nav className="space-y-0.5">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const selected = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveNav(item.id)}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition ${
                      selected
                        ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-200'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
          </aside>
        )}

        <main className="min-w-0 flex-1 overflow-hidden">{renderRouterContent()}</main>
      </div>
    </div>
  );
};
