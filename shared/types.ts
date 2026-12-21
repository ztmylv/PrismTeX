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

export interface SyncTexRect {
  page: number;
  /** Left offset in PDF points (72 DPI), top-left origin */
  x: number;
  /** Top offset in PDF points (72 DPI), top-left origin */
  y: number;
  width: number;
  height: number;
}

export interface ForwardSyncResult {
  page: number;
  rects: SyncTexRect[];
  file: string;
  line: number;
}

export interface InverseSyncResult {
  file: string;
  line: number;
  column: number;
  rect: SyncTexRect;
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

export type AppTheme = 'dark' | 'light';
export type EditorThemeId = 'obsidian-glass' | 'aurora-dusk' | 'glacier-light' | 'nordic-mist';
export type DisplayModePreset = 'standard' | 'focus' | 'zen';
export type LayoutMode = 'split' | 'editor' | 'preview';
export type TemplateId = 'academic' | 'math-notes' | 'chinese-xelatex';

export interface AppSettings {
  theme: AppTheme;
  quietMode: boolean;
  autoCompile: boolean;
  autoCompileDelayMs: number;
  syncMode: boolean;
  pdfDarkInvert: boolean;
  engine: EngineId;
  customEnginePath: string;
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
};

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
}
