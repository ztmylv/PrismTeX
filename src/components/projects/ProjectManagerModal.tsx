import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowDownWideNarrow,
  ArrowUpRight,
  BookOpen,
  Calendar,
  ChevronDown,
  FileCode2,
  Folder,
  FolderPlus,
  LayoutGrid,
  Pin,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import type {
  AppTheme,
  CreateTemplateProjectOptions,
  ProjectCompileStatus,
  ProjectPreviewData,
  ProjectRecord,
  ProjectUpdatePatch,
  TemplateId,
} from '../../../shared/types';
import { GlassArchiveWebGL } from './GlassArchiveWebGL';
import { GlassFolderCarousel } from './GlassFolderCarousel';
import { GlassDossierDeck } from './GlassDossierDeck';

export interface ProjectManagerModalProps {
  open: boolean;
  theme: AppTheme;
  projects: ProjectRecord[];
  currentProjectId: string | null;
  onClose: () => void;
  onOpenProject: (projectId: string, preferredFile?: string) => Promise<void> | void;
  onImportFolder: () => Promise<ProjectRecord | null>;
  onCreateTemplate: (opts: CreateTemplateProjectOptions) => Promise<void>;
  onUpdateMeta: (projectId: string, patch: ProjectUpdatePatch) => Promise<void>;
  onRemoveProject: (projectId: string) => Promise<void>;
  onRelocateProject: (projectId: string) => Promise<void>;
  onRevealInExplorer: (projectId: string) => Promise<void>;
}

type SortKey = 'recent' | 'name' | 'files';
type ViewMode = 'carousel' | 'grid';

const SORT_LABELS: Record<SortKey, string> = {
  recent: '最近打开',
  name: '名称',
  files: '文件数',
};

const TEMPLATES: Array<{
  id: TemplateId;
  title: string;
  subtitle: string;
  badge: string;
  defaultName: string;
}> = [
  {
    id: 'academic',
    title: '学术论文',
    subtitle: 'IEEE / 标准双栏结构、摘要、图表与参考文献骨架',
    badge: 'Academic',
    defaultName: '学术论文草稿',
  },
  {
    id: 'math-notes',
    title: '数学物理笔记',
    subtitle: '定理环境、amsmath 公式排版与清透讲义风格',
    badge: 'Math',
    defaultName: '数学物理笔记',
  },
  {
    id: 'chinese-xelatex',
    title: '中文排版',
    subtitle: 'ctexart + XeLaTeX / Tectonic 中文字体开箱即用',
    badge: 'CJK',
    defaultName: '中文文档',
  },
];

const GRID_STATUS_META: Record<ProjectCompileStatus, { label: string; dotCls: string }> = {
  success: { label: '编译通过', dotCls: 'bg-[#68e78e]' },
  warning: { label: '存在警告', dotCls: 'bg-amber-400' },
  error: { label: '编译失败', dotCls: 'bg-rose-400' },
  uncompiled: { label: '未编译', dotCls: 'bg-slate-400' },
};

function formatRelativeTime(ts: number): string {
  if (!ts || Number.isNaN(ts)) return '未知时间';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return '刚刚';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小时前`;
  if (diffSec < 86400 * 30) return `${Math.floor(diffSec / 86400)} 天前`;
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function formatDateTime(ts: number | null): string {
  if (ts === null || Number.isNaN(ts)) return '—';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '—';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(
    2,
    '0'
  )}`;
}

function formatTodayLabel(): string {
  const now = new Date();
  return `${String(now.getMonth() + 1).padStart(2, '0')}月${String(now.getDate()).padStart(
    2,
    '0'
  )}日`;
}

function baseName(filePath: string): string {
  const parts = filePath.split(/[\\/]/);
  return parts[parts.length - 1] || filePath;
}

export function ProjectManagerModal({
  open,
  theme,
  projects,
  currentProjectId,
  onClose,
  onOpenProject,
  onImportFolder,
  onCreateTemplate,
  onUpdateMeta,
  onRemoveProject,
  onRelocateProject,
  onRevealInExplorer,
}: ProjectManagerModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [sortBy, setSortBy] = useState<SortKey>('recent');
  const [viewMode, setViewMode] = useState<ViewMode>('carousel');

  // Single unified preview state keyed by project.id (eliminates fixed-slot & dual-candidate bugs!)
  const [previewId, setPreviewId] = useState<string | null>(currentProjectId);
  const [expandedProjectId, setExpandedProjectId] = useState<string | null>(null);
  const [lockedDossierId, setLockedDossierId] = useState<string | null>(null);
  const [previewScreenOffset, setPreviewScreenOffset] = useState(0);

  const [activePreview, setActivePreview] = useState<ProjectPreviewData | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewViewMode, setPreviewViewMode] = useState<'pdf' | 'latex'>('latex');

  const [tagsOpen, setTagsOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState<TemplateId>('academic');
  const [newProjectName, setNewProjectName] = useState('学术论文草稿');
  const [chooseDirectory, setChooseDirectory] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [deckEditing, setDeckEditing] = useState(false);

  const tagsDropdownRef = useRef<HTMLDivElement | null>(null);
  const sortDropdownRef = useRef<HTMLDivElement | null>(null);
  const previewCacheRef = useRef<Map<string, ProjectPreviewData>>(new Map());
  const previewReqIdRef = useRef(0);
  const todayLabel = useMemo(() => formatTodayLabel(), []);

  const tagStats = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of projects) {
      for (const t of p.tags) {
        map.set(t, (map.get(t) ?? 0) + 1);
      }
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [projects]);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = projects.filter((p) => {
      if (pinnedOnly && !p.pinned) return false;
      if (selectedTags.length > 0 && !selectedTags.every((t) => p.tags.includes(t))) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.rootPath.toLowerCase().includes(q) ||
        p.notes.toLowerCase().includes(q) ||
        p.tags.some((t) => t.toLowerCase().includes(q))
      );
    });

    list.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (sortBy === 'name') return a.name.localeCompare(b.name, 'zh-CN');
      if (sortBy === 'files')
        return b.texFileCount - a.texFileCount || b.totalFileCount - a.totalFileCount;
      return b.lastOpenedAt - a.lastOpenedAt;
    });

    return list;
  }, [projects, pinnedOnly, selectedTags, searchQuery, sortBy]);

  // Re-resolve previewId cleanly on open, sort, filter, or delete
  useEffect(() => {
    if (!open) return;
    setPreviewId((prev) => {
      if (prev && filteredProjects.some((p) => p.id === prev)) return prev;
      if (currentProjectId && filteredProjects.some((p) => p.id === currentProjectId)) {
        return currentProjectId;
      }
      return filteredProjects[0]?.id ?? null;
    });
  }, [open, filteredProjects, currentProjectId]);

  // Initialize previewId to currentProjectId when opening modal
  useEffect(() => {
    if (open && currentProjectId && filteredProjects.some((p) => p.id === currentProjectId)) {
      setPreviewId(currentProjectId);
    }
  }, [open]);

  // Freeze dossier displayed project while editing so pointer sweeps never wipe unsaved drafts
  const handleDeckEditingChange = useCallback(
    (editing: boolean) => {
      setDeckEditing(editing);
      if (editing) {
        setLockedDossierId((prev) => prev ?? previewId);
      } else {
        setLockedDossierId(null);
      }
    },
    [previewId]
  );

  // Clear preview cache & invalidate in-flight preview requests when modal closes
  useEffect(() => {
    if (!open) {
      previewReqIdRef.current++;
      setExpandedProjectId(null);
      setActivePreview(null);
      setPreviewLoading(false);
      setLockedDossierId(null);
      previewCacheRef.current.clear();
    }
  }, [open]);

  // Race-safe preview fetcher (monotonic request token invalidates stale responses)
  const loadPreviewForProject = useCallback(async (projectId: string, preferredFile?: string) => {
    const cacheKey = `${projectId}::${preferredFile ?? ''}`;
    const cached = previewCacheRef.current.get(cacheKey);
    if (cached) {
      setActivePreview(cached);
      setPreviewViewMode(cached.pdfData ? 'pdf' : 'latex');
      setPreviewLoading(false);
      return;
    }

    const reqId = ++previewReqIdRef.current;
    setPreviewLoading(true);
    try {
      const data = await window.prismtex?.projects.getPreview(projectId, preferredFile);
      if (reqId !== previewReqIdRef.current) return;
      if (data) {
        previewCacheRef.current.set(cacheKey, data);
        setActivePreview(data);
        setPreviewViewMode(data.pdfData ? 'pdf' : 'latex');
      } else {
        setActivePreview(null);
      }
    } catch {
      if (reqId === previewReqIdRef.current) {
        setActivePreview(null);
      }
    } finally {
      if (reqId === previewReqIdRef.current) {
        setPreviewLoading(false);
      }
    }
  }, []);

  const handleExpandProject = useCallback(
    (projectId: string | null) => {
      if (!projectId) {
        previewReqIdRef.current++;
        setExpandedProjectId(null);
        setActivePreview(null);
        setPreviewLoading(false);
        return;
      }
      setPreviewId(projectId);
      setExpandedProjectId(projectId);
      void loadPreviewForProject(projectId);
    },
    [loadPreviewForProject]
  );

  const handleSelectPreviewFile = useCallback(
    (filePath: string) => {
      if (!expandedProjectId) return;
      void loadPreviewForProject(expandedProjectId, filePath);
    },
    [expandedProjectId, loadPreviewForProject]
  );

  // Click-outside dismissal for capsule dropdowns
  useEffect(() => {
    if (!open || (!tagsOpen && !sortOpen)) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (tagsOpen && tagsDropdownRef.current && !tagsDropdownRef.current.contains(target)) {
        setTagsOpen(false);
      }
      if (sortOpen && sortDropdownRef.current && !sortDropdownRef.current.contains(target)) {
        setSortOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [open, tagsOpen, sortOpen]);

  // Strict keyboard priority:
  // - Input/textarea/editable retain native keys.
  // - Escape closes createOpen -> tagsOpen -> sortOpen -> expandedProjectId -> modal.
  // - When expanded, ArrowLeft/Right/Enter DO NOT change project!
  // - When browsing drawer, ArrowLeft/Right move previewId, Enter expands previewId.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      const inEditable =
        el &&
        (el.tagName === 'INPUT' ||
          el.tagName === 'TEXTAREA' ||
          el.isContentEditable ||
          el.getAttribute('role') === 'textbox');

      if (e.key === 'Escape') {
        if (createOpen) {
          e.preventDefault();
          setCreateOpen(false);
          return;
        }
        if (tagsOpen) {
          e.preventDefault();
          setTagsOpen(false);
          return;
        }
        if (sortOpen) {
          e.preventDefault();
          setSortOpen(false);
          return;
        }
        if (deckEditing || inEditable) {
          return;
        }
        if (expandedProjectId) {
          e.preventDefault();
          handleExpandProject(null);
          return;
        }
        e.preventDefault();
        onClose();
        return;
      }

      if (createOpen || inEditable || deckEditing || expandedProjectId) return;

      if (viewMode === 'carousel' && filteredProjects.length > 0) {
        const curIdx = filteredProjects.findIndex((p) => p.id === previewId);
        const safeIdx = curIdx >= 0 ? curIdx : 0;
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          const next = filteredProjects[Math.max(0, safeIdx - 1)];
          if (next) setPreviewId(next.id);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          const next = filteredProjects[Math.min(filteredProjects.length - 1, safeIdx + 1)];
          if (next) setPreviewId(next.id);
        } else if (e.key === 'Enter' && el?.tagName !== 'BUTTON') {
          e.preventDefault();
          const active = filteredProjects[safeIdx];
          if (active) handleExpandProject(active.id);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    open,
    createOpen,
    tagsOpen,
    sortOpen,
    expandedProjectId,
    deckEditing,
    viewMode,
    filteredProjects,
    previewId,
    onClose,
    handleExpandProject,
  ]);

  const handleResetFilters = useCallback(() => {
    setSearchQuery('');
    setSelectedTags([]);
    setPinnedOnly(false);
    setTagsOpen(false);
    setSortOpen(false);
  }, []);

  const handleImport = useCallback(async () => {
    const imported = await onImportFolder();
    if (imported) {
      setPreviewId(imported.id);
    }
  }, [onImportFolder]);

  const handleSelectTemplate = (id: TemplateId) => {
    setSelectedTemplate(id);
    const tpl = TEMPLATES.find((t) => t.id === id);
    if (tpl) setNewProjectName(tpl.defaultName);
  };

  const handleConfirmCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newProjectName.trim();
    if (!trimmed) {
      setCreateError('请输入项目名称');
      return;
    }
    setCreating(true);
    setCreateError(null);
    try {
      await onCreateTemplate({
        templateId: selectedTemplate,
        name: trimmed,
        chooseDirectory,
      });
      setCreateOpen(false);
      setChooseDirectory(false);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : '创建项目失败，请重试');
    } finally {
      setCreating(false);
    }
  };

  const previewProject =
    filteredProjects.find((p) => p.id === previewId) ?? filteredProjects[0] ?? null;
  const dossierTargetId = lockedDossierId ?? expandedProjectId ?? previewProject?.id ?? null;
  const dossierProject =
    projects.find((p) => p.id === dossierTargetId) ?? previewProject ?? null;

  const activeBarProject =
    projects.find((p) => p.id === currentProjectId) ?? previewProject ?? projects[0] ?? null;
  const activeBarStatus = activeBarProject
    ? GRID_STATUS_META[activeBarProject.lastCompileStatus]
    : null;
  const hasFilters = Boolean(searchQuery.trim() || selectedTags.length > 0 || pinnedOnly);

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="prismtex-glass-archive"
          data-archive-theme={theme}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="ga-root fixed inset-0 z-[80] flex flex-col overflow-hidden select-none"
        >
          {/* Quiet Rhine-Lab studio backdrop */}
          <GlassArchiveWebGL
            theme={theme}
            active={open}
            focusOffset={previewScreenOffset}
            expanded={Boolean(expandedProjectId)}
          />

          {/* Two-Tier Floating Capsule Header */}
          <header className="relative z-40 flex flex-col gap-2 px-5 pt-3.5 pb-1">
            {/* Row 1 */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <div
                  title="PrismTeX 玻璃档案"
                  className="ga-capsule flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
                >
                  <svg viewBox="0 0 24 24" fill="none" className="h-4.5 w-4.5">
                    <path
                      d="M12 3L20 18.5H4L12 3Z"
                      stroke="var(--ga-emerald-bright)"
                      strokeWidth="1.6"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M12 3L15.6 18.5"
                      stroke="currentColor"
                      strokeOpacity="0.45"
                      strokeWidth="1.1"
                    />
                  </svg>
                </div>

                <div className="ga-capsule flex h-9 w-[200px] items-center gap-2 rounded-full px-3 sm:w-[238px]">
                  <Search className="h-3.5 w-3.5 shrink-0 text-[var(--ga-text-muted)]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="搜索项目、路径、标签..."
                    className="w-full bg-transparent text-[11.5px] text-[var(--ga-text)] outline-none placeholder:text-[var(--ga-text-muted)]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="cursor-pointer text-[var(--ga-text-muted)] hover:text-[var(--ga-text)]"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>

              {/* Center Date + Current Active Editor Project Pill */}
              <div className="hidden min-w-0 flex-1 items-center justify-center gap-2 md:flex">
                <div className="ga-capsule inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[11.5px] font-medium text-[var(--ga-text-sub)]">
                  <Calendar className="h-3.5 w-3.5 opacity-80" />
                  <span className="font-mono">{todayLabel}</span>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  title="返回编辑器 (Esc)"
                  className="ga-harmony-pill inline-flex h-9 min-w-[250px] max-w-[440px] flex-1 cursor-pointer items-center justify-between gap-3 rounded-full px-4 text-[11.5px]"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        activeBarStatus ? activeBarStatus.dotCls : 'bg-[#68e78e]'
                      }`}
                    />
                    <span className="truncate font-semibold">
                      {activeBarProject ? activeBarProject.name : '暂无打开项目'}
                    </span>
                    {activeBarProject && (
                      <span className="hidden truncate font-mono text-[10.5px] opacity-80 lg:inline">
                        {baseName(activeBarProject.mainFile)}
                      </span>
                    )}
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 font-medium opacity-95">
                    返回编辑器
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </span>
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (expandedProjectId) handleExpandProject(null);
                    setViewMode((m) => (m === 'carousel' ? 'grid' : 'carousel'));
                  }}
                  title={viewMode === 'carousel' ? '切换到网格视图' : '切换到侧视抽屉视图'}
                  className={`ga-capsule flex h-9 w-9 cursor-pointer items-center justify-center rounded-full ${
                    viewMode === 'grid' ? 'ga-capsule-active' : 'text-[var(--ga-text-sub)]'
                  }`}
                >
                  {viewMode === 'carousel' ? (
                    <LayoutGrid className="h-3.5 w-3.5" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleResetFilters}
                  title="重置筛选条件"
                  className={`ga-capsule flex h-9 w-9 cursor-pointer items-center justify-center rounded-full ${
                    hasFilters ? 'ga-capsule-active' : 'text-[var(--ga-text-sub)]'
                  }`}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  title="关闭 (Esc)"
                  className="ga-capsule inline-flex h-9 cursor-pointer items-center gap-1 rounded-full px-3 text-[11px] font-medium text-[var(--ga-text-sub)] hover:text-[var(--ga-text)]"
                >
                  <X className="h-3.5 w-3.5" />
                  <kbd className="font-mono text-[9.5px] opacity-75">Esc</kbd>
                </button>
              </div>
            </div>

            {/* Row 2: Secondary Filter & Action Pills */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className={`ga-capsule inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[11px] font-medium ${
                    !hasFilters ? 'ga-capsule-active' : 'text-[var(--ga-text-sub)]'
                  }`}
                >
                  <Folder className="h-3 w-3" />
                  文件夹 ({projects.length})
                </button>

                <div ref={tagsDropdownRef} className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setTagsOpen((v) => !v);
                      setSortOpen(false);
                    }}
                    className={`ga-capsule inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[11px] font-medium ${
                      selectedTags.length > 0 ? 'ga-capsule-active' : 'text-[var(--ga-text-sub)]'
                    }`}
                  >
                    <Tag className="h-3 w-3" />
                    标签 ({tagStats.length})
                    {selectedTags.length > 0 && (
                      <span className="rounded-full bg-[#68e78e]/25 px-1.5 text-[9.5px]">
                        {selectedTags.length}
                      </span>
                    )}
                    <ChevronDown className="h-3 w-3 opacity-70" />
                  </button>

                  <AnimatePresence>
                    {tagsOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: 6, scale: 0.97 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 4, scale: 0.97 }}
                        transition={{ duration: 0.14 }}
                        className="ga-popover absolute left-0 top-[calc(100%+8px)] z-50 w-[220px] rounded-[16px] p-2"
                      >
                        {tagStats.length === 0 ? (
                          <div className="px-2.5 py-3 text-center text-[11px] text-[var(--ga-text-muted)]">
                            暂无标签，可在下方档案袋中添加
                          </div>
                        ) : (
                          <div className="ga-scroll max-h-[220px] space-y-1 overflow-y-auto">
                            {tagStats.map(([tag, count]) => {
                              const active = selectedTags.includes(tag);
                              return (
                                <button
                                  key={tag}
                                  type="button"
                                  onClick={() =>
                                    setSelectedTags((prev) =>
                                      prev.includes(tag)
                                        ? prev.filter((t) => t !== tag)
                                        : [...prev, tag]
                                    )
                                  }
                                  className={`flex w-full cursor-pointer items-center justify-between rounded-[10px] px-2.5 py-1.5 text-[11.5px] transition-colors ${
                                    active ? 'ga-menu-active font-medium' : 'ga-menu-item'
                                  }`}
                                >
                                  <span className="truncate">{tag}</span>
                                  <span className="font-mono text-[10.5px] opacity-75">{count}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                        {selectedTags.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setSelectedTags([])}
                            className="mt-1.5 w-full cursor-pointer rounded-[10px] border-t border-[var(--ga-border)] pt-1.5 pb-1 text-center text-[11px] text-[var(--ga-text-muted)] hover:text-[var(--ga-text)]"
                          >
                            清除已选标签
                          </button>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                <button
                  type="button"
                  onClick={() => setPinnedOnly((v) => !v)}
                  className={`ga-capsule inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[11px] font-medium ${
                    pinnedOnly ? 'ga-capsule-active' : 'text-[var(--ga-text-sub)]'
                  }`}
                >
                  <Pin className="h-3 w-3" />
                  仅置顶
                </button>

                <div ref={sortDropdownRef} className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setSortOpen((v) => !v);
                      setTagsOpen(false);
                    }}
                    className="ga-capsule inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[11px] font-medium text-[var(--ga-text-sub)]"
                  >
                    <ArrowDownWideNarrow className="h-3 w-3" />
                    {SORT_LABELS[sortBy]}
                    <ChevronDown className="h-3 w-3 opacity-70" />
                  </button>

                  <AnimatePresence>
                    {sortOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: 6, scale: 0.97 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 4, scale: 0.97 }}
                        transition={{ duration: 0.14 }}
                        className="ga-popover absolute left-0 top-[calc(100%+8px)] z-50 w-[132px] rounded-[14px] p-1.5"
                      >
                        {(['recent', 'name', 'files'] as SortKey[]).map((key) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => {
                              setSortBy(key);
                              setSortOpen(false);
                            }}
                            className={`flex w-full cursor-pointer items-center justify-between rounded-[9px] px-2.5 py-1.5 text-[11.5px] transition-colors ${
                              sortBy === key ? 'ga-menu-active font-medium' : 'ga-menu-item'
                            }`}
                          >
                            {SORT_LABELS[key]}
                          </button>
                        ))}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleImport()}
                  className="ga-capsule inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[11px] font-medium text-[var(--ga-text-sub)] hover:text-[var(--ga-text)]"
                >
                  <FolderPlus className="h-3 w-3" />
                  导入文件夹
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCreateError(null);
                    setCreateOpen(true);
                  }}
                  className="ga-capsule ga-capsule-active inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[11px] font-semibold"
                >
                  <Plus className="h-3 w-3" />
                  新建项目
                </button>
              </div>
            </div>
          </header>

          {/* Main Stage */}
          <main className="relative z-20 flex min-h-0 flex-1 flex-col justify-between overflow-hidden">
            {filteredProjects.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
                <div className="ga-side-deck max-w-[380px] rounded-[24px] p-7">
                  <div className="ga-accent-text mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#68e78e]/35 bg-[#68e78e]/14">
                    <BookOpen className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 text-[16px] font-semibold text-[var(--ga-text)]">
                    {projects.length === 0 ? '玻璃档案库暂无项目' : '未找到匹配的项目'}
                  </h3>
                  <p className="mt-1.5 text-[12px] text-[var(--ga-text-muted)]">
                    {projects.length === 0
                      ? '导入本地 LaTeX 文件夹，或使用内置学术/数学/中文模板快速新建。'
                      : '尝试调整搜索关键词、标签筛选，或重置当前过滤条件。'}
                  </p>
                  <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                    {hasFilters ? (
                      <button
                        type="button"
                        onClick={handleResetFilters}
                        className="ga-capsule h-8 cursor-pointer rounded-full px-4 text-[12px] font-medium"
                      >
                        重置筛选
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleImport()}
                          className="ga-capsule h-8 cursor-pointer rounded-full px-4 text-[12px] font-medium"
                        >
                          导入文件夹
                        </button>
                        <button
                          type="button"
                          onClick={() => setCreateOpen(true)}
                          className="ga-emerald-cta h-8 cursor-pointer rounded-full px-4 text-[12px] font-semibold"
                        >
                          新建项目
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ) : viewMode === 'carousel' ? (
              <div className="ga-scroll flex min-h-0 flex-1 flex-col justify-between overflow-y-auto pt-1">
                <div className="flex flex-1 items-center justify-center py-1">
                  <GlassFolderCarousel
                    projects={filteredProjects}
                    previewId={previewProject?.id ?? null}
                    currentProjectId={currentProjectId}
                    theme={theme}
                    onPreviewChange={setPreviewId}
                    onOpenProject={(id, file) => void onOpenProject(id, file)}
                    onImportFolder={() => void handleImport()}
                    formatRelativeTime={formatRelativeTime}
                    expandedProjectId={expandedProjectId}
                    onExpandProject={handleExpandProject}
                    preview={activePreview}
                    previewLoading={previewLoading}
                    previewViewMode={previewViewMode}
                    onPreviewViewModeChange={setPreviewViewMode}
                    onSelectPreviewFile={handleSelectPreviewFile}
                    onPreviewScreenOffsetChange={setPreviewScreenOffset}
                  />
                </div>

                {dossierProject && (
                  <GlassDossierDeck
                    project={dossierProject}
                    isCurrent={dossierProject.id === currentProjectId}
                    onOpenProject={(id, file) => void onOpenProject(id, file)}
                    onUpdateMeta={onUpdateMeta}
                    onRemoveProject={onRemoveProject}
                    onRelocateProject={onRelocateProject}
                    onRevealInExplorer={onRevealInExplorer}
                    onEditingChange={handleDeckEditingChange}
                    formatRelativeTime={formatRelativeTime}
                    formatDateTime={formatDateTime}
                  />
                )}
              </div>
            ) : (
              /* Grid View */
              <div className="ga-scroll min-h-0 flex-1 overflow-y-auto px-6 py-5">
                <div className="mx-auto grid max-w-[1220px] grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {filteredProjects.map((project) => {
                    const isCurrent = project.id === currentProjectId;
                    const status = GRID_STATUS_META[project.lastCompileStatus];
                    return (
                      <div
                        key={project.id}
                        onClick={() => void onOpenProject(project.id)}
                        className={`ga-grid-card flex cursor-pointer flex-col justify-between rounded-[18px] p-4 ${
                          isCurrent ? 'border-[#68e78e]/55 ring-1 ring-[#68e78e]/30' : ''
                        }`}
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate text-[14px] font-semibold text-[var(--ga-text)]">
                                  {project.name}
                                </span>
                                {!project.exists && (
                                  <AlertTriangle
                                    aria-label="路径缺失"
                                    className="h-3.5 w-3.5 shrink-0 text-amber-400"
                                  />
                                )}
                              </div>
                              <div className="mt-0.5 text-[10.5px] text-[var(--ga-text-muted)]">
                                {formatRelativeTime(project.lastOpenedAt)}
                              </div>
                            </div>

                            <button
                              type="button"
                              title={project.pinned ? '取消置顶' : '置顶'}
                              onClick={(e) => {
                                e.stopPropagation();
                                void onUpdateMeta(project.id, { pinned: !project.pinned });
                              }}
                              className={`flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors ${
                                project.pinned ? 'ga-tag-chip' : 'ga-menu-item'
                              }`}
                            >
                              <Pin className="h-3 w-3" />
                            </button>
                          </div>

                          <div className="mt-3 flex items-center gap-2 font-mono text-[11px] text-[var(--ga-text-sub)]">
                            <FileCode2 className="ga-accent-text h-3.5 w-3.5 shrink-0 opacity-85" />
                            <span className="truncate">{project.mainFile}</span>
                          </div>

                          {project.tags.length > 0 && (
                            <div className="mt-3 flex flex-wrap gap-1">
                              {project.tags.slice(0, 4).map((tag) => (
                                <span
                                  key={tag}
                                  className="ga-tag-chip rounded-full px-2 py-0.5 text-[10px]"
                                >
                                  {tag}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="mt-4 flex items-center justify-between border-t border-[var(--ga-border)] pt-2.5 text-[10.5px]">
                          <span className="inline-flex items-center gap-1.5 text-[var(--ga-text-sub)]">
                            <span className={`h-1.5 w-1.5 rounded-full ${status.dotCls}`} />
                            {project.exists ? status.label : '路径缺失'} · {project.texFileCount} tex
                          </span>
                          <span className="ga-accent-text inline-flex items-center gap-0.5 font-medium">
                            {isCurrent ? '当前' : '打开'}
                            <ArrowUpRight className="h-3 w-3" />
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </main>

          {/* New Template Project Sub-Dialog */}
          <AnimatePresence>
            {createOpen && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                onClick={() => !creating && setCreateOpen(false)}
                className="fixed inset-0 z-[90] flex items-center justify-center p-4"
                style={{ background: 'var(--ga-scrim)', backdropFilter: 'blur(8px)' }}
              >
                <motion.form
                  initial={{ opacity: 0, scale: 0.95, y: 12 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96, y: 8 }}
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                  onClick={(e) => e.stopPropagation()}
                  onSubmit={(e) => void handleConfirmCreate(e)}
                  className="ga-popover w-full max-w-[520px] rounded-[24px] p-5"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-[16px] font-semibold text-[var(--ga-text)]">
                        新建模板项目
                      </h2>
                      <p className="mt-0.5 text-[11.5px] text-[var(--ga-text-muted)]">
                        选择内置 LaTeX 骨架并一键纳入玻璃档案库
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={creating}
                      onClick={() => setCreateOpen(false)}
                      className="ga-menu-item flex h-7 w-7 cursor-pointer items-center justify-center rounded-full"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    {TEMPLATES.map((tpl) => {
                      const active = selectedTemplate === tpl.id;
                      return (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => handleSelectTemplate(tpl.id)}
                          className={`flex cursor-pointer flex-col rounded-[16px] border p-3 text-left transition-all ${
                            active
                              ? 'border-[#68e78e]/65 bg-[#68e78e]/14 shadow-[0_0_24px_-8px_rgba(104,231,142,0.5)]'
                              : 'border-[var(--ga-border)] bg-white/4 hover:border-[var(--ga-border-strong)] hover:bg-white/8'
                          }`}
                        >
                          <span
                            className={`inline-flex w-fit rounded-full px-2 py-0.5 font-mono text-[9.5px] font-medium ${
                              active ? 'ga-tag-chip' : 'bg-black/10 text-[var(--ga-text-muted)]'
                            }`}
                          >
                            {tpl.badge}
                          </span>
                          <span className="mt-2 text-[13px] font-semibold text-[var(--ga-text)]">
                            {tpl.title}
                          </span>
                          <span className="mt-1 text-[10.5px] leading-relaxed text-[var(--ga-text-muted)]">
                            {tpl.subtitle}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-4">
                    <label className="block text-[11px] font-medium text-[var(--ga-text-sub)]">
                      项目名称
                    </label>
                    <input
                      type="text"
                      value={newProjectName}
                      onChange={(e) => {
                        setNewProjectName(e.target.value);
                        setCreateError(null);
                      }}
                      placeholder="例如：毕业论文开题报告"
                      autoFocus
                      className="ga-subtle-field mt-1.5 h-9 w-full rounded-[12px] px-3 text-[12.5px] outline-none placeholder:text-[var(--ga-text-muted)] focus:border-[#68e78e]/65"
                    />
                  </div>

                  <label className="mt-3 flex cursor-pointer items-center gap-2 text-[11.5px] text-[var(--ga-text-sub)]">
                    <input
                      type="checkbox"
                      checked={chooseDirectory}
                      onChange={(e) => setChooseDirectory(e.target.checked)}
                      className="h-3.5 w-3.5 rounded accent-[#10b981]"
                    />
                    选择保存位置（默认保存到 PrismTeX 项目目录）
                  </label>

                  {createError && (
                    <div className="ga-status-error mt-3 rounded-[10px] px-3 py-1.5 text-[11.5px]">
                      {createError}
                    </div>
                  )}

                  <div className="mt-5 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={creating}
                      onClick={() => setCreateOpen(false)}
                      className="ga-capsule h-8 cursor-pointer rounded-full px-4 text-[12px] font-medium text-[var(--ga-text-sub)]"
                    >
                      取消
                    </button>
                    <button
                      type="submit"
                      disabled={creating}
                      className="ga-emerald-cta inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-4 text-[12px] font-semibold disabled:opacity-50"
                    >
                      {creating ? '正在创建...' : '创建并打开'}
                    </button>
                  </div>
                </motion.form>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
