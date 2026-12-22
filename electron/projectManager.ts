import { app, dialog, shell } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  CreateTemplateProjectOptions,
  FileNode,
  OpenProjectResult,
  ProjectCompileStatus,
  ProjectPreviewData,
  ProjectRecord,
  ProjectRegistryState,
  ProjectSessionPatch,
  ProjectUpdatePatch,
  WorkspaceInfo,
} from '../shared/types';
import {
  applyTemplate,
  getDemoWorkspace,
  listFileTree,
  openWorkspaceAtPath,
  pickMainTexFile,
} from './fsManager';
import { TEMPLATES } from './templates';

interface StoredProjectEntry {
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
  isDemo?: boolean;
}

interface StoredRegistry {
  version: 1;
  lastProjectId: string | null;
  projects: StoredProjectEntry[];
}

const VALID_COMPILE_STATUSES = new Set<ProjectCompileStatus>([
  'uncompiled',
  'success',
  'warning',
  'error',
]);

const SUPPORT_EXTS = new Set(['.bib', '.cls', '.sty']);
const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.svg', '.pdf', '.eps', '.webp', '.gif']);
const MAX_PREVIEW_FILES = 12;

let projectDataDirOverride: string | null = null;

export function setProjectDataDir(dir: string): void {
  projectDataDirOverride = path.resolve(dir);
}

function getDataDir(): string {
  if (projectDataDirOverride) return projectDataDirOverride;
  if (process.env.PRISMTEX_TEST_DATA_DIR) {
    return path.resolve(process.env.PRISMTEX_TEST_DATA_DIR);
  }
  return app.getPath('userData');
}

function getRegistryPath(): string {
  return path.join(getDataDir(), 'projects.json');
}

function normalizePathKey(p: string): string {
  const resolved = path.resolve(p);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

export function computeProjectId(rootPath: string): string {
  return crypto.createHash('sha1').update(normalizePathKey(rootPath)).digest('hex').slice(0, 16);
}

function isExistingDir(dirPath: string): boolean {
  try {
    return Boolean(dirPath) && fs.existsSync(dirPath) && fs.statSync(dirPath).isDirectory();
  } catch {
    return false;
  }
}

function isExistingFile(filePath: string): boolean {
  try {
    return Boolean(filePath) && fs.existsSync(filePath) && fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function isPathInsideDir(rootPath: string, targetPath: string): boolean {
  const resolvedRoot = path.resolve(rootPath);
  const resolvedTarget = path.resolve(targetPath);
  const rel = path.relative(resolvedRoot, resolvedTarget);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function normalizeTags(tags: unknown): string[] {
  if (!Array.isArray(tags)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of tags) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

function sanitizeFolderName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[.\-\s]+|[.\-\s]+$/g, '');
  return cleaned.slice(0, 64) || 'project';
}

function loadRegistry(): StoredRegistry {
  const filePath = getRegistryPath();
  try {
    if (!fs.existsSync(filePath)) {
      return { version: 1, lastProjectId: null, projects: [] };
    }
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (!raw || typeof raw !== 'object') {
      return { version: 1, lastProjectId: null, projects: [] };
    }
    const projectsRaw = Array.isArray((raw as { projects?: unknown }).projects)
      ? (raw as { projects: unknown[] }).projects
      : [];
    const seenIds = new Set<string>();
    const projects: StoredProjectEntry[] = [];
    for (const item of projectsRaw) {
      if (!item || typeof item !== 'object') continue;
      const r = item as Record<string, unknown>;
      if (typeof r.rootPath !== 'string' || !r.rootPath.trim()) continue;
      const rootPath = path.resolve(r.rootPath);
      const id = computeProjectId(rootPath);
      if (seenIds.has(id)) continue;
      seenIds.add(id);

      const now = Date.now();
      const status: ProjectCompileStatus =
        typeof r.lastCompileStatus === 'string' && VALID_COMPILE_STATUSES.has(r.lastCompileStatus as ProjectCompileStatus)
          ? (r.lastCompileStatus as ProjectCompileStatus)
          : 'uncompiled';

      const mainFile =
        typeof r.mainFile === 'string' && r.mainFile.trim()
          ? path.resolve(r.mainFile)
          : path.join(rootPath, 'main.tex');
      const lastActiveFile =
        typeof r.lastActiveFile === 'string' && r.lastActiveFile.trim()
          ? path.resolve(r.lastActiveFile)
          : mainFile;
      const openTabs = Array.isArray(r.openTabs)
        ? r.openTabs.filter((t): t is string => typeof t === 'string' && t.trim().length > 0).map((t) => path.resolve(t))
        : [];

      projects.push({
        id,
        name: typeof r.name === 'string' && r.name.trim() ? r.name.trim() : path.basename(rootPath),
        rootPath,
        mainFile,
        lastActiveFile,
        openTabs,
        tags: normalizeTags(r.tags),
        pinned: Boolean(r.pinned),
        notes: typeof r.notes === 'string' ? r.notes : '',
        createdAt: typeof r.createdAt === 'number' && Number.isFinite(r.createdAt) ? r.createdAt : now,
        lastOpenedAt: typeof r.lastOpenedAt === 'number' && Number.isFinite(r.lastOpenedAt) ? r.lastOpenedAt : now,
        lastCompiledAt:
          typeof r.lastCompiledAt === 'number' && Number.isFinite(r.lastCompiledAt) ? r.lastCompiledAt : null,
        lastCompileStatus: status,
        ...(r.isDemo ? { isDemo: true } : {}),
      });
    }

    const lastProjectIdRaw = (raw as { lastProjectId?: unknown }).lastProjectId;
    const lastProjectId =
      typeof lastProjectIdRaw === 'string' && projects.some((p) => p.id === lastProjectIdRaw)
        ? lastProjectIdRaw
        : null;

    return { version: 1, lastProjectId, projects };
  } catch {
    return { version: 1, lastProjectId: null, projects: [] };
  }
}

function saveRegistry(registry: StoredRegistry): void {
  const filePath = getRegistryPath();
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const payload = JSON.stringify(registry, null, 2);
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmpPath, payload, 'utf8');
    fs.renameSync(tmpPath, filePath);
  } catch {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup error
    }
    fs.writeFileSync(filePath, payload, 'utf8');
  }
}

function collectFiles(nodes: FileNode[], out: string[] = []): string[] {
  for (const node of nodes) {
    if (node.isDirectory) {
      if (node.children) collectFiles(node.children, out);
    } else {
      out.push(node.path);
    }
  }
  return out;
}

function filePreviewRank(filePath: string, mainFileKey: string): number {
  if (mainFileKey && normalizePathKey(filePath) === mainFileKey) return 0;
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.tex' || ext === '.ltx') return 1;
  if (SUPPORT_EXTS.has(ext)) return 2;
  if (IMAGE_EXTS.has(ext)) return 3;
  return 4;
}

function inspectProjectFiles(
  rootPath: string,
  mainFile?: string
): { exists: boolean; texFileCount: number; totalFileCount: number; previewFiles: string[] } {
  if (!isExistingDir(rootPath)) {
    return { exists: false, texFileCount: 0, totalFileCount: 0, previewFiles: [] };
  }
  try {
    const tree = listFileTree(rootPath);
    const allFiles = collectFiles(tree);
    const texFileCount = allFiles.filter((f) => path.extname(f).toLowerCase() === '.tex').length;
    const mainFileKey = mainFile ? normalizePathKey(mainFile) : '';

    const previewFiles = [...allFiles]
      .sort((a, b) => {
        const ra = filePreviewRank(a, mainFileKey);
        const rb = filePreviewRank(b, mainFileKey);
        if (ra !== rb) return ra - rb;
        return path.relative(rootPath, a).localeCompare(path.relative(rootPath, b));
      })
      .slice(0, MAX_PREVIEW_FILES);

    return {
      exists: true,
      texFileCount,
      totalFileCount: allFiles.length,
      previewFiles,
    };
  } catch {
    return { exists: true, texFileCount: 0, totalFileCount: 0, previewFiles: [] };
  }
}

function hydrateProject(entry: StoredProjectEntry): ProjectRecord {
  const stats = inspectProjectFiles(entry.rootPath, entry.mainFile);
  return {
    ...entry,
    openTabs: [...entry.openTabs],
    tags: [...entry.tags],
    exists: stats.exists,
    texFileCount: stats.texFileCount,
    totalFileCount: stats.totalFileCount,
    previewFiles: stats.previewFiles,
  };
}

function sortProjects(projects: ProjectRecord[]): ProjectRecord[] {
  return [...projects].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    if (b.lastOpenedAt !== a.lastOpenedAt) return b.lastOpenedAt - a.lastOpenedAt;
    return a.name.localeCompare(b.name);
  });
}

function buildRegistryState(registry: StoredRegistry): ProjectRegistryState {
  const projects = sortProjects(registry.projects.map(hydrateProject));
  const lastProjectId =
    registry.lastProjectId && projects.some((p) => p.id === registry.lastProjectId)
      ? registry.lastProjectId
      : null;
  return { projects, lastProjectId };
}

function dedupePaths(paths: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of paths) {
    if (!p) continue;
    const resolved = path.resolve(p);
    const key = normalizePathKey(resolved);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(resolved);
  }
  return out;
}

function resolveSession(
  entry: StoredProjectEntry,
  workspace: WorkspaceInfo,
  preferredFile?: string
): { activeFile: string; openTabs: string[] } {
  const validTabs = dedupePaths(entry.openTabs).filter(
    (tab) => isPathInsideDir(workspace.rootPath, tab) && isExistingFile(tab)
  );

  let activeFile = '';
  if (preferredFile && preferredFile.trim().length > 0) {
    const candidate = path.isAbsolute(preferredFile)
      ? path.resolve(preferredFile)
      : path.resolve(workspace.rootPath, preferredFile);
    if (isPathInsideDir(workspace.rootPath, candidate) && isExistingFile(candidate)) {
      activeFile = candidate;
    }
  }

  if (
    !activeFile &&
    entry.lastActiveFile &&
    isPathInsideDir(workspace.rootPath, entry.lastActiveFile) &&
    isExistingFile(entry.lastActiveFile)
  ) {
    activeFile = path.resolve(entry.lastActiveFile);
  }

  if (!activeFile) {
    if (isExistingFile(workspace.mainFile)) {
      activeFile = workspace.mainFile;
    } else if (validTabs.length > 0) {
      activeFile = validTabs[0];
    } else {
      activeFile = workspace.mainFile;
    }
  }

  const openTabs = [...validTabs];
  if (activeFile && !openTabs.some((t) => normalizePathKey(t) === normalizePathKey(activeFile))) {
    if (isExistingFile(activeFile) || openTabs.length === 0) {
      openTabs.push(activeFile);
    }
  }
  if (openTabs.length === 0 && workspace.mainFile) {
    openTabs.push(workspace.mainFile);
  }

  return { activeFile, openTabs };
}

function upsertWorkspaceInRegistry(
  registry: StoredRegistry,
  rootPath: string,
  options?: {
    mainFile?: string;
    name?: string;
    preferProvidedName?: boolean;
    defaultTags?: string[];
    isDemo?: boolean;
    setAsLast?: boolean;
  }
): { entry: StoredProjectEntry; workspace: WorkspaceInfo | null } {
  const resolvedRoot = path.resolve(rootPath);
  const id = computeProjectId(resolvedRoot);
  const workspace = openWorkspaceAtPath(resolvedRoot, options?.mainFile);
  const now = Date.now();
  const existing = registry.projects.find((p) => p.id === id);

  const resolvedMainFile =
    workspace?.mainFile ||
    (options?.mainFile
      ? path.isAbsolute(options.mainFile)
        ? path.resolve(options.mainFile)
        : path.resolve(resolvedRoot, options.mainFile)
      : existing?.mainFile || path.join(resolvedRoot, 'main.tex'));

  let entry: StoredProjectEntry;
  if (existing) {
    existing.rootPath = resolvedRoot;
    existing.mainFile = resolvedMainFile;
    existing.lastOpenedAt = now;
    if (options?.preferProvidedName && options.name?.trim()) {
      existing.name = options.name.trim();
    }
    if (options?.defaultTags && options.defaultTags.length > 0) {
      existing.tags = normalizeTags([...existing.tags, ...options.defaultTags]);
    }
    if (options?.isDemo !== undefined) {
      existing.isDemo = options.isDemo;
    }
    if (!existing.lastActiveFile) {
      existing.lastActiveFile = resolvedMainFile;
    }
    if (existing.openTabs.length === 0) {
      existing.openTabs = [resolvedMainFile];
    }
    entry = existing;
  } else {
    entry = {
      id,
      name: options?.name?.trim() || workspace?.name || path.basename(resolvedRoot),
      rootPath: resolvedRoot,
      mainFile: resolvedMainFile,
      lastActiveFile: resolvedMainFile,
      openTabs: [resolvedMainFile],
      tags: normalizeTags(options?.defaultTags ?? []),
      pinned: false,
      notes: '',
      createdAt: now,
      lastOpenedAt: now,
      lastCompiledAt: null,
      lastCompileStatus: 'uncompiled',
      ...(options?.isDemo ? { isDemo: true } : {}),
    };
    registry.projects.push(entry);
  }

  if (options?.setAsLast !== false) {
    registry.lastProjectId = entry.id;
  }

  return { entry, workspace };
}

export function listProjects(): ProjectRegistryState {
  return buildRegistryState(loadRegistry());
}

export function getInitialWorkspace(): OpenProjectResult {
  const registry = loadRegistry();
  let fallbackUsed = false;
  let fallbackNotice: string | undefined;

  if (registry.lastProjectId) {
    const lastEntry = registry.projects.find((p) => p.id === registry.lastProjectId);
    if (lastEntry) {
      const workspace = openWorkspaceAtPath(lastEntry.rootPath, lastEntry.mainFile);
      if (workspace) {
        const session = resolveSession(lastEntry, workspace);
        lastEntry.mainFile = workspace.mainFile;
        lastEntry.lastActiveFile = session.activeFile;
        lastEntry.openTabs = session.openTabs;
        lastEntry.lastOpenedAt = Date.now();
        saveRegistry(registry);
        return {
          workspace,
          project: hydrateProject(lastEntry),
          activeFile: session.activeFile,
          openTabs: session.openTabs,
          fallbackUsed: false,
        };
      }
      fallbackUsed = true;
      fallbackNotice = `上次打开的项目「${lastEntry.name}」文件夹不存在或已移动，已自动切换至备用工作区。`;
    }
  }

  const recentCandidates = [...registry.projects].sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
  for (const candidate of recentCandidates) {
    const workspace = openWorkspaceAtPath(candidate.rootPath, candidate.mainFile);
    if (workspace) {
      const session = resolveSession(candidate, workspace);
      candidate.mainFile = workspace.mainFile;
      candidate.lastActiveFile = session.activeFile;
      candidate.openTabs = session.openTabs;
      candidate.lastOpenedAt = Date.now();
      registry.lastProjectId = candidate.id;
      saveRegistry(registry);
      return {
        workspace,
        project: hydrateProject(candidate),
        activeFile: session.activeFile,
        openTabs: session.openTabs,
        ...(fallbackUsed ? { fallbackUsed: true, fallbackNotice } : {}),
      };
    }
  }

  const demoWorkspace = getDemoWorkspace();
  const { entry } = upsertWorkspaceInRegistry(registry, demoWorkspace.rootPath, {
    mainFile: demoWorkspace.mainFile,
    name: demoWorkspace.name,
    defaultTags: ['示例'],
    isDemo: true,
    setAsLast: true,
  });
  const session = resolveSession(entry, demoWorkspace);
  entry.mainFile = demoWorkspace.mainFile;
  entry.lastActiveFile = session.activeFile;
  entry.openTabs = session.openTabs;
  saveRegistry(registry);

  return {
    workspace: demoWorkspace,
    project: hydrateProject(entry),
    activeFile: session.activeFile,
    openTabs: session.openTabs,
    ...(fallbackUsed ? { fallbackUsed: true, fallbackNotice } : {}),
  };
}

export function openProjectById(projectId: string, preferredFile?: string): OpenProjectResult | null {
  const registry = loadRegistry();
  const entry = registry.projects.find((p) => p.id === projectId);
  if (!entry) return null;

  const workspace = openWorkspaceAtPath(entry.rootPath, entry.mainFile);
  if (!workspace) return null;

  const session = resolveSession(entry, workspace, preferredFile);
  entry.mainFile = workspace.mainFile;
  entry.lastActiveFile = session.activeFile;
  entry.openTabs = session.openTabs;
  entry.lastOpenedAt = Date.now();
  registry.lastProjectId = entry.id;
  saveRegistry(registry);

  return {
    workspace,
    project: hydrateProject(entry),
    activeFile: session.activeFile,
    openTabs: session.openTabs,
  };
}

export async function importProjectFolder(): Promise<{
  project: ProjectRecord;
  workspace: WorkspaceInfo;
} | null> {
  const res = await dialog.showOpenDialog({
    title: '导入 LaTeX 项目文件夹',
    properties: ['openDirectory'],
  });
  if (res.canceled || res.filePaths.length === 0) return null;

  const rootPath = path.resolve(res.filePaths[0]);
  const registry = loadRegistry();
  const { entry, workspace } = upsertWorkspaceInRegistry(registry, rootPath, {
    preferProvidedName: false,
    setAsLast: true,
  });
  if (!workspace) return null;

  saveRegistry(registry);
  return {
    project: hydrateProject(entry),
    workspace,
  };
}

function isDirNonEmpty(dirPath: string): boolean {
  try {
    return fs.existsSync(dirPath) && fs.readdirSync(dirPath).length > 0;
  } catch {
    return false;
  }
}

export async function createTemplateProject(
  opts: CreateTemplateProjectOptions
): Promise<OpenProjectResult | null> {
  const tpl = TEMPLATES[opts.templateId] ?? TEMPLATES.academic;
  const shortTs = Date.now().toString(36).slice(-5);
  const customName = opts.name?.trim() || '';
  const slug = sanitizeFolderName(customName || opts.templateId);

  let targetDir: string;
  if (opts.chooseDirectory) {
    const res = await dialog.showOpenDialog({
      title: '选择新项目保存位置',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const baseDir = path.resolve(res.filePaths[0]);
    const folderName = customName ? slug : `${opts.templateId}-${shortTs}`;
    const candidate = path.join(baseDir, folderName);
    targetDir = isDirNonEmpty(candidate) ? path.join(baseDir, `${folderName}-${shortTs}`) : candidate;
  } else if (opts.targetDir && opts.targetDir.trim().length > 0) {
    const baseDir = path.resolve(opts.targetDir);
    if (customName) {
      const candidate = path.join(baseDir, slug);
      targetDir = isDirNonEmpty(candidate) ? path.join(baseDir, `${slug}-${shortTs}`) : candidate;
    } else {
      targetDir = baseDir;
    }
  } else {
    targetDir = path.join(getDataDir(), 'projects', `${slug}-${shortTs}`);
  }

  const workspace = applyTemplate(opts.templateId, targetDir);
  const registry = loadRegistry();
  const { entry } = upsertWorkspaceInRegistry(registry, workspace.rootPath, {
    mainFile: workspace.mainFile,
    name: customName || tpl.name,
    preferProvidedName: Boolean(customName),
    defaultTags: ['模板'],
    setAsLast: true,
  });
  entry.mainFile = workspace.mainFile;
  entry.lastActiveFile = workspace.mainFile;
  entry.openTabs = [workspace.mainFile];
  saveRegistry(registry);

  return {
    workspace,
    project: hydrateProject(entry),
    activeFile: workspace.mainFile,
    openTabs: [workspace.mainFile],
  };
}

export function registerWorkspace(
  rootPath: string,
  mainFile?: string,
  name?: string
): ProjectRecord {
  const registry = loadRegistry();
  const { entry } = upsertWorkspaceInRegistry(registry, rootPath, {
    mainFile,
    name,
    preferProvidedName: Boolean(name?.trim()),
    setAsLast: true,
  });
  saveRegistry(registry);
  return hydrateProject(entry);
}

export function updateProjectMeta(
  projectId: string,
  patch: ProjectUpdatePatch
): ProjectRecord | null {
  const registry = loadRegistry();
  const entry = registry.projects.find((p) => p.id === projectId);
  if (!entry) return null;

  if (typeof patch.name === 'string' && patch.name.trim().length > 0) {
    entry.name = patch.name.trim();
  }
  if (patch.tags !== undefined) {
    entry.tags = normalizeTags(patch.tags);
  }
  if (typeof patch.pinned === 'boolean') {
    entry.pinned = patch.pinned;
  }
  if (typeof patch.notes === 'string') {
    entry.notes = patch.notes;
  }
  if (typeof patch.mainFile === 'string' && patch.mainFile.trim().length > 0) {
    const candidate = path.isAbsolute(patch.mainFile)
      ? path.resolve(patch.mainFile)
      : path.resolve(entry.rootPath, patch.mainFile);
    if (isPathInsideDir(entry.rootPath, candidate)) {
      if (!isExistingDir(entry.rootPath) || isExistingFile(candidate)) {
        entry.mainFile = candidate;
      }
    }
  }

  saveRegistry(registry);
  return hydrateProject(entry);
}

export function saveProjectSession(projectId: string, session: ProjectSessionPatch): void {
  const registry = loadRegistry();
  const entry = registry.projects.find((p) => p.id === projectId);
  if (!entry) return;

  let changed = false;

  if (typeof session.mainFile === 'string' && session.mainFile.trim().length > 0) {
    const resolved = path.resolve(session.mainFile);
    if (normalizePathKey(resolved) !== normalizePathKey(entry.mainFile)) {
      entry.mainFile = resolved;
      changed = true;
    }
  }
  if (typeof session.lastActiveFile === 'string' && session.lastActiveFile.trim().length > 0) {
    const resolved = path.resolve(session.lastActiveFile);
    if (normalizePathKey(resolved) !== normalizePathKey(entry.lastActiveFile)) {
      entry.lastActiveFile = resolved;
      changed = true;
    }
  }
  if (Array.isArray(session.openTabs)) {
    const normalizedTabs = dedupePaths(session.openTabs);
    const prevKey = entry.openTabs.map(normalizePathKey).join('|');
    const nextKey = normalizedTabs.map(normalizePathKey).join('|');
    if (prevKey !== nextKey) {
      entry.openTabs = normalizedTabs;
      changed = true;
    }
  }

  if (changed) {
    saveRegistry(registry);
  }
}

export function recordProjectCompile(projectId: string, status: ProjectCompileStatus): void {
  const registry = loadRegistry();
  const entry = registry.projects.find((p) => p.id === projectId);
  if (!entry) return;

  entry.lastCompileStatus = VALID_COMPILE_STATUSES.has(status) ? status : 'uncompiled';
  entry.lastCompiledAt = Date.now();
  saveRegistry(registry);
}

export function removeProject(projectId: string): ProjectRegistryState {
  // CRITICAL: Only remove metadata entry from projects.json. NEVER delete user files on disk!
  const registry = loadRegistry();
  const nextProjects = registry.projects.filter((p) => p.id !== projectId);
  registry.projects = nextProjects;

  if (registry.lastProjectId === projectId) {
    const sorted = [...nextProjects].sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
    const existingNext = sorted.find((p) => isExistingDir(p.rootPath));
    registry.lastProjectId = existingNext?.id ?? sorted[0]?.id ?? null;
  }

  saveRegistry(registry);
  return buildRegistryState(registry);
}

export async function relocateProject(projectId: string): Promise<ProjectRecord | null> {
  const registry = loadRegistry();
  const entry = registry.projects.find((p) => p.id === projectId);
  if (!entry) return null;

  const res = await dialog.showOpenDialog({
    title: `重新定位项目「${entry.name}」文件夹`,
    properties: ['openDirectory'],
  });
  if (res.canceled || res.filePaths.length === 0) return null;

  const newRoot = path.resolve(res.filePaths[0]);
  const preferredMain = path.join(newRoot, path.basename(entry.mainFile || 'main.tex'));
  const files = listFileTree(newRoot);
  const workspace = openWorkspaceAtPath(newRoot, preferredMain);
  const resolvedMainFile = workspace?.mainFile || pickMainTexFile(newRoot, files);
  const newId = computeProjectId(newRoot);
  const existingTarget = registry.projects.find((p) => p.id === newId && p.id !== entry.id);

  let surviving: StoredProjectEntry;
  if (existingTarget) {
    existingTarget.name = entry.name;
    existingTarget.rootPath = newRoot;
    existingTarget.mainFile = resolvedMainFile;
    existingTarget.lastActiveFile = resolvedMainFile;
    existingTarget.openTabs = [resolvedMainFile];
    existingTarget.tags = normalizeTags([...entry.tags, ...existingTarget.tags]);
    existingTarget.pinned = entry.pinned || existingTarget.pinned;
    existingTarget.notes = entry.notes || existingTarget.notes;
    existingTarget.createdAt = Math.min(entry.createdAt, existingTarget.createdAt);
    existingTarget.lastOpenedAt = Math.max(entry.lastOpenedAt, existingTarget.lastOpenedAt);
    registry.projects = registry.projects.filter((p) => p.id !== entry.id);
    surviving = existingTarget;
  } else {
    entry.id = newId;
    entry.rootPath = newRoot;
    entry.mainFile = resolvedMainFile;
    entry.lastActiveFile = resolvedMainFile;
    entry.openTabs = [resolvedMainFile];
    surviving = entry;
  }

  if (registry.lastProjectId === projectId) {
    registry.lastProjectId = surviving.id;
  }

  saveRegistry(registry);
  return hydrateProject(surviving);
}

export async function revealProjectInExplorer(projectId: string): Promise<boolean> {
  const registry = loadRegistry();
  const entry = registry.projects.find((p) => p.id === projectId);
  if (!entry) return false;

  if (entry.mainFile && isExistingFile(entry.mainFile)) {
    shell.showItemInFolder(entry.mainFile);
    return true;
  }
  if (isExistingDir(entry.rootPath)) {
    const err = await shell.openPath(entry.rootPath);
    return err === '';
  }
  return false;
}

const MAX_PREVIEW_TEX_FILES = 24;
const MAX_PREVIEW_SOURCE_CHARS = 28_000;
const MAX_PREVIEW_PDF_BYTES = 20 * 1024 * 1024;

function getBuildCacheDir(projectRoot: string): string {
  // Matches electron/compiler.ts getBuildDirForProject exactly (12-char sha1 of lowercased resolved path)
  const hash = crypto
    .createHash('sha1')
    .update(path.resolve(projectRoot).toLowerCase())
    .digest('hex')
    .slice(0, 12);
  return path.join(os.tmpdir(), 'prismtex-builds', hash);
}

function tryReadPdfFile(pdfPath: string): Uint8Array | null {
  try {
    if (!fs.existsSync(pdfPath)) return null;
    const stat = fs.statSync(pdfPath);
    if (!stat.isFile() || stat.size <= 0 || stat.size > MAX_PREVIEW_PDF_BYTES) return null;
    return new Uint8Array(fs.readFileSync(pdfPath));
  } catch {
    return null;
  }
}

export function getProjectPreview(
  projectId: string,
  preferredFile?: string
): ProjectPreviewData | null {
  const registry = loadRegistry();
  const entry = registry.projects.find((p) => p.id === projectId);
  if (!entry) return null;

  if (!isExistingDir(entry.rootPath)) {
    const fallbackFile = entry.mainFile || path.join(entry.rootPath, 'main.tex');
    return {
      projectId,
      filePath: fallbackFile,
      fileName: path.basename(fallbackFile),
      texSource: '',
      pdfData: null,
      pdfSource: null,
      texFiles: [],
      exists: false,
    };
  }

  let texFiles: string[] = [];
  try {
    const allFiles = collectFiles(listFileTree(entry.rootPath));
    const mainKey = entry.mainFile ? normalizePathKey(entry.mainFile) : '';
    texFiles = allFiles
      .filter((f) => path.extname(f).toLowerCase() === '.tex')
      .sort((a, b) => {
        const aMain = mainKey && normalizePathKey(a) === mainKey ? 0 : 1;
        const bMain = mainKey && normalizePathKey(b) === mainKey ? 0 : 1;
        if (aMain !== bMain) return aMain - bMain;
        return path.relative(entry.rootPath, a).localeCompare(path.relative(entry.rootPath, b));
      })
      .slice(0, MAX_PREVIEW_TEX_FILES);
  } catch {
    texFiles = [];
  }

  let targetFile = '';
  if (preferredFile && preferredFile.trim().length > 0) {
    const candidate = path.isAbsolute(preferredFile)
      ? path.resolve(preferredFile)
      : path.resolve(entry.rootPath, preferredFile);
    if (isPathInsideDir(entry.rootPath, candidate) && isExistingFile(candidate)) {
      targetFile = candidate;
    }
  }
  if (
    !targetFile &&
    entry.mainFile &&
    isPathInsideDir(entry.rootPath, entry.mainFile) &&
    isExistingFile(entry.mainFile)
  ) {
    targetFile = path.resolve(entry.mainFile);
  }
  if (!targetFile && texFiles.length > 0) {
    targetFile = texFiles[0];
  }
  if (!targetFile) {
    targetFile = entry.mainFile || path.join(entry.rootPath, 'main.tex');
  }

  let texSource = '';
  try {
    if (isExistingFile(targetFile)) {
      const raw = fs.readFileSync(targetFile, 'utf8');
      texSource = raw.length > MAX_PREVIEW_SOURCE_CHARS ? raw.slice(0, MAX_PREVIEW_SOURCE_CHARS) : raw;
    }
  } catch {
    texSource = '';
  }

  const stems: string[] = [];
  const addStem = (filePath: string) => {
    if (!filePath) return;
    const stem = path.parse(filePath).name;
    if (stem && !stems.includes(stem)) stems.push(stem);
  };
  addStem(targetFile);
  addStem(entry.mainFile);

  let pdfData: Uint8Array | null = null;
  let pdfSource: 'build-cache' | 'project-pdf' | null = null;

  const buildDir = getBuildCacheDir(entry.rootPath);
  for (const stem of stems) {
    const data = tryReadPdfFile(path.join(buildDir, `${stem}.pdf`));
    if (data) {
      pdfData = data;
      pdfSource = 'build-cache';
      break;
    }
  }

  if (!pdfData) {
    for (const stem of stems) {
      const data = tryReadPdfFile(path.join(entry.rootPath, `${stem}.pdf`));
      if (data) {
        pdfData = data;
        pdfSource = 'project-pdf';
        break;
      }
    }
  }

  return {
    projectId,
    filePath: targetFile,
    fileName: path.basename(targetFile),
    texSource,
    pdfData,
    pdfSource,
    texFiles,
    exists: true,
  };
}
