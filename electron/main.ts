import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { APP_NAME } from '../src/shared/brand';
import type {
  ActionResult,
  DataResult,
  DiagToolType,
  PbrPolicyInput,
  RouterProfileInput,
  RouterUserInput,
  ServiceActionType,
  WifiUpdateInput,
} from '../src/shared/types';
import type { ShellExecutor, UbusCaller } from './router-collectors';
import {
  collectPbr,
  collectVpn,
  collectWifi,
  deletePbrPolicy,
  savePbrPolicy,
  toggleWifiRadio,
  updateWifiNetwork,
} from './router-network-ops';
import {
  collectLogs,
  collectServices,
  collectUsers,
  createBackupArchive,
  deleteRouterUser,
  execConsoleCommand,
  execDiagnostic,
  rebootRouter,
  runServiceAction,
  saveRouterUser,
} from './router-system-ops';
import { registerCrudHandlers } from './ipc-crud';
import { SshManager } from './ssh-manager';
import { ProfileStorage } from './storage';
import { checkLatestGitHubRelease } from './update-checker';

const storage = new ProfileStorage();
const sshManager = new SshManager(storage);

async function runData<T>(
  profileId: string,
  fn: (ctx: { ubusCall: UbusCaller; shExec: ShellExecutor }) => Promise<T>,
): Promise<DataResult<T>> {
  try {
    const ctx = sshManager.getTransportContext(profileId);
    return { ok: true, data: await fn(ctx) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Operation failed.' };
  }
}

async function runAction(
  profileId: string,
  fn: (ctx: { ubusCall: UbusCaller; shExec: ShellExecutor }) => Promise<ActionResult>,
): Promise<ActionResult> {
  try {
    const ctx = sshManager.getTransportContext(profileId);
    return await fn(ctx);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Operation failed.' };
  }
}

function registerIpcHandlers(getMainWindow: () => BrowserWindow | null): void {
  ipcMain.handle('profiles:list', () => storage.listProfiles());
  ipcMain.handle('profiles:save', (_event, input: RouterProfileInput) =>
    storage.saveProfile(input),
  );
  ipcMain.handle('profiles:delete', (_event, id: string) => {
    sshManager.disconnect(id);
    return storage.deleteProfile(id);
  });
  ipcMain.handle('profiles:export', () => storage.exportProfiles());
  ipcMain.handle('profiles:import', () => storage.importProfiles());

  ipcMain.handle('dialog:pickKeyFile', async () => {
    const win = getMainWindow();
    const sshDir = path.join(os.homedir(), '.ssh');
    const options: Electron.OpenDialogOptions = {
      title: 'Select SSH Private Key',
      defaultPath: sshDir,
      properties: ['openFile', 'showHiddenFiles'],
    };
    const result = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }
    return result.filePaths[0];
  });

  ipcMain.handle('ssh:test', (_event, input: RouterProfileInput) =>
    sshManager.testConnection(input),
  );
  ipcMain.handle('ssh:connect', (_event, profileId: string) => sshManager.connect(profileId));
  ipcMain.handle('ssh:connectDirect', (_event, input: RouterProfileInput) =>
    sshManager.connectDirect(input),
  );
  registerCrudHandlers(sshManager, runData, runAction);
  ipcMain.handle('ssh:disconnect', (_event, profileId: string) => {
    sshManager.disconnect(profileId);
  });
  ipcMain.handle('ssh:connections', () => sshManager.getConnections());
  ipcMain.handle('ssh:fetchBoard', (_event, profileId: string) =>
    sshManager.fetchBoard(profileId),
  );
  ipcMain.handle('router:dashboard', (_event, profileId: string) =>
    sshManager.fetchDashboard(profileId),
  );
  ipcMain.handle('router:interfaces', (_event, profileId: string) =>
    sshManager.fetchInterfaces(profileId),
  );
  ipcMain.handle(
    'router:interfaceAction',
    (_event, profileId: string, interfaceName: string, action: 'reconnect' | 'up' | 'down') =>
      sshManager.interfaceAction(profileId, interfaceName, action),
  );
  ipcMain.handle('router:clients', (_event, profileId: string) =>
    sshManager.fetchClients(profileId),
  );
  ipcMain.handle('router:wifi', (_event, profileId: string) =>
    runData(profileId, ({ ubusCall }) => collectWifi(ubusCall)),
  );
  ipcMain.handle('router:wifiUpdate', (_event, profileId: string, input: WifiUpdateInput) =>
    runAction(profileId, ({ ubusCall, shExec }) => updateWifiNetwork(ubusCall, shExec, input)),
  );
  ipcMain.handle(
    'router:wifiToggleRadio',
    (_event, profileId: string, radioSection: string, disabled: boolean) =>
      runAction(profileId, ({ ubusCall, shExec }) =>
        toggleWifiRadio(ubusCall, shExec, radioSection, disabled),
      ),
  );
  ipcMain.handle('router:vpn', (_event, profileId: string) =>
    runData(profileId, ({ ubusCall, shExec }) => collectVpn(ubusCall, shExec)),
  );
  ipcMain.handle('router:pbr', (_event, profileId: string) =>
    runData(profileId, ({ ubusCall }) => collectPbr(ubusCall)),
  );
  ipcMain.handle('router:pbrSave', (_event, profileId: string, input: PbrPolicyInput) =>
    runAction(profileId, ({ ubusCall, shExec }) => savePbrPolicy(ubusCall, shExec, input)),
  );
  ipcMain.handle('router:pbrDelete', (_event, profileId: string, section: string) =>
    runAction(profileId, ({ ubusCall, shExec }) => deletePbrPolicy(ubusCall, shExec, section)),
  );
  ipcMain.handle('router:services', (_event, profileId: string) =>
    runData(profileId, ({ ubusCall }) => collectServices(ubusCall)),
  );
  ipcMain.handle(
    'router:serviceAction',
    (_event, profileId: string, name: string, action: ServiceActionType) =>
      runAction(profileId, ({ ubusCall, shExec }) => runServiceAction(ubusCall, shExec, name, action)),
  );
  ipcMain.handle('router:users', (_event, profileId: string) =>
    runData(profileId, ({ ubusCall }) => collectUsers(ubusCall)),
  );
  ipcMain.handle('router:userSave', (_event, profileId: string, input: RouterUserInput) =>
    runAction(profileId, ({ ubusCall, shExec }) => saveRouterUser(ubusCall, shExec, input)),
  );
  ipcMain.handle('router:userDelete', (_event, profileId: string, section: string) =>
    runAction(profileId, ({ ubusCall, shExec }) => deleteRouterUser(ubusCall, shExec, section)),
  );
  ipcMain.handle('router:logs', (_event, profileId: string, lines?: number) =>
    runData(profileId, ({ shExec }) => collectLogs(shExec, lines)),
  );
  ipcMain.handle('router:exec', async (_event, profileId: string, command: string) => {
    try {
      const { shExec } = sshManager.getTransportContext(profileId);
      return await execConsoleCommand(shExec, command);
    } catch (err) {
      return {
        ok: false,
        stdout: '',
        stderr: err instanceof Error ? err.message : 'Command failed.',
        code: 1,
      };
    }
  });
  ipcMain.handle(
    'router:diag',
    async (
      _event,
      profileId: string,
      tool: DiagToolType,
      target: string,
      sourceInterface?: string,
    ) => {
      try {
        const { shExec } = sshManager.getTransportContext(profileId);
        return await execDiagnostic(shExec, tool, target, sourceInterface);
      } catch (err) {
        return {
          ok: false,
          stdout: '',
          stderr: err instanceof Error ? err.message : 'Diagnostic failed.',
          code: 1,
        };
      }
    },
  );
  ipcMain.handle('router:backup', async (_event, profileId: string) => {
    try {
      const { connection, shExec } = sshManager.getTransportContext(profileId);
      const hostname = connection.board?.hostname || connection.profileName;
      return await createBackupArchive(shExec, hostname);
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Backup failed.',
      };
    }
  });
  ipcMain.handle('router:reboot', (_event, profileId: string) =>
    runAction(profileId, ({ ubusCall, shExec }) => rebootRouter(ubusCall, shExec)),
  );
  ipcMain.handle('app:checkUpdates', () => checkLatestGitHubRelease());
  ipcMain.handle('app:openExternal', async (_event, url: string) => {
    if (typeof url === 'string' && url.startsWith('https://github.com/')) {
      await shell.openExternal(url);
    }
  });
  ipcMain.handle('pty:start', (_event, profileId: string, cols: number, rows: number) =>
    sshManager.startPty(
      profileId,
      cols,
      rows,
      (data) => {
        const win = getMainWindow();
        if (win && !win.isDestroyed()) win.webContents.send('pty:data', profileId, data);
      },
      () => {
        const win = getMainWindow();
        if (win && !win.isDestroyed()) win.webContents.send('pty:exit', profileId);
      },
    ),
  );
  ipcMain.on('pty:write', (_event, profileId: string, data: string) => {
    sshManager.writePty(profileId, data);
  });
  ipcMain.on('pty:resize', (_event, profileId: string, cols: number, rows: number) => {
    sshManager.resizePty(profileId, cols, rows);
  });
  ipcMain.on('pty:close', (_event, profileId: string) => {
    sshManager.closePty(profileId);
  });
}

function isPortOpen(port: number, host = '127.0.0.1', timeoutMs = 250): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.createConnection({ port, host });
    const done = (result: boolean): void => {
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

async function createMainWindow(): Promise<BrowserWindow> {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: APP_NAME,
    icon: path.join(__dirname, '../../build', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    backgroundColor: '#020617',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.setMenuBarVisibility(false);

  win.once('ready-to-show', () => {
    win.show();
    win.focus();
  });

  const distHtml = path.join(__dirname, '../../dist/index.html');
  const explicitDevUrl = process.env.VITE_DEV_SERVER_URL;

  if (explicitDevUrl) {
    await win.loadURL(explicitDevUrl);
  } else if (!app.isPackaged && (await isPortOpen(5173))) {
    await win.loadURL('http://localhost:5173');
  } else {
    await win.loadFile(distHtml);
  }

  win.show();
  win.focus();

  return win;
}

let mainWindow: BrowserWindow | null = null;

app.whenReady().then(async () => {
  registerIpcHandlers(() => mainWindow);
  mainWindow = await createMainWindow();
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = await createMainWindow();
    }
  });
});

app.on('before-quit', () => {
  sshManager.disconnectAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
