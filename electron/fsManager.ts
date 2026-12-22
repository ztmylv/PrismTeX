import { dialog, app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type BackgroundPresetId,
  type BackgroundType,
  type FileNode,
  type MathPreviewMode,
  type TemplateId,
  type WorkspaceInfo,
} from '../shared/types';
import { TEMPLATES } from './templates';

const VALID_BACKGROUND_TYPES = new Set<BackgroundType>(['aurora', 'gradient', 'solid']);
const VALID_BACKGROUND_PRESETS = new Set<BackgroundPresetId>([
  'obsidian',
  'graphite',
  'midnight',
  'arctic',
  'ivory',
  'sage',
  'lavender',
  'ocean',
]);
const VALID_MATH_MODES = new Set<MathPreviewMode>(['source', 'hover', 'inline', 'display', 'live']);

function clampNum(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

const IGNORED_NAMES = new Set([
  '.git',
  'node_modules',
  '.prismtex-build',
  'dist',
  'dist-electron',
  '.DS_Store',
]);

const IGNORED_EXTS = new Set(['.aux', '.log', '.out', '.toc', '.fls', '.fdb_latexmk', '.synctex', '.gz', '.bbl', '.blg']);

function getSettingsPath(): string {
  return path.join(app.getPath('userData'), 'settings.json');
}

export function loadSettings(): AppSettings {
  try {
    const file = getSettingsPath();
    if (!fs.existsSync(file)) return { ...DEFAULT_SETTINGS, auroraColors: [...DEFAULT_SETTINGS.auroraColors] };
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    const parsed: Record<string, unknown> = raw && typeof raw === 'object' ? raw : {};
    const merged: AppSettings = {
      ...DEFAULT_SETTINGS,
      ...(parsed as Partial<AppSettings>),
      auroraColors: [...DEFAULT_SETTINGS.auroraColors],
    };

    // Backward-compatible migration for backgroundType & quietMode
    if (typeof parsed.backgroundType === 'string' && VALID_BACKGROUND_TYPES.has(parsed.backgroundType as BackgroundType)) {
      merged.backgroundType = parsed.backgroundType as BackgroundType;
    } else {
      merged.backgroundType = parsed.quietMode === true ? 'gradient' : DEFAULT_SETTINGS.backgroundType;
    }

    // Backward-compatible migration for backgroundPreset
    if (
      typeof parsed.backgroundPreset === 'string' &&
      VALID_BACKGROUND_PRESETS.has(parsed.backgroundPreset as BackgroundPresetId)
    ) {
      merged.backgroundPreset = parsed.backgroundPreset as BackgroundPresetId;
    } else {
      merged.backgroundPreset = merged.theme === 'light' ? 'arctic' : DEFAULT_SETTINGS.backgroundPreset;
    }

    // Solid color & Aurora 3-color tuple validation
    if (typeof parsed.solidColor === 'string' && parsed.solidColor.trim().length > 0) {
      merged.solidColor = parsed.solidColor.trim();
    } else {
      merged.solidColor = merged.theme === 'light' ? '#eff3f8' : DEFAULT_SETTINGS.solidColor;
    }

    if (
      Array.isArray(parsed.auroraColors) &&
      parsed.auroraColors.length === 3 &&
      parsed.auroraColors.every((c) => typeof c === 'string' && c.trim().length > 0)
    ) {
      merged.auroraColors = [
        parsed.auroraColors[0].trim(),
        parsed.auroraColors[1].trim(),
        parsed.auroraColors[2].trim(),
      ];
    }

    // Numeric range clamping
    merged.auroraSpeed = clampNum(parsed.auroraSpeed, 0.1, 2.0, DEFAULT_SETTINGS.auroraSpeed);
    merged.backgroundBrightness = clampNum(
      parsed.backgroundBrightness,
      0.5,
      1.5,
      DEFAULT_SETTINGS.backgroundBrightness
    );
    merged.backgroundSaturation = clampNum(
      parsed.backgroundSaturation,
      0.0,
      1.6,
      DEFAULT_SETTINGS.backgroundSaturation
    );
    merged.glassOpacity = clampNum(parsed.glassOpacity, 0.25, 0.92, DEFAULT_SETTINGS.glassOpacity);
    merged.glassBlur = clampNum(parsed.glassBlur, 6, 36, DEFAULT_SETTINGS.glassBlur);
    merged.glassRefraction = clampNum(parsed.glassRefraction, 0, 100, DEFAULT_SETTINGS.glassRefraction);

    // Backward-compatible migration for mathPreviewMode & katexPreview
    if (typeof parsed.mathPreviewMode === 'string' && VALID_MATH_MODES.has(parsed.mathPreviewMode as MathPreviewMode)) {
      merged.mathPreviewMode = parsed.mathPreviewMode as MathPreviewMode;
    } else if (parsed.katexPreview === false) {
      merged.mathPreviewMode = 'source';
    } else {
      merged.mathPreviewMode = DEFAULT_SETTINGS.mathPreviewMode;
    }

    // Preserve/default ignoreWarnings cleanly
    merged.ignoreWarnings =
      typeof parsed.ignoreWarnings === 'boolean' ? parsed.ignoreWarnings : DEFAULT_SETTINGS.ignoreWarnings;

    return merged;
  } catch {
    return { ...DEFAULT_SETTINGS, auroraColors: [...DEFAULT_SETTINGS.auroraColors] };
  }
}

export function saveSettings(settings: AppSettings): void {
  const file = getSettingsPath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(settings, null, 2), 'utf8');
}

export function listFileTree(dirPath: string, depth = 0): FileNode[] {
  if (depth > 4 || !fs.existsSync(dirPath)) return [];
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return [];
  }
  const nodes: FileNode[] = [];

  for (const entry of entries) {
    if (IGNORED_NAMES.has(entry.name)) continue;
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      nodes.push({
        name: entry.name,
        path: fullPath,
        isDirectory: true,
        children: listFileTree(fullPath, depth + 1),
      });
    } else {
      const ext = path.extname(entry.name).toLowerCase();
      if (IGNORED_EXTS.has(ext)) continue;
      nodes.push({
        name: entry.name,
        path: fullPath,
        isDirectory: false,
      });
    }
  }

  nodes.sort((a, b) => {
    if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
  return nodes;
}

export function pickMainTexFile(rootPath: string, files: FileNode[]): string {
  const texFiles: string[] = [];
  const walk = (list: FileNode[]) => {
    for (const item of list) {
      if (item.isDirectory && item.children) walk(item.children);
      else if (item.name.toLowerCase().endsWith('.tex')) texFiles.push(item.path);
    }
  };
  walk(files);

  const mainCandidate = texFiles.find((f) => path.basename(f).toLowerCase() === 'main.tex');
  if (mainCandidate) return mainCandidate;

  // Prefer a file containing \documentclass
  for (const f of texFiles) {
    try {
      const content = fs.readFileSync(f, 'utf8');
      if (/\\documentclass\b/.test(content)) return f;
    } catch {
      // ignore
    }
  }

  return texFiles[0] || path.join(rootPath, 'main.tex');
}

export function openWorkspaceAtPath(rootPath: string, preferredMainFile?: string): WorkspaceInfo | null {
  if (!rootPath) return null;
  const resolvedRoot = path.resolve(rootPath);
  try {
    if (!fs.existsSync(resolvedRoot) || !fs.statSync(resolvedRoot).isDirectory()) {
      return null;
    }
    const files = listFileTree(resolvedRoot);
    let mainFile = '';

    if (preferredMainFile && preferredMainFile.trim().length > 0) {
      const candidate = path.isAbsolute(preferredMainFile)
        ? path.resolve(preferredMainFile)
        : path.resolve(resolvedRoot, preferredMainFile);
      const rel = path.relative(resolvedRoot, candidate);
      const isInside = rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
      if (isInside && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        mainFile = candidate;
      }
    }

    if (!mainFile) {
      mainFile = pickMainTexFile(resolvedRoot, files);
    }

    return {
      rootPath: resolvedRoot,
      name: path.basename(resolvedRoot),
      mainFile,
      files,
    };
  } catch {
    return null;
  }
}

export function getDemoWorkspace(): WorkspaceInfo {
  const demoDir = path.join(app.getPath('userData'), 'demo-workspace');
  fs.mkdirSync(demoDir, { recursive: true });
  const mainFile = path.join(demoDir, 'main.tex');
  if (!fs.existsSync(mainFile)) {
    fs.writeFileSync(mainFile, TEMPLATES.academic.content, 'utf8');
  }
  const files = listFileTree(demoDir);
  return {
    rootPath: demoDir,
    name: 'PrismTeX Demo',
    mainFile,
    files,
  };
}

export async function openFolderDialog(): Promise<WorkspaceInfo | null> {
  const res = await dialog.showOpenDialog({
    title: '打开 LaTeX 项目文件夹',
    properties: ['openDirectory'],
  });
  if (res.canceled || res.filePaths.length === 0) return null;
  const rootPath = res.filePaths[0];
  const files = listFileTree(rootPath);
  const mainFile = pickMainTexFile(rootPath, files);
  return {
    rootPath,
    name: path.basename(rootPath),
    mainFile,
    files,
  };
}

export async function openFileDialog(): Promise<{ workspace: WorkspaceInfo; filePath: string } | null> {
  const res = await dialog.showOpenDialog({
    title: '打开 LaTeX 文件',
    properties: ['openFile'],
    filters: [
      { name: 'LaTeX Files', extensions: ['tex', 'ltx', 'bib', 'sty', 'cls'] },
      { name: 'All Files', extensions: ['*'] },
    ],
  });
  if (res.canceled || res.filePaths.length === 0) return null;
  const filePath = res.filePaths[0];
  const rootPath = path.dirname(filePath);
  const files = listFileTree(rootPath);
  return {
    workspace: {
      rootPath,
      name: path.basename(rootPath),
      mainFile: filePath.toLowerCase().endsWith('.tex') ? filePath : pickMainTexFile(rootPath, files),
      files,
    },
    filePath,
  };
}

export function applyTemplate(templateId: TemplateId, targetDir?: string): WorkspaceInfo {
  const tpl = TEMPLATES[templateId] ?? TEMPLATES.academic;
  const dir = targetDir || path.join(app.getPath('userData'), 'templates', templateId);
  fs.mkdirSync(dir, { recursive: true });
  const mainFile = path.join(dir, tpl.mainFile);
  fs.writeFileSync(mainFile, tpl.content, 'utf8');
  return {
    rootPath: dir,
    name: tpl.name,
    mainFile,
    files: listFileTree(dir),
  };
}

export async function exportPdfDialog(pdfPath: string, defaultName: string): Promise<string | null> {
  if (!pdfPath || !fs.existsSync(pdfPath)) return null;
  const res = await dialog.showSaveDialog({
    title: '导出 PDF 文件',
    defaultPath: defaultName.endsWith('.pdf') ? defaultName : `${defaultName}.pdf`,
    filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
  });
  if (res.canceled || !res.filePath) return null;
  fs.copyFileSync(pdfPath, res.filePath);
  return res.filePath;
}

export async function pickExecutableDialog(): Promise<string | null> {
  const res = await dialog.showOpenDialog({
    title: '选择 TeX 编译引擎可执行文件',
    properties: ['openFile'],
    filters: process.platform === 'win32' ? [{ name: 'Executable', extensions: ['exe', 'cmd', 'bat'] }] : undefined,
  });
  if (res.canceled || res.filePaths.length === 0) return null;
  return res.filePaths[0];
}
