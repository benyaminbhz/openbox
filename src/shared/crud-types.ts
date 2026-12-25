export interface DiscoveredNeighbor {
  ip: string;
  mac?: string;
  localInterface: string;
  suggestedTarget: string;
  transport: 'ubus' | 'ssh';
  useHttps?: boolean;
  port: number;
  services: string[];
  label: string;
}

export interface InterfaceConfigItem {
  section: string;
  proto: string;
  device?: string;
  ipaddr?: string;
  netmask?: string;
  gateway?: string;
  dns?: string;
  mtu?: string;
  username?: string;
}

export interface InterfaceSaveInput {
  section?: string;
  name: string;
  proto: 'static' | 'dhcp' | 'pppoe' | 'none';
  device?: string;
  ipaddr?: string;
  netmask?: string;
  gateway?: string;
  dns?: string;
  mtu?: string;
  pppUsername?: string;
  pppPassword?: string;
}

export interface StaticRouteItem {
  section: string;
  interface: string;
  target: string;
  netmask?: string;
  gateway?: string;
  metric?: string;
}

export interface StaticRouteInput {
  section?: string;
  interface: string;
  target: string;
  netmask?: string;
  gateway?: string;
  metric?: string;
}

export interface CustomDnsDomainItem {
  section: string;
  name: string;
  ip: string;
}

export interface CustomDnsDomainInput {
  section?: string;
  name: string;
  ip: string;
}

export interface StaticLeaseItem {
  section: string;
  name: string;
  mac: string;
  ip: string;
  leasetime?: string;
}

export interface StaticLeaseInput {
  section?: string;
  name: string;
  mac: string;
  ip: string;
  leasetime?: string;
}

export interface WifiRadioUpdateInput {
  section: string;
  channel: string;
  htmode?: string;
  country?: string;
  txpower?: string;
  disabled: boolean;
}

export interface WifiCreateInput {
  device: string;
  network: string;
  mode: 'ap' | 'sta';
  ssid: string;
  encryption: string;
  key?: string;
  hidden: boolean;
  disabled: boolean;
}

export interface FirewallRedirectItem {
  section: string;
  name: string;
  enabled: boolean;
  src: string;
  srcDport: string;
  dest: string;
  destIp: string;
  destPort?: string;
  proto: string;
}

export interface FirewallRedirectInput {
  section?: string;
  name: string;
  enabled: boolean;
  src: string;
  srcDport: string;
  dest: string;
  destIp: string;
  destPort?: string;
  proto: string;
}

export interface FirewallRuleItem {
  section: string;
  name: string;
  enabled: boolean;
  src?: string;
  srcIp?: string;
  dest?: string;
  destIp?: string;
  destPort?: string;
  proto?: string;
  target: 'ACCEPT' | 'REJECT' | 'DROP';
}

export interface FirewallRuleInput {
  section?: string;
  name: string;
  enabled: boolean;
  src?: string;
  srcIp?: string;
  dest?: string;
  destIp?: string;
  destPort?: string;
  proto?: string;
  target: 'ACCEPT' | 'REJECT' | 'DROP';
}

export interface FirewallZoneItem {
  section: string;
  name: string;
  input: string;
  output: string;
  forward: string;
  masq: boolean;
  networks: string[];
}

export interface FirewallZoneUpdateInput {
  section: string;
  input: string;
  output: string;
  forward: string;
  masq: boolean;
}

export interface FirewallSnapshot {
  redirects: FirewallRedirectItem[];
  rules: FirewallRuleItem[];
  zones: FirewallZoneItem[];
}

export interface WireGuardKeypair {
  privateKey: string;
  publicKey: string;
}

export interface WireGuardTunnelInput {
  name: string;
  listenPort?: number;
  privateKey?: string;
  addresses: string;
  mtu?: number;
}

export interface WireGuardPeerInput {
  section?: string;
  interfaceName: string;
  description: string;
  publicKey: string;
  endpointHost?: string;
  endpointPort?: number;
  allowedIps: string;
  persistentKeepalive?: number;
  routeAllowedIps: boolean;
}

export interface PackageManagerSnapshot {
  manager: 'apk' | 'opkg' | 'none';
  installed: Array<{ name: string; version: string }>;
}

export interface SystemSettingsSnapshot {
  hostname: string;
  zonename: string;
  timezone: string;
  crontab: string;
  rcLocal: string;
}

export interface ProfilesTransferResult {
  ok: boolean;
  count?: number;
  filePath?: string;
  canceled?: boolean;
  error?: string;
}

export interface OpenVpnUserItem {
  username: string;
  enabled: boolean;
}

export interface OpenVpnProfileItem {
  name: string;
  sizeBytes: number;
}

export interface OpenVpnMgmtSnapshot {
  configured: boolean;
  globalCertCn?: string;
  hasGlobalRawKey: boolean;
  hasEncryptedKey: boolean;
  users: OpenVpnUserItem[];
  profiles: OpenVpnProfileItem[];
}

export interface OpenVpnGlobalKeyResult {
  ok: boolean;
  rotated?: boolean;
  globalCertCn?: string;
  error?: string;
}

export interface OpenVpnProfileDownloadResult {
  ok: boolean;
  savedPath?: string;
  sizeBytes?: number;
  canceled?: boolean;
  error?: string;
}
