export type EngineId = 'auto' | 'tectonic' | 'xelatex' | 'pdflatex' | 'lualatex' | 'latexmk';

export type ConcreteEngineId = Exclude<EngineId, 'auto'>;

export interface EngineInfo {
  id: ConcreteEngineId;
  name: string;
  path: string;
  version: string;
  source: 'managed' | 'system' | 'custom';
}

export interface EngineStatus {
  engines: EngineInfo[];
  activeEngine: ConcreteEngineId | null;
  configuredEngine: EngineId;
  customPath: string;
  managedTectonicPath: string;
}

export interface DiagnosticItem {
  id: string;
  severity: 'error' | 'warning';
  file: string;
  line: number;
  message: string;
  raw: string;
}

export interface CompileRequest {
  projectRoot: string;
  mainFile: string;
  engine?: EngineId;
  customPath?: string;
}

export interface CompileResult {
  success: boolean;
  cancelled?: boolean;
  engineUsed: ConcreteEngineId | null;
  durationMs: number;
  pdfData: Uint8Array | null;
  pdfPath: string | null;
  synctexPath: string | null;
  hasSyncTex: boolean;
  diagnostics: DiagnosticItem[];
  log: string;
  errorMessage?: string;
}

export type SyncBlockKind = 'line' | 'figure' | 'table' | 'equation' | 'block';

export interface SyncBlockRange {
  startLine: number;
  endLine: number;
  kind: Exclude<SyncBlockKind, 'line'>;
  envName: string;
}

export interface SyncTexRect {
  page: number;
  /** Left offset in PDF points (72 DPI), top-left origin */
  x: number;
  /** Top offset in PDF points (72 DPI), top-left origin */
  y: number;
  width: number;
  height: number;
  /** Semantic highlight target kind; omitted or 'line' for standard text lines */
  kind?: SyncBlockKind;
}

export interface ForwardSyncResult {
  page: number;
  rects: SyncTexRect[];
  file: string;
  line: number;
  /** Present when the cursor line is inside a unified structural block (figure/table/algorithm/etc.) */
  blockRange?: SyncBlockRange;
}

export interface InverseSyncResult {
  file: string;
  line: number;
  column: number;
  rect: SyncTexRect;
  /** Inclusive end line when the clicked PDF element maps to a multi-line structural block */
  endLine?: number;
  /** Present when the clicked PDF element maps to a unified structural block */
  blockRange?: SyncBlockRange;
  /** Highlight rects for the matched target (typically `[rect]`, or multiple rects if split) */
  rects?: SyncTexRect[];
}

export interface FileNode {
  name: string;
  path: string;
  isDirectory: boolean;
  children?: FileNode[];
}

export interface WorkspaceInfo {
  rootPath: string;
  name: string;
  mainFile: string;
  files: FileNode[];
}

export type ProjectCompileStatus = 'uncompiled' | 'success' | 'warning' | 'error';

export interface ProjectRecord {
  id: string;
  name: string;
  rootPath: string;
  mainFile: string;
  lastActiveFile: string;
  openTabs: string[];
  tags: string[];
  pinned: boolean;
  notes: string;
  createdAt: number;
  lastOpenedAt: number;
  lastCompiledAt: number | null;
  lastCompileStatus: ProjectCompileStatus;
  exists: boolean;
  texFileCount: number;
  totalFileCount: number;
  previewFiles: string[];
  isDemo?: boolean;
}

export interface ProjectRegistryState {
  projects: ProjectRecord[];
  lastProjectId: string | null;
}

export interface ProjectUpdatePatch {
  name?: string;
  tags?: string[];
  pinned?: boolean;
  notes?: string;
  mainFile?: string;
}

export interface ProjectSessionPatch {
  mainFile?: string;
  lastActiveFile?: string;
  openTabs?: string[];
}

export interface OpenProjectResult {
  workspace: WorkspaceInfo;
  project: ProjectRecord;
  activeFile: string;
  openTabs: string[];
  fallbackUsed?: boolean;
  fallbackNotice?: string;
}

export interface CreateTemplateProjectOptions {
  templateId: TemplateId;
  name?: string;
  targetDir?: string;
  chooseDirectory?: boolean;
}

export interface ProjectPreviewData {
  projectId: string;
  filePath: string;
  fileName: string;
  texSource: string;
  pdfData: Uint8Array | null;
  pdfSource: 'build-cache' | 'project-pdf' | null;
  texFiles: string[];
  exists: boolean;
}

export type AppTheme = 'dark' | 'light';
export type EditorThemeId = 'obsidian-glass' | 'aurora-dusk' | 'glacier-light' | 'nordic-mist';
export type DisplayModePreset = 'standard' | 'focus' | 'zen';
export type LayoutMode = 'split' | 'editor' | 'preview';
export type TemplateId = 'academic' | 'math-notes' | 'chinese-xelatex';

export type BackgroundType = 'aurora' | 'gradient' | 'solid';
export type BackgroundPresetId =
  | 'obsidian'
  | 'graphite'
  | 'midnight'
  | 'arctic'
  | 'ivory'
  | 'sage'
  | 'lavender'
  | 'ocean';
export type MathPreviewMode = 'source' | 'hover' | 'inline' | 'display' | 'live';
export type CompileUiPhase =
  | 'uncompiled'
  | 'compiling'
  | 'loading-pdf'
  | 'success'
  | 'warning'
  | 'compile-error'
  | 'pdf-load-error';

export interface AppSettings {
  theme: AppTheme;
  quietMode: boolean;
  autoCompile: boolean;
  autoCompileDelayMs: number;
  syncMode: boolean;
  pdfDarkInvert: boolean;
  engine: EngineId;
  customEnginePath: string;
  // Background & Liquid Glass appearance settings
  backgroundType: BackgroundType;
  backgroundPreset: BackgroundPresetId;
  solidColor: string;
  auroraColors: [string, string, string];
  auroraSpeed: number; // 0.1..2.0
  backgroundBrightness: number; // 0.5..1.5
  backgroundSaturation: number; // 0.0..1.6
  glassOpacity: number; // 0.25..0.92
  glassBlur: number; // 6..36
  glassRefraction: number; // 0..100
  // Editor display settings
  displayMode: DisplayModePreset;
  editorTheme: EditorThemeId;
  ligatures: boolean;
  fontSize: number;
  lineHeight: number;
  maxWidth: number; // 0 = full width, else ch value e.g. 72, 82, 92
  wordWrap: boolean;
  lineNumbers: boolean;
  indentGuides: boolean;
  codeFolding: boolean;
  katexPreview: boolean;
  mathPreviewMode: MathPreviewMode;
  ignoreWarnings: boolean;
  githubToken?: string;
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  quietMode: false,
  autoCompile: true,
  autoCompileDelayMs: 750,
  syncMode: true,
  pdfDarkInvert: false,
  engine: 'auto',
  customEnginePath: '',
  backgroundType: 'aurora',
  backgroundPreset: 'obsidian',
  solidColor: '#0b0e16',
  auroraColors: ['#1e3a5f', '#2d2554', '#16424a'],
  auroraSpeed: 0.55,
  backgroundBrightness: 1.0,
  backgroundSaturation: 0.85,
  glassOpacity: 0.62,
  glassBlur: 20,
  glassRefraction: 68,
  displayMode: 'standard',
  editorTheme: 'obsidian-glass',
  ligatures: true,
  fontSize: 14.5,
  lineHeight: 1.65,
  maxWidth: 0,
  wordWrap: true,
  lineNumbers: true,
  indentGuides: true,
  codeFolding: true,
  katexPreview: true,
  mathPreviewMode: 'live',
  ignoreWarnings: false,
  githubToken: '',
};

export type UpdaterStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'not-available'
  | 'downloading'
  | 'downloaded'
  | 'error';

export interface UpdateState {
  status: UpdaterStatus;
  currentVersion: string;
  latestVersion: string | null;
  releaseName: string | null;
  releaseNotes: string | null;
  releaseUrl: string | null;
  downloadUrl: string | null;
  downloadedFilePath: string | null;
  progressPercent: number;
  bytesPerSecond: number;
  transferred: number;
  total: number;
  isPackaged: boolean;
  error: string | null;
  needsAuth: boolean;
  checkedAt: number | null;
}

export interface InstallProgress {
  stage: 'fetching' | 'downloading' | 'extracting' | 'verifying' | 'done' | 'error';
  percent: number;
  message: string;
}

export interface PrismTexApi {
  window: {
    minimize: () => Promise<void>;
    maximize: () => Promise<boolean>;
    close: () => Promise<void>;
    isMaximized: () => Promise<boolean>;
    onMaximizeChange: (cb: (maximized: boolean) => void) => () => void;
  };
  engine: {
    detect: (customPath?: string) => Promise<EngineStatus>;
    installTectonic: () => Promise<{ success: boolean; path?: string; version?: string; error?: string }>;
    onInstallProgress: (cb: (progress: InstallProgress) => void) => () => void;
  };
  latex: {
    compile: (req: CompileRequest) => Promise<CompileResult>;
    cancel: (projectRoot: string) => Promise<void>;
    onCompileStatus: (cb: (msg: { projectRoot: string; stage: string; message: string }) => void) => () => void;
  };
  synctex: {
    forward: (projectRoot: string, filePath: string, line: number) => Promise<ForwardSyncResult | null>;
    inverse: (projectRoot: string, page: number, xPt: number, yPt: number) => Promise<InverseSyncResult | null>;
  };
  fs: {
    getDemoWorkspace: () => Promise<WorkspaceInfo>;
    openFolder: () => Promise<WorkspaceInfo | null>;
    openFile: () => Promise<{ workspace: WorkspaceInfo; filePath: string } | null>;
    listTree: (rootPath: string) => Promise<FileNode[]>;
    readFile: (filePath: string) => Promise<string>;
    writeFile: (filePath: string, content: string) => Promise<void>;
    createFile: (dirPath: string, fileName: string, content?: string) => Promise<string>;
    exportPdf: (pdfPath: string, defaultName: string) => Promise<string | null>;
    applyTemplate: (templateId: TemplateId, targetDir?: string) => Promise<WorkspaceInfo>;
    pickExecutable: () => Promise<string | null>;
  };
  settings: {
    load: () => Promise<AppSettings>;
    save: (settings: AppSettings) => Promise<void>;
  };
  projects: {
    list: () => Promise<ProjectRegistryState>;
    getInitialWorkspace: () => Promise<OpenProjectResult>;
    openById: (projectId: string, preferredFile?: string) => Promise<OpenProjectResult | null>;
    importFolder: () => Promise<{ project: ProjectRecord; workspace: WorkspaceInfo } | null>;
    createFromTemplate: (opts: CreateTemplateProjectOptions) => Promise<OpenProjectResult | null>;
    registerWorkspace: (rootPath: string, mainFile?: string, name?: string) => Promise<ProjectRecord>;
    updateMeta: (projectId: string, patch: ProjectUpdatePatch) => Promise<ProjectRecord | null>;
    saveSession: (projectId: string, session: ProjectSessionPatch) => Promise<void>;
    recordCompile: (projectId: string, status: ProjectCompileStatus) => Promise<void>;
    remove: (projectId: string) => Promise<ProjectRegistryState>;
    relocate: (projectId: string) => Promise<ProjectRecord | null>;
    revealInExplorer: (projectId: string) => Promise<boolean>;
    getPreview: (projectId: string, filePath?: string) => Promise<ProjectPreviewData | null>;
  };
  updater: {
    getState: () => Promise<UpdateState>;
    checkForUpdates: () => Promise<UpdateState>;
    downloadUpdate: () => Promise<{
      started: boolean;
      filePath?: string;
      openedExternal?: boolean;
      error?: string;
    }>;
    installUpdate: () => Promise<{ ok: boolean; error?: string }>;
    openReleasePage: () => Promise<void>;
    setGithubToken: (token: string) => Promise<void>;
    onStateChange: (cb: (state: UpdateState) => void) => () => void;
  };
}
