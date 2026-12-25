import { ipcMain } from 'electron';
import type {
  ActionResult,
  CustomDnsDomainInput,
  DataResult,
  FirewallRedirectInput,
  FirewallRuleInput,
  FirewallZoneUpdateInput,
  InterfaceSaveInput,
  StaticLeaseInput,
  StaticRouteInput,
  WifiCreateInput,
  WifiRadioUpdateInput,
  WireGuardPeerInput,
  WireGuardTunnelInput,
} from '../src/shared/types';
import { discoverOpenWrtNeighbors } from './neighbor-scanner';
import type { ShellExecutor, UbusCaller } from './router-collectors';
import {
  collectFirewall,
  collectStaticLeases,
  deleteDnsDomain,
  deleteFirewallSection,
  deleteInterfaceConfig,
  deleteStaticLease,
  deleteStaticRoute,
  kickWifiClient,
  saveDnsDomain,
  saveFirewallRedirect,
  saveFirewallRule,
  saveInterfaceConfig,
  saveStaticLease,
  saveStaticRoute,
  updateFirewallZone,
} from './router-firewall-ops';
import {
  collectOpenVpnMgmt,
  deleteOpenVpnUser,
  downloadOpenVpnProfile,
  saveOpenVpnUser,
  toggleOpenVpnUser,
  updateOpenVpnGlobalKey,
} from './router-openvpn-mgmt';
import {
  changeRootPassword,
  collectPackages,
  collectSystemSettings,
  collectUciChanges,
  restoreBackupArchive,
  revertUciChanges,
  runPackageAction,
  saveCrontab,
  saveStartupScript,
  saveSystemSettings,
  wakeOnLan,
} from './router-system-ops';
import {
  createWgTunnel,
  createWifiNetwork,
  deleteWgPeer,
  deleteWgTunnel,
  deleteWifiNetwork,
  generateWgKeypair,
  saveWgPeer,
  updateWifiRadio,
} from './router-vpn-wifi-crud';
import type { SshManager } from './ssh-manager';

type Ctx = { ubusCall: UbusCaller; shExec: ShellExecutor };

export function registerCrudHandlers(
  sshManager: SshManager,
  runData: <T>(profileId: string, fn: (ctx: Ctx) => Promise<T>) => Promise<DataResult<T>>,
  runAction: (profileId: string, fn: (ctx: Ctx) => Promise<ActionResult>) => Promise<ActionResult>,
): void {
  ipcMain.handle('neighbors:discover', () => discoverOpenWrtNeighbors());

  ipcMain.handle('router:ifaceSave', (_e, id: string, input: InterfaceSaveInput) =>
    runAction(id, ({ ubusCall, shExec }) => saveInterfaceConfig(ubusCall, shExec, input)),
  );
  ipcMain.handle('router:ifaceDelete', (_e, id: string, section: string) =>
    runAction(id, ({ ubusCall, shExec }) => deleteInterfaceConfig(ubusCall, shExec, section)),
  );
  ipcMain.handle('router:routeSave', (_e, id: string, input: StaticRouteInput) =>
    runAction(id, ({ ubusCall, shExec }) => saveStaticRoute(ubusCall, shExec, input)),
  );
  ipcMain.handle('router:routeDelete', (_e, id: string, section: string) =>
    runAction(id, ({ ubusCall, shExec }) => deleteStaticRoute(ubusCall, shExec, section)),
  );
  ipcMain.handle('router:dnsSave', (_e, id: string, input: CustomDnsDomainInput) =>
    runAction(id, ({ ubusCall, shExec }) => saveDnsDomain(ubusCall, shExec, input)),
  );
  ipcMain.handle('router:dnsDelete', (_e, id: string, section: string) =>
    runAction(id, ({ ubusCall, shExec }) => deleteDnsDomain(ubusCall, shExec, section)),
  );

  ipcMain.handle('router:staticLeases', (_e, id: string) =>
    runData(id, ({ ubusCall }) => collectStaticLeases(ubusCall)),
  );
  ipcMain.handle('router:staticLeaseSave', (_e, id: string, input: StaticLeaseInput) =>
    runAction(id, ({ ubusCall, shExec }) => saveStaticLease(ubusCall, shExec, input)),
  );
  ipcMain.handle('router:staticLeaseDelete', (_e, id: string, section: string) =>
    runAction(id, ({ ubusCall, shExec }) => deleteStaticLease(ubusCall, shExec, section)),
  );
  ipcMain.handle('router:kickWifi', (_e, id: string, wifiDevice: string, mac: string) =>
    runAction(id, ({ ubusCall }) => kickWifiClient(ubusCall, wifiDevice, mac)),
  );

  ipcMain.handle('router:wifiCreate', (_e, id: string, input: WifiCreateInput) =>
    runAction(id, ({ ubusCall, shExec }) => createWifiNetwork(ubusCall, shExec, input)),
  );
  ipcMain.handle('router:wifiDelete', (_e, id: string, section: string) =>
    runAction(id, ({ ubusCall, shExec }) => deleteWifiNetwork(ubusCall, shExec, section)),
  );
  ipcMain.handle('router:wifiRadioUpdate', (_e, id: string, input: WifiRadioUpdateInput) =>
    runAction(id, ({ ubusCall, shExec }) => updateWifiRadio(ubusCall, shExec, input)),
  );

  ipcMain.handle('router:firewall', (_e, id: string) =>
    runData(id, ({ ubusCall }) => collectFirewall(ubusCall)),
  );
  ipcMain.handle('router:fwRedirectSave', (_e, id: string, input: FirewallRedirectInput) =>
    runAction(id, ({ ubusCall, shExec }) => saveFirewallRedirect(ubusCall, shExec, input)),
  );
  ipcMain.handle('router:fwRedirectDelete', (_e, id: string, section: string) =>
    runAction(id, ({ ubusCall, shExec }) => deleteFirewallSection(ubusCall, shExec, section)),
  );
  ipcMain.handle('router:fwRuleSave', (_e, id: string, input: FirewallRuleInput) =>
    runAction(id, ({ ubusCall, shExec }) => saveFirewallRule(ubusCall, shExec, input)),
  );
  ipcMain.handle('router:fwRuleDelete', (_e, id: string, section: string) =>
    runAction(id, ({ ubusCall, shExec }) => deleteFirewallSection(ubusCall, shExec, section)),
  );
  ipcMain.handle('router:fwZoneUpdate', (_e, id: string, input: FirewallZoneUpdateInput) =>
    runAction(id, ({ ubusCall, shExec }) => updateFirewallZone(ubusCall, shExec, input)),
  );

  ipcMain.handle('router:wgKeypair', (_e, id: string) =>
    runData(id, ({ shExec }) => generateWgKeypair(shExec)),
  );
  ipcMain.handle('router:wgTunnelCreate', (_e, id: string, input: WireGuardTunnelInput) =>
    runAction(id, ({ ubusCall, shExec }) => createWgTunnel(ubusCall, shExec, input)),
  );
  ipcMain.handle('router:wgTunnelDelete', (_e, id: string, name: string) =>
    runAction(id, ({ ubusCall, shExec }) => deleteWgTunnel(ubusCall, shExec, name)),
  );
  ipcMain.handle('router:wgPeerSave', (_e, id: string, input: WireGuardPeerInput) =>
    runAction(id, ({ ubusCall, shExec }) => saveWgPeer(ubusCall, shExec, input)),
  );
  ipcMain.handle('router:wgPeerDelete', (_e, id: string, section: string) =>
    runAction(id, ({ ubusCall, shExec }) => deleteWgPeer(ubusCall, shExec, section)),
  );

  ipcMain.handle('router:ovpnMgmt', (_e, id: string) =>
    runData(id, ({ ubusCall, shExec }) => collectOpenVpnMgmt(ubusCall, shExec)),
  );
  ipcMain.handle(
    'router:ovpnUserSave',
    (_e, id: string, username: string, password: string, isNew: boolean) =>
      runAction(id, ({ ubusCall, shExec }) =>
        saveOpenVpnUser(ubusCall, shExec, username, password, isNew),
      ),
  );
  ipcMain.handle('router:ovpnUserToggle', (_e, id: string, username: string, enabled: boolean) =>
    runAction(id, ({ ubusCall, shExec }) =>
      toggleOpenVpnUser(ubusCall, shExec, username, enabled),
    ),
  );
  ipcMain.handle('router:ovpnUserDelete', (_e, id: string, username: string) =>
    runAction(id, ({ ubusCall, shExec }) => deleteOpenVpnUser(ubusCall, shExec, username)),
  );
  ipcMain.handle('router:ovpnGlobalKey', async (_e, id: string, newPkp: string, rotateKey: boolean) => {
    try {
      const { ubusCall, shExec } = sshManager.getTransportContext(id);
      return await updateOpenVpnGlobalKey(ubusCall, shExec, newPkp, rotateKey);
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Failed to update key.' };
    }
  });
  ipcMain.handle('router:ovpnProfileDownload', async (_e, id: string, profileName: string) => {
    try {
      const { ubusCall, shExec } = sshManager.getTransportContext(id);
      return await downloadOpenVpnProfile(ubusCall, shExec, profileName);
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Download failed.' };
    }
  });

  ipcMain.handle('router:packages', (_e, id: string) =>
    runData(id, ({ shExec }) => collectPackages(shExec)),
  );
  ipcMain.handle(
    'router:packageAction',
    async (_e, id: string, action: 'update' | 'install' | 'remove', pkgName?: string) => {
      try {
        const { shExec } = sshManager.getTransportContext(id);
        return await runPackageAction(shExec, action, pkgName);
      } catch (err) {
        return {
          ok: false,
          stdout: '',
          stderr: err instanceof Error ? err.message : 'Package command failed.',
          code: 1,
        };
      }
    },
  );
  ipcMain.handle('router:sysSettings', (_e, id: string) =>
    runData(id, ({ ubusCall, shExec }) => collectSystemSettings(ubusCall, shExec)),
  );
  ipcMain.handle('router:sysSettingsSave', (_e, id: string, hostname: string, zonename: string) =>
    runAction(id, ({ ubusCall, shExec }) => saveSystemSettings(ubusCall, shExec, hostname, zonename)),
  );
  ipcMain.handle('router:changeRootPw', (_e, id: string, newPassword: string) =>
    runAction(id, ({ shExec }) => changeRootPassword(shExec, newPassword)),
  );
  ipcMain.handle('router:saveCrontab', (_e, id: string, content: string) =>
    runAction(id, ({ shExec }) => saveCrontab(shExec, content)),
  );
  ipcMain.handle('router:saveStartup', (_e, id: string, content: string) =>
    runAction(id, ({ shExec }) => saveStartupScript(shExec, content)),
  );
  ipcMain.handle('router:wol', (_e, id: string, mac: string, iface?: string) =>
    runAction(id, ({ shExec }) => wakeOnLan(shExec, mac, iface)),
  );
  ipcMain.handle('router:backupRestore', async (_e, id: string) => {
    try {
      const { shExec } = sshManager.getTransportContext(id);
      return await restoreBackupArchive(shExec);
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Backup restore failed.',
      };
    }
  });
  ipcMain.handle('router:uciChanges', (_e, id: string) =>
    runData(id, ({ shExec }) => collectUciChanges(shExec)),
  );
  ipcMain.handle('router:uciRevert', (_e, id: string, config?: string) =>
    runAction(id, ({ shExec }) => revertUciChanges(shExec, config)),
  );
}
