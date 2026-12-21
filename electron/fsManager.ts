import { dialog, app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_SETTINGS, type AppSettings, type FileNode, type TemplateId, type WorkspaceInfo } from '../shared/types';
import { TEMPLATES } from './templates';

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
    if (!fs.existsSync(file)) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: AppSettings): void {
  const file = getSettingsPath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(settings, null, 2), 'utf8');
}

export function listFileTree(dirPath: string, depth = 0): FileNode[] {
  if (depth > 4 || !fs.existsSync(dirPath)) return [];
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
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

function pickMainTexFile(rootPath: string, files: FileNode[]): string {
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
