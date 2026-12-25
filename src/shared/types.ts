import type {
  CustomDnsDomainInput,
  CustomDnsDomainItem,
  DiscoveredNeighbor,
  FirewallRedirectInput,
  FirewallRuleInput,
  FirewallSnapshot,
  FirewallZoneUpdateInput,
  InterfaceConfigItem,
  InterfaceSaveInput,
  OpenVpnGlobalKeyResult,
  OpenVpnMgmtSnapshot,
  OpenVpnProfileDownloadResult,
  PackageManagerSnapshot,
  ProfilesTransferResult,
  StaticLeaseInput,
  StaticLeaseItem,
  StaticRouteInput,
  StaticRouteItem,
  SystemSettingsSnapshot,
  WifiCreateInput,
  WifiRadioUpdateInput,
  WireGuardKeypair,
  WireGuardPeerInput,
  WireGuardTunnelInput,
} from './crud-types';

export * from './crud-types';

export type AuthType = 'key' | 'password';
export type TransportMode = 'ubus' | 'ssh';

export type TagColor =
  | 'sky'
  | 'emerald'
  | 'amber'
  | 'rose'
  | 'violet'
  | 'slate';

export interface RouterProfile {
  id: string;
  name: string;
  transport: TransportMode;
  host: string;
  port: number;
  useHttps?: boolean;
  allowSelfSigned?: boolean;
  username: string;
  authType: AuthType;
  privateKeyPath?: string;
  tagColor?: TagColor;
  lastConnectedAt?: string;
  hasSecret: boolean;
}

export interface RouterProfileInput {
  id?: string;
  name: string;
  transport?: TransportMode;
  host: string;
  port?: number;
  useHttps?: boolean;
  allowSelfSigned?: boolean;
  username: string;
  authType?: AuthType;
  privateKeyPath?: string;
  tagColor?: TagColor;
  secret?: string;
  clearSecret?: boolean;
}

export interface RouterBoardInfo {
  hostname: string;
  model: string;
  releaseDescription: string;
  releaseVersion: string;
  kernel: string;
  uptimeSeconds: number;
  memTotal: number;
  memFree: number;
  memBuffered?: number;
  memCached?: number;
  memAvailable?: number;
  rootTotalBytes?: number;
  rootUsedBytes?: number;
  loadAvg: [number, number, number];
}

export interface NetworkDeviceStats {
  name: string;
  up: boolean;
  macaddr?: string;
  mtu?: number;
  speed?: string;
  rxBytes: number;
  txBytes: number;
  rxPackets: number;
  txPackets: number;
  type?: string;
}

export interface LogicalInterfaceInfo {
  name: string;
  up: boolean;
  proto: string;
  device?: string;
  l3Device?: string;
  uptimeSeconds: number;
  ipv4Addresses: string[];
  gateway?: string;
  dnsServers: string[];
  rxBytes: number;
  txBytes: number;
  macaddr?: string;
  mtu?: number;
}

export interface RouteEntry {
  interface: string;
  target: string;
  mask: number;
  nexthop: string;
  source?: string;
  metric?: number;
}

export interface ConnectedClientInfo {
  mac: string;
  ip?: string;
  hostname: string;
  connectionType: 'wifi' | 'wired';
  ssid?: string;
  band?: string;
  wifiDevice?: string;
  signalDbm?: number;
  noiseDbm?: number;
  rxRateMbps?: number;
  txRateMbps?: number;
  leaseExpiresIn?: number;
  connectedSeconds?: number;
}

export interface DashboardSnapshot {
  timestamp: number;
  board: RouterBoardInfo;
  wanInterface?: LogicalInterfaceInfo;
  primaryDevices: NetworkDeviceStats[];
  totalRxBytes: number;
  totalTxBytes: number;
}

export interface InterfacesSnapshot {
  interfaces: LogicalInterfaceInfo[];
  devices: NetworkDeviceStats[];
  routes: RouteEntry[];
  configuredInterfaces?: InterfaceConfigItem[];
  staticRoutes?: StaticRouteItem[];
  dnsDomains?: CustomDnsDomainItem[];
  availableDevices?: string[];
}

export interface WifiRadioInfo {
  section: string;
  band: string;
  channel: string;
  htmode?: string;
  country?: string;
  txpower?: string;
  disabled: boolean;
  up: boolean;
}

export interface WifiNetworkInfo {
  section: string;
  device: string;
  ssid: string;
  mode: string;
  encryption: string;
  hasKey: boolean;
  hidden: boolean;
  disabled: boolean;
  network: string;
  ifname?: string;
}

export interface WifiSnapshot {
  radios: WifiRadioInfo[];
  networks: WifiNetworkInfo[];
}

export interface WifiUpdateInput {
  section: string;
  ssid: string;
  encryption: string;
  key?: string;
  hidden: boolean;
  disabled: boolean;
}

export interface WireGuardPeerInfo {
  section?: string;
  publicKey: string;
  name?: string;
  endpoint: string;
  allowedIps: string[];
  latestHandshakeEpoch: number;
  rxBytes: number;
  txBytes: number;
  persistentKeepalive?: string;
  routeAllowedIps?: boolean;
}

export interface WireGuardInterfaceInfo {
  name: string;
  publicKey: string;
  listenPort: number;
  peers: WireGuardPeerInfo[];
}

export interface TunnelServiceInfo {
  name: string;
  kind: 'openvpn' | 'proxy';
  running: boolean;
  enabled: boolean;
  detail?: string;
}

export interface VpnSnapshot {
  wireguard: WireGuardInterfaceInfo[];
  services: TunnelServiceInfo[];
}

export interface PbrPolicyRule {
  section: string;
  name: string;
  enabled: boolean;
  srcAddr?: string;
  srcPort?: string;
  destAddr?: string;
  destPort?: string;
  proto?: string;
  interface: string;
}

export interface PbrSnapshot {
  installed: boolean;
  serviceRunning: boolean;
  serviceEnabled: boolean;
  interfaces: string[];
  policies: PbrPolicyRule[];
}

export interface PbrPolicyInput {
  section?: string;
  name: string;
  enabled: boolean;
  srcAddr?: string;
  srcPort?: string;
  destAddr?: string;
  destPort?: string;
  proto?: string;
  interface: string;
}

export interface InitServiceInfo {
  name: string;
  startPriority?: number;
  enabled: boolean;
  running: boolean;
}

export type RouterUserRole = 'admin' | 'operator' | 'readonly' | 'custom';

export interface RouterUserInfo {
  section: string;
  username: string;
  role: RouterUserRole;
  readGroups: string[];
  writeGroups: string[];
  isRoot: boolean;
}

export interface RouterUserInput {
  section?: string;
  username: string;
  password?: string;
  role: 'admin' | 'operator' | 'readonly';
}

export interface CommandExecResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  code: number;
}

export type DiagToolType = 'ping' | 'traceroute' | 'nslookup';

export interface BackupDownloadResult {
  ok: boolean;
  savedPath?: string;
  sizeBytes?: number;
  canceled?: boolean;
  error?: string;
}

export interface BackupRestoreResult {
  ok: boolean;
  restoredPath?: string;
  sizeBytes?: number;
  canceled?: boolean;
  error?: string;
}

export interface UciChangesSnapshot {
  raw: string;
  lines: string[];
  configs: string[];
}

export interface UpdateCheckResult {
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  releaseUrl: string;
  error?: string;
}

export type ConnectionResult =
  | { ok: true; board: RouterBoardInfo }
  | { ok: false; error: string };

export type DataResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export interface ActionResult {
  ok: boolean;
  error?: string;
}

export interface ActiveConnection {
  profileId: string;
  profileName: string;
  transport: TransportMode;
  host: string;
  port: number;
  status: 'connected' | 'connecting' | 'error';
  board?: RouterBoardInfo;
  error?: string;
}

export interface SaveProfileResult {
  ok: boolean;
  profile?: RouterProfile;
  error?: string;
}

export type ServiceActionType = 'start' | 'stop' | 'restart' | 'reload' | 'enable' | 'disable';

export interface DirectConnectResult {
  ok: boolean;
  profileId?: string;
  board?: RouterBoardInfo;
  error?: string;
}

export interface OpenWrtApi {
  listProfiles: () => Promise<RouterProfile[]>;
  saveProfile: (input: RouterProfileInput) => Promise<SaveProfileResult>;
  deleteProfile: (id: string) => Promise<boolean>;
  exportProfiles: () => Promise<ProfilesTransferResult>;
  importProfiles: () => Promise<ProfilesTransferResult>;
  pickKeyFile: () => Promise<string | null>;
  discoverNeighbors: () => Promise<DiscoveredNeighbor[]>;
  testConnection: (input: RouterProfileInput) => Promise<ConnectionResult>;
  connect: (profileId: string) => Promise<ConnectionResult>;
  connectDirect: (input: RouterProfileInput) => Promise<DirectConnectResult>;
  disconnect: (profileId: string) => Promise<void>;
  getConnections: () => Promise<ActiveConnection[]>;
  fetchBoard: (profileId: string) => Promise<ConnectionResult>;
  fetchDashboard: (profileId: string) => Promise<DataResult<DashboardSnapshot>>;
  fetchInterfaces: (profileId: string) => Promise<DataResult<InterfacesSnapshot>>;
  interfaceAction: (
    profileId: string,
    interfaceName: string,
    action: 'reconnect' | 'up' | 'down',
  ) => Promise<ActionResult>;
  saveInterfaceConfig: (profileId: string, input: InterfaceSaveInput) => Promise<ActionResult>;
  deleteInterfaceConfig: (profileId: string, section: string) => Promise<ActionResult>;
  saveStaticRoute: (profileId: string, input: StaticRouteInput) => Promise<ActionResult>;
  deleteStaticRoute: (profileId: string, section: string) => Promise<ActionResult>;
  saveDnsDomain: (profileId: string, input: CustomDnsDomainInput) => Promise<ActionResult>;
  deleteDnsDomain: (profileId: string, section: string) => Promise<ActionResult>;
  fetchClients: (profileId: string) => Promise<DataResult<ConnectedClientInfo[]>>;
  fetchStaticLeases: (profileId: string) => Promise<DataResult<StaticLeaseItem[]>>;
  saveStaticLease: (profileId: string, input: StaticLeaseInput) => Promise<ActionResult>;
  deleteStaticLease: (profileId: string, section: string) => Promise<ActionResult>;
  kickWifiClient: (profileId: string, wifiDevice: string, mac: string) => Promise<ActionResult>;
  fetchWifi: (profileId: string) => Promise<DataResult<WifiSnapshot>>;
  createWifi: (profileId: string, input: WifiCreateInput) => Promise<ActionResult>;
  updateWifi: (profileId: string, input: WifiUpdateInput) => Promise<ActionResult>;
  deleteWifi: (profileId: string, section: string) => Promise<ActionResult>;
  updateWifiRadio: (profileId: string, input: WifiRadioUpdateInput) => Promise<ActionResult>;
  toggleWifiRadio: (
    profileId: string,
    radioSection: string,
    disabled: boolean,
  ) => Promise<ActionResult>;
  fetchFirewall: (profileId: string) => Promise<DataResult<FirewallSnapshot>>;
  saveFirewallRedirect: (profileId: string, input: FirewallRedirectInput) => Promise<ActionResult>;
  deleteFirewallRedirect: (profileId: string, section: string) => Promise<ActionResult>;
  saveFirewallRule: (profileId: string, input: FirewallRuleInput) => Promise<ActionResult>;
  deleteFirewallRule: (profileId: string, section: string) => Promise<ActionResult>;
  updateFirewallZone: (profileId: string, input: FirewallZoneUpdateInput) => Promise<ActionResult>;
  fetchVpn: (profileId: string) => Promise<DataResult<VpnSnapshot>>;
  fetchOpenVpnMgmt: (profileId: string) => Promise<DataResult<OpenVpnMgmtSnapshot>>;
  saveOpenVpnUser: (
    profileId: string,
    username: string,
    password: string,
    isNew: boolean,
  ) => Promise<ActionResult>;
  toggleOpenVpnUser: (
    profileId: string,
    username: string,
    enabled: boolean,
  ) => Promise<ActionResult>;
  deleteOpenVpnUser: (profileId: string, username: string) => Promise<ActionResult>;
  updateOpenVpnGlobalKey: (
    profileId: string,
    newPkp: string,
    rotateKey: boolean,
  ) => Promise<OpenVpnGlobalKeyResult>;
  downloadOpenVpnProfile: (
    profileId: string,
    profileName: string,
  ) => Promise<OpenVpnProfileDownloadResult>;
  generateWgKeypair: (profileId: string) => Promise<DataResult<WireGuardKeypair>>;
  createWgTunnel: (profileId: string, input: WireGuardTunnelInput) => Promise<ActionResult>;
  deleteWgTunnel: (profileId: string, name: string) => Promise<ActionResult>;
  saveWgPeer: (profileId: string, input: WireGuardPeerInput) => Promise<ActionResult>;
  deleteWgPeer: (profileId: string, section: string, interfaceName: string) => Promise<ActionResult>;
  fetchPbr: (profileId: string) => Promise<DataResult<PbrSnapshot>>;
  savePbrPolicy: (profileId: string, input: PbrPolicyInput) => Promise<ActionResult>;
  deletePbrPolicy: (profileId: string, section: string) => Promise<ActionResult>;
  fetchServices: (profileId: string) => Promise<DataResult<InitServiceInfo[]>>;
  serviceAction: (
    profileId: string,
    name: string,
    action: ServiceActionType,
  ) => Promise<ActionResult>;
  fetchUsers: (profileId: string) => Promise<DataResult<RouterUserInfo[]>>;
  saveUser: (profileId: string, input: RouterUserInput) => Promise<ActionResult>;
  deleteUser: (profileId: string, section: string) => Promise<ActionResult>;
  fetchLogs: (profileId: string, lines?: number) => Promise<DataResult<string[]>>;
  runCommand: (profileId: string, command: string) => Promise<CommandExecResult>;
  runDiagnostic: (
    profileId: string,
    tool: DiagToolType,
    target: string,
    sourceInterface?: string,
  ) => Promise<CommandExecResult>;
  fetchPackages: (profileId: string) => Promise<DataResult<PackageManagerSnapshot>>;
  packageAction: (
    profileId: string,
    action: 'update' | 'install' | 'remove',
    pkgName?: string,
  ) => Promise<CommandExecResult>;
  fetchSystemSettings: (profileId: string) => Promise<DataResult<SystemSettingsSnapshot>>;
  saveSystemSettings: (
    profileId: string,
    hostname: string,
    zonename: string,
  ) => Promise<ActionResult>;
  changeRootPassword: (profileId: string, newPassword: string) => Promise<ActionResult>;
  saveCrontab: (profileId: string, content: string) => Promise<ActionResult>;
  saveStartupScript: (profileId: string, content: string) => Promise<ActionResult>;
  wakeOnLan: (profileId: string, mac: string, iface?: string) => Promise<ActionResult>;
  downloadBackup: (profileId: string) => Promise<BackupDownloadResult>;
  restoreBackup: (profileId: string) => Promise<BackupRestoreResult>;
  fetchUciChanges: (profileId: string) => Promise<DataResult<UciChangesSnapshot>>;
  revertUciChanges: (profileId: string, config?: string) => Promise<ActionResult>;
  checkForUpdates: () => Promise<UpdateCheckResult>;
  openExternalUrl: (url: string) => Promise<void>;
  ptyStart: (profileId: string, cols: number, rows: number) => Promise<ActionResult>;
  ptyWrite: (profileId: string, data: string) => void;
  ptyResize: (profileId: string, cols: number, rows: number) => void;
  ptyClose: (profileId: string) => void;
  onPtyData: (callback: (profileId: string, data: string) => void) => () => void;
  onPtyExit: (callback: (profileId: string) => void) => () => void;
  rebootRouter: (profileId: string) => Promise<ActionResult>;
}
