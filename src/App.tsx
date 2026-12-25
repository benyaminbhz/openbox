import React, { useCallback, useEffect, useState } from 'react';
import { ConnectionManager } from './components/ConnectionManager';
import { FeedbackProvider } from './components/FeedbackContext';
import { WorkspaceShell } from './components/WorkspaceShell';
import type {
  ActiveConnection,
  ConnectionResult,
  RouterProfile,
  UpdateCheckResult,
} from './shared/types';

const THEME_STORAGE_KEY = 'openbox-theme';
const LEGACY_THEME_STORAGE_KEY = 'openwrt-desktop-theme';

export const App: React.FC = () => {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved =
      localStorage.getItem(THEME_STORAGE_KEY) ?? localStorage.getItem(LEGACY_THEME_STORAGE_KEY);
    return saved === 'light' ? 'light' : 'dark';
  });
  const [profiles, setProfiles] = useState<RouterProfile[]>([]);
  const [connections, setConnections] = useState<ActiveConnection[]>([]);
  const [activeTabId, setActiveTabId] = useState<string>('routers');
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  }, [theme]);

  const refreshProfiles = useCallback(async () => {
    const list = await window.openwrtApi.listProfiles();
    setProfiles(list);
  }, []);

  const refreshConnections = useCallback(async () => {
    const active = await window.openwrtApi.getConnections();
    setConnections(active);
  }, []);

  useEffect(() => {
    void refreshProfiles();
    void refreshConnections();
    void window.openwrtApi.checkForUpdates().then((res) => {
      if (res.hasUpdate) setUpdateInfo(res);
    });
  }, [refreshProfiles, refreshConnections]);

  const handleConnected = useCallback(
    async (profileId: string, _result: Extract<ConnectionResult, { ok: true }>) => {
      await refreshConnections();
      setActiveTabId(profileId);
    },
    [refreshConnections],
  );

  const handleReconnect = useCallback(
    async (profileId: string): Promise<ConnectionResult> => {
      const res = await window.openwrtApi.connect(profileId);
      await refreshConnections();
      if (res.ok) {
        await refreshProfiles();
      }
      return res;
    },
    [refreshConnections, refreshProfiles],
  );

  const handleDisconnect = useCallback(
    async (profileId: string) => {
      await window.openwrtApi.disconnect(profileId);
      const updated = await window.openwrtApi.getConnections();
      setConnections(updated);
      if (activeTabId === profileId) {
        setActiveTabId(updated.length > 0 ? updated[0].profileId : 'routers');
      }
    },
    [activeTabId],
  );

  return (
    <FeedbackProvider>
      <WorkspaceShell
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        profiles={profiles}
        connections={connections}
        activeTabId={activeTabId}
        onSelectTab={setActiveTabId}
        onDisconnect={handleDisconnect}
        onReconnect={handleReconnect}
        onRefreshConnections={refreshConnections}
        updateInfo={updateInfo}
        onDismissUpdate={() => setUpdateInfo(null)}
      >
        <ConnectionManager
          profiles={profiles}
          connections={connections}
          onRefreshProfiles={refreshProfiles}
          onConnected={handleConnected}
          onSelectActiveTab={setActiveTabId}
        />
      </WorkspaceShell>
    </FeedbackProvider>
  );
};

export default App;
