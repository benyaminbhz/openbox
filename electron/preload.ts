import { contextBridge, ipcRenderer } from 'electron';
import type {
  CustomDnsDomainInput,
  DiagToolType,
  FirewallRedirectInput,
  FirewallRuleInput,
  FirewallZoneUpdateInput,
  InterfaceSaveInput,
  OpenWrtApi,
  PbrPolicyInput,
  RouterProfileInput,
  RouterUserInput,
  ServiceActionType,
  StaticLeaseInput,
  StaticRouteInput,
  WifiCreateInput,
  WifiRadioUpdateInput,
  WifiUpdateInput,
  WireGuardPeerInput,
  WireGuardTunnelInput,
} from '../src/shared/types';

const api: OpenWrtApi = {
  listProfiles: () => ipcRenderer.invoke('profiles:list'),
  saveProfile: (input: RouterProfileInput) => ipcRenderer.invoke('profiles:save', input),
  deleteProfile: (id: string) => ipcRenderer.invoke('profiles:delete', id),
  exportProfiles: () => ipcRenderer.invoke('profiles:export'),
  importProfiles: () => ipcRenderer.invoke('profiles:import'),
  pickKeyFile: () => ipcRenderer.invoke('dialog:pickKeyFile'),
  discoverNeighbors: () => ipcRenderer.invoke('neighbors:discover'),
  testConnection: (input: RouterProfileInput) => ipcRenderer.invoke('ssh:test', input),
  connect: (profileId: string) => ipcRenderer.invoke('ssh:connect', profileId),
  connectDirect: (input: RouterProfileInput) => ipcRenderer.invoke('ssh:connectDirect', input),
  disconnect: (profileId: string) => ipcRenderer.invoke('ssh:disconnect', profileId),
  getConnections: () => ipcRenderer.invoke('ssh:connections'),
  fetchBoard: (profileId: string) => ipcRenderer.invoke('ssh:fetchBoard', profileId),
  fetchDashboard: (profileId: string) => ipcRenderer.invoke('router:dashboard', profileId),
  fetchInterfaces: (profileId: string) => ipcRenderer.invoke('router:interfaces', profileId),
  interfaceAction: (profileId: string, interfaceName: string, action: 'reconnect' | 'up' | 'down') =>
    ipcRenderer.invoke('router:interfaceAction', profileId, interfaceName, action),
  saveInterfaceConfig: (profileId: string, input: InterfaceSaveInput) =>
    ipcRenderer.invoke('router:ifaceSave', profileId, input),
  deleteInterfaceConfig: (profileId: string, section: string) =>
    ipcRenderer.invoke('router:ifaceDelete', profileId, section),
  saveStaticRoute: (profileId: string, input: StaticRouteInput) =>
    ipcRenderer.invoke('router:routeSave', profileId, input),
  deleteStaticRoute: (profileId: string, section: string) =>
    ipcRenderer.invoke('router:routeDelete', profileId, section),
  saveDnsDomain: (profileId: string, input: CustomDnsDomainInput) =>
    ipcRenderer.invoke('router:dnsSave', profileId, input),
  deleteDnsDomain: (profileId: string, section: string) =>
    ipcRenderer.invoke('router:dnsDelete', profileId, section),
  fetchClients: (profileId: string) => ipcRenderer.invoke('router:clients', profileId),
  fetchStaticLeases: (profileId: string) => ipcRenderer.invoke('router:staticLeases', profileId),
  saveStaticLease: (profileId: string, input: StaticLeaseInput) =>
    ipcRenderer.invoke('router:staticLeaseSave', profileId, input),
  deleteStaticLease: (profileId: string, section: string) =>
    ipcRenderer.invoke('router:staticLeaseDelete', profileId, section),
  kickWifiClient: (profileId: string, wifiDevice: string, mac: string) =>
    ipcRenderer.invoke('router:kickWifi', profileId, wifiDevice, mac),
  fetchWifi: (profileId: string) => ipcRenderer.invoke('router:wifi', profileId),
  createWifi: (profileId: string, input: WifiCreateInput) =>
    ipcRenderer.invoke('router:wifiCreate', profileId, input),
  updateWifi: (profileId: string, input: WifiUpdateInput) =>
    ipcRenderer.invoke('router:wifiUpdate', profileId, input),
  deleteWifi: (profileId: string, section: string) =>
    ipcRenderer.invoke('router:wifiDelete', profileId, section),
  updateWifiRadio: (profileId: string, input: WifiRadioUpdateInput) =>
    ipcRenderer.invoke('router:wifiRadioUpdate', profileId, input),
  toggleWifiRadio: (profileId: string, radioSection: string, disabled: boolean) =>
    ipcRenderer.invoke('router:wifiToggleRadio', profileId, radioSection, disabled),
  fetchFirewall: (profileId: string) => ipcRenderer.invoke('router:firewall', profileId),
  saveFirewallRedirect: (profileId: string, input: FirewallRedirectInput) =>
    ipcRenderer.invoke('router:fwRedirectSave', profileId, input),
  deleteFirewallRedirect: (profileId: string, section: string) =>
    ipcRenderer.invoke('router:fwRedirectDelete', profileId, section),
  saveFirewallRule: (profileId: string, input: FirewallRuleInput) =>
    ipcRenderer.invoke('router:fwRuleSave', profileId, input),
  deleteFirewallRule: (profileId: string, section: string) =>
    ipcRenderer.invoke('router:fwRuleDelete', profileId, section),
  updateFirewallZone: (profileId: string, input: FirewallZoneUpdateInput) =>
    ipcRenderer.invoke('router:fwZoneUpdate', profileId, input),
  fetchVpn: (profileId: string) => ipcRenderer.invoke('router:vpn', profileId),
  fetchOpenVpnMgmt: (profileId: string) => ipcRenderer.invoke('router:ovpnMgmt', profileId),
  saveOpenVpnUser: (profileId: string, username: string, password: string, isNew: boolean) =>
    ipcRenderer.invoke('router:ovpnUserSave', profileId, username, password, isNew),
  toggleOpenVpnUser: (profileId: string, username: string, enabled: boolean) =>
    ipcRenderer.invoke('router:ovpnUserToggle', profileId, username, enabled),
  deleteOpenVpnUser: (profileId: string, username: string) =>
    ipcRenderer.invoke('router:ovpnUserDelete', profileId, username),
  updateOpenVpnGlobalKey: (profileId: string, newPkp: string, rotateKey: boolean) =>
    ipcRenderer.invoke('router:ovpnGlobalKey', profileId, newPkp, rotateKey),
  downloadOpenVpnProfile: (profileId: string, profileName: string) =>
    ipcRenderer.invoke('router:ovpnProfileDownload', profileId, profileName),
  generateWgKeypair: (profileId: string) => ipcRenderer.invoke('router:wgKeypair', profileId),
  createWgTunnel: (profileId: string, input: WireGuardTunnelInput) =>
    ipcRenderer.invoke('router:wgTunnelCreate', profileId, input),
  deleteWgTunnel: (profileId: string, name: string) =>
    ipcRenderer.invoke('router:wgTunnelDelete', profileId, name),
  saveWgPeer: (profileId: string, input: WireGuardPeerInput) =>
    ipcRenderer.invoke('router:wgPeerSave', profileId, input),
  deleteWgPeer: (profileId: string, section: string, _interfaceName: string) =>
    ipcRenderer.invoke('router:wgPeerDelete', profileId, section),
  fetchPbr: (profileId: string) => ipcRenderer.invoke('router:pbr', profileId),
  savePbrPolicy: (profileId: string, input: PbrPolicyInput) =>
    ipcRenderer.invoke('router:pbrSave', profileId, input),
  deletePbrPolicy: (profileId: string, section: string) =>
    ipcRenderer.invoke('router:pbrDelete', profileId, section),
  fetchServices: (profileId: string) => ipcRenderer.invoke('router:services', profileId),
  serviceAction: (profileId: string, name: string, action: ServiceActionType) =>
    ipcRenderer.invoke('router:serviceAction', profileId, name, action),
  fetchUsers: (profileId: string) => ipcRenderer.invoke('router:users', profileId),
  saveUser: (profileId: string, input: RouterUserInput) =>
    ipcRenderer.invoke('router:userSave', profileId, input),
  deleteUser: (profileId: string, section: string) =>
    ipcRenderer.invoke('router:userDelete', profileId, section),
  fetchLogs: (profileId: string, lines?: number) =>
    ipcRenderer.invoke('router:logs', profileId, lines),
  runCommand: (profileId: string, command: string) =>
    ipcRenderer.invoke('router:exec', profileId, command),
  runDiagnostic: (
    profileId: string,
    tool: DiagToolType,
    target: string,
    sourceInterface?: string,
  ) => ipcRenderer.invoke('router:diag', profileId, tool, target, sourceInterface),
  fetchPackages: (profileId: string) => ipcRenderer.invoke('router:packages', profileId),
  packageAction: (profileId: string, action: 'update' | 'install' | 'remove', pkgName?: string) =>
    ipcRenderer.invoke('router:packageAction', profileId, action, pkgName),
  fetchSystemSettings: (profileId: string) => ipcRenderer.invoke('router:sysSettings', profileId),
  saveSystemSettings: (profileId: string, hostname: string, zonename: string) =>
    ipcRenderer.invoke('router:sysSettingsSave', profileId, hostname, zonename),
  changeRootPassword: (profileId: string, newPassword: string) =>
    ipcRenderer.invoke('router:changeRootPw', profileId, newPassword),
  saveCrontab: (profileId: string, content: string) =>
    ipcRenderer.invoke('router:saveCrontab', profileId, content),
  saveStartupScript: (profileId: string, content: string) =>
    ipcRenderer.invoke('router:saveStartup', profileId, content),
  wakeOnLan: (profileId: string, mac: string, iface?: string) =>
    ipcRenderer.invoke('router:wol', profileId, mac, iface),
  downloadBackup: (profileId: string) => ipcRenderer.invoke('router:backup', profileId),
  restoreBackup: (profileId: string) => ipcRenderer.invoke('router:backupRestore', profileId),
  fetchUciChanges: (profileId: string) => ipcRenderer.invoke('router:uciChanges', profileId),
  revertUciChanges: (profileId: string, config?: string) =>
    ipcRenderer.invoke('router:uciRevert', profileId, config),
  checkForUpdates: () => ipcRenderer.invoke('app:checkUpdates'),
  openExternalUrl: (url: string) => ipcRenderer.invoke('app:openExternal', url),
  ptyStart: (profileId: string, cols: number, rows: number) =>
    ipcRenderer.invoke('pty:start', profileId, cols, rows),
  ptyWrite: (profileId: string, data: string) => ipcRenderer.send('pty:write', profileId, data),
  ptyResize: (profileId: string, cols: number, rows: number) =>
    ipcRenderer.send('pty:resize', profileId, cols, rows),
  ptyClose: (profileId: string) => ipcRenderer.send('pty:close', profileId),
  onPtyData: (callback: (profileId: string, data: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, profileId: string, data: string): void => {
      callback(profileId, data);
    };
    ipcRenderer.on('pty:data', listener);
    return () => ipcRenderer.removeListener('pty:data', listener);
  },
  onPtyExit: (callback: (profileId: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, profileId: string): void => {
      callback(profileId);
    };
    ipcRenderer.on('pty:exit', listener);
    return () => ipcRenderer.removeListener('pty:exit', listener);
  },
  rebootRouter: (profileId: string) => ipcRenderer.invoke('router:reboot', profileId),
};

contextBridge.exposeInMainWorld('openwrtApi', api);
