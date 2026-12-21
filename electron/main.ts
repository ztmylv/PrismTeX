import { app, BrowserWindow, ipcMain } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { AppSettings, CompileRequest, EngineId, TemplateId } from '../shared/types';
import {
  cancelCompile,
  compileLatex,
  detectEngines,
  forwardSyncQuery,
  installTectonic,
  inverseSyncQuery,
  setUserDataDir,
} from './compiler';
import {
  applyTemplate,
  exportPdfDialog,
  getDemoWorkspace,
  listFileTree,
  loadSettings,
  openFileDialog,
  openFolderDialog,
  pickExecutableDialog,
  saveSettings,
} from './fsManager';
import {
  checkForUpdates,
  downloadUpdate,
  getUpdateState,
  initUpdater,
  installUpdate,
  openReleasePage,
  setUpdaterGithubToken,
} from './updater';

let mainWindow: BrowserWindow | null = null;

function createWindow() {
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  const isSmokeTest = process.env.PRISMTEX_SMOKE_TEST === '1';
  const iconCandidate = path.join(__dirname, '..', 'build', 'icon.ico');
  const windowIcon = fs.existsSync(iconCandidate) ? iconCandidate : undefined;

  mainWindow = new BrowserWindow({
    width: 1460,
    height: 920,
    minWidth: 1024,
    minHeight: 680,
    frame: false,
    show: !isSmokeTest,
    titleBarStyle: 'hidden',
    backgroundColor: '#070913',
    ...(windowIcon ? { icon: windowIcon } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });

  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('window:maximize-change', true);
  });
  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('window:maximize-change', false);
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  if (isSmokeTest) {
    mainWindow.webContents.once('did-finish-load', () => {
      console.log('PRISMTEX_SMOKE_OK');
      setTimeout(() => {
        app.quit();
      }, 600);
    });
    mainWindow.webContents.once('did-fail-load', (_e, code, desc) => {
      console.error(`PRISMTEX_SMOKE_FAIL:${code}:${desc}`);
      app.exit(1);
    });
  } else if (app.isPackaged) {
    mainWindow.webContents.once('did-finish-load', () => {
      setTimeout(() => {
        checkForUpdates().catch(() => {
          // Non-blocking background update check; errors are surfaced in state only
        });
      }, 5000);
    });
  }
}

function registerIpc() {
  // Window controls
  ipcMain.handle('window:minimize', () => mainWindow?.minimize());
  ipcMain.handle('window:maximize', () => {
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
      return false;
    }
    mainWindow.maximize();
    return true;
  });
  ipcMain.handle('window:close', () => mainWindow?.close());
  ipcMain.handle('window:isMaximized', () => mainWindow?.isMaximized() ?? false);

  // Engine detection & install
  ipcMain.handle('engine:detect', async (_e, customPath?: string) => {
    const settings = loadSettings();
    return detectEngines(settings.engine as EngineId, customPath ?? settings.customEnginePath);
  });

  ipcMain.handle('engine:install-tectonic', async () => {
    return installTectonic((progress) => {
      mainWindow?.webContents.send('engine:install-progress', progress);
    });
  });

  // Compile
  ipcMain.handle('latex:compile', async (_e, req: CompileRequest) => {
    return compileLatex(req, (stage, message) => {
      mainWindow?.webContents.send('latex:compile-status', {
        projectRoot: req.projectRoot,
        stage,
        message,
      });
    });
  });

  ipcMain.handle('latex:cancel', (_e, projectRoot: string) => {
    cancelCompile(projectRoot);
  });

  // SyncTeX
  ipcMain.handle('synctex:forward', (_e, projectRoot: string, filePath: string, line: number) => {
    return forwardSyncQuery(projectRoot, filePath, line);
  });
  ipcMain.handle('synctex:inverse', (_e, projectRoot: string, page: number, xPt: number, yPt: number) => {
    return inverseSyncQuery(projectRoot, page, xPt, yPt);
  });

  // File system
  ipcMain.handle('fs:get-demo', () => getDemoWorkspace());
  ipcMain.handle('fs:open-folder', () => openFolderDialog());
  ipcMain.handle('fs:open-file', () => openFileDialog());
  ipcMain.handle('fs:list-tree', (_e, rootPath: string) => listFileTree(rootPath));
  ipcMain.handle('fs:read-file', (_e, filePath: string) => fs.readFileSync(filePath, 'utf8'));
  ipcMain.handle('fs:write-file', (_e, filePath: string, content: string) => {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, content, 'utf8');
  });
  ipcMain.handle('fs:create-file', (_e, dirPath: string, fileName: string, content = '') => {
    const safeName = fileName.trim().replace(/[<>:"/\\|?*]/g, '_');
    const fullPath = path.join(dirPath, safeName);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    if (!fs.existsSync(fullPath)) {
      fs.writeFileSync(fullPath, content, 'utf8');
    }
    return fullPath;
  });
  ipcMain.handle('fs:export-pdf', (_e, pdfPath: string, defaultName: string) => exportPdfDialog(pdfPath, defaultName));
  ipcMain.handle('fs:apply-template', (_e, templateId: TemplateId, targetDir?: string) =>
    applyTemplate(templateId, targetDir)
  );
  ipcMain.handle('fs:pick-executable', () => pickExecutableDialog());

  // Settings
  ipcMain.handle('settings:load', () => loadSettings());
  ipcMain.handle('settings:save', (_e, settings: AppSettings) => saveSettings(settings));

  // Auto-Updater
  ipcMain.handle('updater:get-state', () => getUpdateState());
  ipcMain.handle('updater:check', () => checkForUpdates());
  ipcMain.handle('updater:download', () => downloadUpdate());
  ipcMain.handle('updater:install', () => installUpdate());
  ipcMain.handle('updater:open-release', () => openReleasePage());
  ipcMain.handle('updater:set-token', (_e, token: string) => setUpdaterGithubToken(token));
}

app.whenReady().then(() => {
  setUserDataDir(app.getPath('userData'));
  initUpdater(() => mainWindow);
  registerIpc();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
