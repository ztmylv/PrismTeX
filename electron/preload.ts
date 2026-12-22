import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppSettings,
  CompileRequest,
  CreateTemplateProjectOptions,
  InstallProgress,
  PrismTexApi,
  ProjectCompileStatus,
  ProjectSessionPatch,
  ProjectUpdatePatch,
  TemplateId,
  UpdateState,
} from '../shared/types';

const api: PrismTexApi = {
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    maximize: () => ipcRenderer.invoke('window:maximize'),
    close: () => ipcRenderer.invoke('window:close'),
    isMaximized: () => ipcRenderer.invoke('window:isMaximized'),
    onMaximizeChange: (cb) => {
      const listener = (_e: Electron.IpcRendererEvent, val: boolean) => cb(val);
      ipcRenderer.on('window:maximize-change', listener);
      return () => ipcRenderer.removeListener('window:maximize-change', listener);
    },
  },
  engine: {
    detect: (customPath?: string) => ipcRenderer.invoke('engine:detect', customPath),
    installTectonic: () => ipcRenderer.invoke('engine:install-tectonic'),
    onInstallProgress: (cb: (p: InstallProgress) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, p: InstallProgress) => cb(p);
      ipcRenderer.on('engine:install-progress', listener);
      return () => ipcRenderer.removeListener('engine:install-progress', listener);
    },
  },
  latex: {
    compile: (req: CompileRequest) => ipcRenderer.invoke('latex:compile', req),
    cancel: (projectRoot: string) => ipcRenderer.invoke('latex:cancel', projectRoot),
    onCompileStatus: (cb) => {
      const listener = (_e: Electron.IpcRendererEvent, msg: { projectRoot: string; stage: string; message: string }) =>
        cb(msg);
      ipcRenderer.on('latex:compile-status', listener);
      return () => ipcRenderer.removeListener('latex:compile-status', listener);
    },
  },
  synctex: {
    forward: (projectRoot: string, filePath: string, line: number) =>
      ipcRenderer.invoke('synctex:forward', projectRoot, filePath, line),
    inverse: (projectRoot: string, page: number, xPt: number, yPt: number) =>
      ipcRenderer.invoke('synctex:inverse', projectRoot, page, xPt, yPt),
  },
  fs: {
    getDemoWorkspace: () => ipcRenderer.invoke('fs:get-demo'),
    openFolder: () => ipcRenderer.invoke('fs:open-folder'),
    openFile: () => ipcRenderer.invoke('fs:open-file'),
    listTree: (rootPath: string) => ipcRenderer.invoke('fs:list-tree', rootPath),
    readFile: (filePath: string) => ipcRenderer.invoke('fs:read-file', filePath),
    writeFile: (filePath: string, content: string) => ipcRenderer.invoke('fs:write-file', filePath, content),
    createFile: (dirPath: string, fileName: string, content?: string) =>
      ipcRenderer.invoke('fs:create-file', dirPath, fileName, content),
    exportPdf: (pdfPath: string, defaultName: string) => ipcRenderer.invoke('fs:export-pdf', pdfPath, defaultName),
    applyTemplate: (templateId: TemplateId, targetDir?: string) =>
      ipcRenderer.invoke('fs:apply-template', templateId, targetDir),
    pickExecutable: () => ipcRenderer.invoke('fs:pick-executable'),
  },
  settings: {
    load: () => ipcRenderer.invoke('settings:load'),
    save: (settings: AppSettings) => ipcRenderer.invoke('settings:save', settings),
  },
  projects: {
    list: () => ipcRenderer.invoke('projects:list'),
    getInitialWorkspace: () => ipcRenderer.invoke('projects:get-initial'),
    openById: (projectId: string, preferredFile?: string) =>
      ipcRenderer.invoke('projects:open-by-id', projectId, preferredFile),
    importFolder: () => ipcRenderer.invoke('projects:import-folder'),
    createFromTemplate: (opts: CreateTemplateProjectOptions) =>
      ipcRenderer.invoke('projects:create-template', opts),
    registerWorkspace: (rootPath: string, mainFile?: string, name?: string) =>
      ipcRenderer.invoke('projects:register', rootPath, mainFile, name),
    updateMeta: (projectId: string, patch: ProjectUpdatePatch) =>
      ipcRenderer.invoke('projects:update-meta', projectId, patch),
    saveSession: (projectId: string, session: ProjectSessionPatch) =>
      ipcRenderer.invoke('projects:save-session', projectId, session),
    recordCompile: (projectId: string, status: ProjectCompileStatus) =>
      ipcRenderer.invoke('projects:record-compile', projectId, status),
    remove: (projectId: string) => ipcRenderer.invoke('projects:remove', projectId),
    relocate: (projectId: string) => ipcRenderer.invoke('projects:relocate', projectId),
    revealInExplorer: (projectId: string) => ipcRenderer.invoke('projects:reveal', projectId),
    getPreview: (projectId: string, filePath?: string) =>
      ipcRenderer.invoke('projects:get-preview', projectId, filePath),
  },
  updater: {
    getState: () => ipcRenderer.invoke('updater:get-state'),
    checkForUpdates: () => ipcRenderer.invoke('updater:check'),
    downloadUpdate: () => ipcRenderer.invoke('updater:download'),
    installUpdate: () => ipcRenderer.invoke('updater:install'),
    openReleasePage: () => ipcRenderer.invoke('updater:open-release'),
    setGithubToken: (token: string) => ipcRenderer.invoke('updater:set-token', token),
    onStateChange: (cb: (state: UpdateState) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, state: UpdateState) => cb(state);
      ipcRenderer.on('updater:state-change', listener);
      return () => ipcRenderer.removeListener('updater:state-change', listener);
    },
  },
};

contextBridge.exposeInMainWorld('prismtex', api);
