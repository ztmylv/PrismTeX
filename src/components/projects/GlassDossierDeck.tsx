import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowUpRight,
  Calendar,
  Check,
  Clock,
  Copy,
  FileCode2,
  FolderOpen,
  FolderSearch,
  Pencil,
  Pin,
  Plus,
  Star,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ProjectCompileStatus,
  ProjectRecord,
  ProjectUpdatePatch,
} from '../../../shared/types';

export interface GlassDossierDeckProps {
  project: ProjectRecord;
  isCurrent: boolean;
  onOpenProject: (projectId: string, preferredFile?: string) => void;
  onUpdateMeta: (projectId: string, patch: ProjectUpdatePatch) => Promise<void>;
  onRemoveProject: (projectId: string) => Promise<void>;
  onRelocateProject: (projectId: string) => Promise<void>;
  onRevealInExplorer: (projectId: string) => Promise<void>;
  onEditingChange?: (editing: boolean) => void;
  formatRelativeTime: (ts: number) => string;
  formatDateTime: (ts: number | null) => string;
}

const PRESET_TAGS = ['学术论文', '数学笔记', '中文排版', '实验报告', '模板'] as const;

const STATUS_BADGE: Record<
  ProjectCompileStatus,
  { label: string; dotCls: string; badgeCls: string }
> = {
  success: {
    label: '编译通过',
    dotCls: 'bg-[#68e78e]',
    badgeCls: 'ga-status-success',
  },
  warning: {
    label: '存在警告',
    dotCls: 'bg-amber-400',
    badgeCls: 'ga-status-warning',
  },
  error: {
    label: '编译失败',
    dotCls: 'bg-rose-400',
    badgeCls: 'ga-status-error',
  },
  uncompiled: {
    label: '未编译',
    dotCls: 'bg-slate-400',
    badgeCls: 'ga-status-never',
  },
};

function baseName(filePath: string): string {
  const parts = filePath.split(/[\\/]/);
  return parts[parts.length - 1] || filePath;
}

function isSameRelativeFile(a: string, b: string): boolean {
  return a.replace(/\\/g, '/').toLowerCase() === b.replace(/\\/g, '/').toLowerCase();
}

export function GlassDossierDeck({
  project,
  isCurrent,
  onOpenProject,
  onUpdateMeta,
  onRemoveProject,
  onRelocateProject,
  onRevealInExplorer,
  onEditingChange,
  formatRelativeTime,
  formatDateTime,
}: GlassDossierDeckProps) {
  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState(project.name);
  const [noteDraft, setNoteDraft] = useState(project.notes);
  const [noteFocused, setNoteFocused] = useState(false);
  const [addingTag, setAddingTag] = useState(false);
  const [tagDraft, setTagDraft] = useState('');
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [copiedPath, setCopiedPath] = useState(false);
  const renameInputRef = useRef<HTMLInputElement | null>(null);
  const tagInputRef = useRef<HTMLInputElement | null>(null);
  const confirmTimerRef = useRef<number | null>(null);
  // Per-project draft preservation map so hovering other folders never discards unsaved edits
  const draftsRef = useRef<Map<string, { name?: string; note?: string; tag?: string }>>(new Map());
  const prevProjectIdRef = useRef<string>(project.id);

  useEffect(() => {
    const prevId = prevProjectIdRef.current;
    if (prevId !== project.id) {
      // Save any active drafts for previous project
      const prevDraft: { name?: string; note?: string; tag?: string } = {};
      if (renaming) prevDraft.name = nameDraft;
      if (noteFocused) prevDraft.note = noteDraft;
      if (addingTag && tagDraft) prevDraft.tag = tagDraft;
      if (Object.keys(prevDraft).length > 0) {
        draftsRef.current.set(prevId, prevDraft);
      } else {
        draftsRef.current.delete(prevId);
      }
      prevProjectIdRef.current = project.id;

      // Restore draft for newly active project if any
      const saved = draftsRef.current.get(project.id);
      setRenaming(false);
      setNameDraft(saved?.name ?? project.name);
      setNoteDraft(saved?.note ?? project.notes);
      setAddingTag(false);
      setTagDraft(saved?.tag ?? '');
      setConfirmRemove(false);
      setCopiedPath(false);
    }
  }, [project.id, project.name, project.notes, renaming, nameDraft, noteFocused, noteDraft, addingTag, tagDraft]);

  useEffect(() => {
    if (!renaming) setNameDraft(project.name);
  }, [project.name, renaming]);

  useEffect(() => {
    if (!noteFocused) setNoteDraft(project.notes);
  }, [project.notes, noteFocused]);

  useEffect(() => {
    onEditingChange?.(renaming || addingTag || noteFocused);
  }, [renaming, addingTag, noteFocused, onEditingChange]);

  useEffect(() => {
    if (renaming) {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    }
  }, [renaming]);

  useEffect(() => {
    if (addingTag) {
      tagInputRef.current?.focus();
    }
  }, [addingTag]);

  useEffect(() => {
    return () => {
      if (confirmTimerRef.current) window.clearTimeout(confirmTimerRef.current);
    };
  }, []);

  const commitRename = async () => {
    const trimmed = nameDraft.trim();
    setRenaming(false);
    const saved = draftsRef.current.get(project.id);
    if (saved) {
      delete saved.name;
      if (Object.keys(saved).length === 0) draftsRef.current.delete(project.id);
    }
    if (!trimmed || trimmed === project.name) {
      setNameDraft(project.name);
      return;
    }
    await onUpdateMeta(project.id, { name: trimmed });
  };

  const commitNote = async () => {
    setNoteFocused(false);
    const saved = draftsRef.current.get(project.id);
    if (saved) {
      delete saved.note;
      if (Object.keys(saved).length === 0) draftsRef.current.delete(project.id);
    }
    const trimmed = noteDraft.trim();
    if (trimmed === project.notes.trim()) return;
    await onUpdateMeta(project.id, { notes: trimmed });
  };

  const toggleTag = async (tag: string) => {
    const clean = tag.trim();
    if (!clean) return;
    const exists = project.tags.includes(clean);
    const nextTags = exists
      ? project.tags.filter((t) => t !== clean)
      : [...project.tags, clean];
    await onUpdateMeta(project.id, { tags: nextTags });
  };

  const commitCustomTag = async () => {
    const clean = tagDraft.trim();
    setTagDraft('');
    setAddingTag(false);
    const saved = draftsRef.current.get(project.id);
    if (saved) {
      delete saved.tag;
      if (Object.keys(saved).length === 0) draftsRef.current.delete(project.id);
    }
    if (!clean || project.tags.includes(clean)) return;
    await onUpdateMeta(project.id, { tags: [...project.tags, clean] });
  };

  const handleCopyPath = async () => {
    try {
      await navigator.clipboard.writeText(project.rootPath);
      setCopiedPath(true);
      window.setTimeout(() => setCopiedPath(false), 1600);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  const handleRemoveClick = async () => {
    if (!confirmRemove) {
      setConfirmRemove(true);
      if (confirmTimerRef.current) window.clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = window.setTimeout(() => setConfirmRemove(false), 4500);
      return;
    }
    setConfirmRemove(false);
    await onRemoveProject(project.id);
  };

  const statusMeta = STATUS_BADGE[project.lastCompileStatus];
  const mainFileName = baseName(project.mainFile);
  const previewFiles = project.previewFiles.length > 0 ? project.previewFiles : [project.mainFile];

  // Dynamic metadata labels for the 3 staggered angled document tabs rising from back
  const tabLabels = [
    project.tags[0] ?? '档案',
    baseName(previewFiles[1] ?? project.mainFile),
    mainFileName,
  ];

  return (
    <motion.div
      key={project.id}
      initial={false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
      className="mx-auto grid w-full max-w-[1220px] grid-cols-1 gap-4 px-5 pb-4 lg:grid-cols-[minmax(230px,1fr)_minmax(440px,1.76fr)_minmax(230px,1fr)] lg:items-end"
    >
      {/* Left Column — Recessed Charcoal Card (`关键时间 · 路径`) */}
      <div className="ga-side-deck flex flex-col justify-between rounded-[22px] p-4 lg:h-[276px]">
        <div>
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold tracking-wider text-[var(--ga-text-sub)] uppercase">
              关键时间 · 路径
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-medium ${statusMeta.badgeCls}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotCls}`} />
              {statusMeta.label}
            </span>
          </div>

          {/* Tabular key-date rows with circular stepper dots */}
          <div className="mt-4 space-y-2.5 text-[11.5px]">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-[var(--ga-text-muted)]">
                <span className="flex h-5 w-5 items-center justify-center rounded-full border border-[var(--ga-border-strong)] bg-white/4">
                  <Clock className="h-2.5 w-2.5 text-[#68e78e]" />
                </span>
                最近打开
              </span>
              <span className="font-medium text-[var(--ga-text)]">
                {formatRelativeTime(project.lastOpenedAt)}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-[var(--ga-text-muted)]">
                <span className="flex h-5 w-5 items-center justify-center rounded-full border border-[var(--ga-border-strong)] bg-white/4">
                  <Calendar className="h-2.5 w-2.5 text-[var(--ga-text-sub)]" />
                </span>
                创建日期
              </span>
              <span className="font-mono text-[11px] text-[var(--ga-text-sub)]">
                {formatDateTime(project.createdAt).split(' ')[0]}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-[var(--ga-text-muted)]">
                <span className="flex h-5 w-5 items-center justify-center rounded-full border border-[var(--ga-border-strong)] bg-white/4">
                  <FileCode2 className="h-2.5 w-2.5 text-[var(--ga-text-sub)]" />
                </span>
                最近编译
              </span>
              <span className="font-mono text-[11px] text-[var(--ga-text-sub)]">
                {project.lastCompiledAt ? formatRelativeTime(project.lastCompiledAt) : '尚未编译'}
              </span>
            </div>
          </div>

          {/* Local path strip */}
          <div className="ga-subtle-field mt-4 rounded-[12px] p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-medium text-[var(--ga-text-muted)]">本地路径</span>
              <button
                type="button"
                onClick={handleCopyPath}
                title="复制完整路径"
                className="ga-accent-text inline-flex cursor-pointer items-center gap-1 text-[10px] transition-opacity hover:opacity-80"
              >
                {copiedPath ? (
                  <>
                    <Check className="h-3 w-3" />
                    已复制
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    复制
                  </>
                )}
              </button>
            </div>
            <div
              title={project.rootPath}
              className="mt-1 truncate font-mono text-[10.5px] text-[var(--ga-text-sub)]"
            >
              {project.rootPath}
            </div>
          </div>
        </div>

        {/* Bottom quick action pill */}
        <div className="mt-3 flex items-center gap-2">
          {!project.exists ? (
            <button
              type="button"
              onClick={() => void onRelocateProject(project.id)}
              className="ga-status-warning inline-flex h-8 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 text-[11.5px] font-medium transition-colors hover:brightness-110"
            >
              <FolderSearch className="h-3.5 w-3.5" />
              重新定位文件夹
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void onRevealInExplorer(project.id)}
              className="ga-capsule inline-flex h-8 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 text-[11.5px] font-medium text-[var(--ga-text-sub)] hover:text-[var(--ga-text)]"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              资源管理器打开
            </button>
          )}
        </div>
      </div>

      {/* Center Column — Sculpted S-Wave Harmony-Green Layered Folder Pocket */}
      <div className="relative pt-14">
        {/* 3 Staggered Angled Frosted Document Tabs Rising From Back (spring drop-in on switch) */}
        <motion.div
          key={`tab-back-${project.id}`}
          initial={{ y: 18, opacity: 0, rotate: -7 }}
          animate={{ y: 0, opacity: 1, rotate: -5 }}
          transition={{ type: 'spring', stiffness: 260, damping: 24, delay: 0.08 }}
          aria-hidden="true"
          className="ga-dossier-tab-sheet pointer-events-none absolute left-[6%] top-[2px] h-[74px] w-[42%] rounded-[14px] px-3 pt-2"
        >
          <div className="flex items-center justify-between">
            <span className="truncate font-mono text-[10px] font-medium opacity-80">
              {tabLabels[0]}
            </span>
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: 'var(--ga-tab-dot)' }}
            />
          </div>
        </motion.div>

        <motion.div
          key={`tab-mid-${project.id}`}
          initial={{ y: 16, opacity: 0, rotate: 6 }}
          animate={{ y: 0, opacity: 1, rotate: 4 }}
          transition={{ type: 'spring', stiffness: 270, damping: 24, delay: 0.04 }}
          aria-hidden="true"
          className="ga-dossier-tab-sheet pointer-events-none absolute right-[7%] top-[8px] h-[76px] w-[44%] rounded-[14px] px-3 pt-2"
        >
          <div className="flex items-center justify-between">
            <span className="truncate font-mono text-[10px] font-medium opacity-80">
              {tabLabels[1]}
            </span>
            <span className="h-1.5 w-1.5 rounded-full bg-[#68e78e]" />
          </div>
        </motion.div>

        <motion.div
          key={`tab-front-${project.id}`}
          initial={{ y: 14, opacity: 0, rotate: -2 }}
          animate={{ y: 0, opacity: 1, rotate: -1 }}
          transition={{ type: 'spring', stiffness: 290, damping: 25 }}
          aria-hidden="true"
          className="ga-dossier-tab-sheet pointer-events-none absolute left-[24%] top-[20px] h-[64px] w-[52%] rounded-[14px] px-3.5 pt-2"
        >
          <div className="flex items-center justify-between">
            <span className="truncate font-mono text-[10px] font-medium opacity-90">
              {tabLabels[2]}
            </span>
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: 'var(--ga-tab-dot)' }}
            />
          </div>
        </motion.div>

        {/* Sculpted S-Curve Front Pocket Lip + Specular Lime-White Stroke */}
        <div className="relative z-10">
          <svg
            aria-hidden="true"
            viewBox="0 0 600 28"
            preserveAspectRatio="none"
            className="pointer-events-none block h-[22px] w-full"
          >
            <defs>
              <linearGradient id="ga-swave-fill" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="rgba(104, 231, 142, 0.48)" />
                <stop offset="50%" stopColor="rgba(16, 185, 129, 0.42)" />
                <stop offset="100%" stopColor="rgba(104, 231, 142, 0.36)" />
              </linearGradient>
              <linearGradient id="ga-swave-stroke" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="rgba(232, 255, 240, 0.85)" />
                <stop offset="35%" stopColor="rgba(255, 255, 255, 0.96)" />
                <stop offset="72%" stopColor="rgba(104, 231, 142, 0.85)" />
                <stop offset="100%" stopColor="rgba(200, 255, 218, 0.55)" />
              </linearGradient>
            </defs>
            <path
              d="M 0 28 L 0 18 Q 0 2 18 2 L 178 2 C 216 2, 226 16, 264 16 L 582 16 Q 600 16, 600 28 Z"
              fill="url(#ga-swave-fill)"
            />
            <path
              d="M 1 28 L 1 18 Q 1 2.5 18 2.5 L 178 2.5 C 216 2.5, 226 16.5, 264 16.5 L 582 16.5 Q 599 16.5, 599 28"
              fill="none"
              stroke="url(#ga-swave-stroke)"
              strokeWidth="1.5"
            />
          </svg>

          {/* Front Pocket Body */}
          <div className="ga-dossier-pocket rounded-b-[22px] px-5 pt-2.5 pb-4">
            {/* 1. Top row: inline rename + subtitle + pin + primary CTA */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                {renaming ? (
                  <input
                    ref={renameInputRef}
                    type="text"
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    onBlur={() => void commitRename()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void commitRename();
                      } else if (e.key === 'Escape') {
                        e.stopPropagation();
                        setNameDraft(project.name);
                        setRenaming(false);
                      }
                    }}
                    className="ga-subtle-field w-full max-w-[230px] rounded-lg border-[#68e78e]/70 px-2.5 py-1 text-[16px] font-semibold outline-none"
                  />
                ) : (
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onDoubleClick={() => setRenaming(true)}
                        title="双击重命名项目"
                        className="truncate text-left text-[18px] font-semibold leading-tight tracking-tight text-[var(--ga-text)]"
                      >
                        {project.name}
                      </button>
                      <button
                        type="button"
                        title="重命名项目"
                        onClick={() => setRenaming(true)}
                        className="ga-menu-item flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                    </div>
                    <div className="mt-0.5 text-[10px] text-[var(--ga-text-sub)] opacity-80">
                      最近活动 · {formatRelativeTime(project.lastOpenedAt)}
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  title={project.pinned ? '取消置顶' : '置顶项目'}
                  onClick={() => void onUpdateMeta(project.id, { pinned: !project.pinned })}
                  className={`flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors ${
                    project.pinned ? 'ga-tag-chip' : 'ga-menu-item'
                  }`}
                >
                  <Pin className="h-3 w-3" />
                </button>

                {!project.exists && (
                  <span className="ga-status-warning inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium">
                    <AlertTriangle className="h-3 w-3" />
                    目录缺失
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => onOpenProject(project.id)}
                className="ga-emerald-cta inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-4 text-[12px] font-semibold"
              >
                {isCurrent ? '返回当前编辑' : '打开项目'}
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* 2. ClauseOS Horizontal Milestone Timeline Hairline */}
            <div className="my-3 flex items-center gap-2 text-[10px]">
              <span className="shrink-0 font-mono text-[var(--ga-text-sub)]">
                最近编译 · {project.lastCompiledAt ? formatRelativeTime(project.lastCompiledAt) : '无记录'}
              </span>
              <div className="relative flex flex-1 items-center">
                <div
                  className="h-[1px] flex-1"
                  style={{
                    background:
                      'linear-gradient(90deg, var(--ga-timeline-line-fade) 0%, var(--ga-timeline-line) 55%, var(--ga-timeline-line-fade) 100%)',
                  }}
                />
                <span
                  aria-hidden="true"
                  className="mx-0.5 -mt-1.5 inline-block h-0 w-0 border-x-[3.5px] border-t-[5px] border-x-transparent"
                  style={{ borderTopColor: 'var(--ga-timeline-marker)' }}
                />
                <div
                  className="h-[1px] w-12 border-t border-dashed"
                  style={{ borderTopColor: 'var(--ga-timeline-dash)' }}
                />
              </div>
              <span className="ga-accent-text shrink-0 font-medium">{statusMeta.label}</span>
            </div>

            {/* 3. Highlighted Main .tex Document Row (with vertical ruler ticks) */}
            <button
              type="button"
              onClick={() => onOpenProject(project.id, project.mainFile)}
              className="ga-dossier-highlight-strip flex w-full cursor-pointer items-center justify-between gap-3 rounded-[14px] px-3 py-2.5 text-left transition-transform duration-150 hover:scale-[1.006] active:scale-[0.996]"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                {/* Subtle vertical ruler ticks mimicking ClauseOS document card */}
                <div aria-hidden="true" className="flex flex-col gap-[3px] opacity-50">
                  <span className="h-[1px] w-2 bg-current" />
                  <span className="h-[1px] w-1 bg-current" />
                  <span className="h-[1px] w-2.5 bg-current" />
                  <span className="h-[1px] w-1 bg-current" />
                  <span className="h-[1px] w-2 bg-current" />
                </div>
                <div className="ga-accent-text flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-[#68e78e]/18">
                  <FileCode2 className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="truncate font-mono text-[12.5px] font-semibold text-[var(--ga-text)]">
                    {mainFileName}
                  </div>
                  <div className="truncate text-[10.5px] text-[var(--ga-text-sub)]">
                    {project.texFileCount} 个 .tex · 共 {project.totalFileCount} 个文件
                  </div>
                </div>
              </div>
              <span className="ga-tag-chip shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-medium">
                主入口
              </span>
            </button>

            {/* 4. Bottom Translucent Green Sub-Card (Tags + Note + Safe Remove) */}
            <div className="ga-dossier-subcard mt-3 rounded-[14px] p-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <Tag className="ga-accent-text mr-0.5 h-3 w-3 opacity-85" />
                {project.tags.map((tag) => (
                  <span
                    key={tag}
                    className="ga-tag-chip inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-medium"
                  >
                    {tag}
                    <button
                      type="button"
                      aria-label={`移除标签 ${tag}`}
                      onClick={() => void toggleTag(tag)}
                      className="cursor-pointer rounded-full opacity-75 hover:opacity-100"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </span>
                ))}

                {PRESET_TAGS.filter((t) => !project.tags.includes(t))
                  .slice(0, 3)
                  .map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => void toggleTag(preset)}
                      className="ga-subtle-field cursor-pointer rounded-full px-2 py-0.5 text-[10px] text-[var(--ga-text-sub)] transition-colors hover:border-[#68e78e]/50 hover:text-[var(--ga-text)]"
                    >
                      + {preset}
                    </button>
                  ))}

                {addingTag ? (
                  <input
                    ref={tagInputRef}
                    type="text"
                    value={tagDraft}
                    placeholder="新标签"
                    onChange={(e) => setTagDraft(e.target.value)}
                    onBlur={() => void commitCustomTag()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void commitCustomTag();
                      } else if (e.key === 'Escape') {
                        e.stopPropagation();
                        setTagDraft('');
                        setAddingTag(false);
                      }
                    }}
                    className="ga-subtle-field h-5 w-20 rounded-full border-[#68e78e]/60 px-2 text-[10px] outline-none placeholder:text-[var(--ga-text-muted)]"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => setAddingTag(true)}
                    className="ga-accent-text inline-flex h-5 cursor-pointer items-center gap-0.5 rounded-full border border-dashed border-[#68e78e]/50 px-2 text-[10px] transition-colors hover:bg-[#68e78e]/12"
                  >
                    <Plus className="h-2.5 w-2.5" />
                    标签
                  </button>
                )}
              </div>

              <div className="mt-2 flex items-center gap-2">
                <input
                  type="text"
                  value={noteDraft}
                  placeholder="添加项目备注（例如：期刊截稿日期、编译引擎说明）..."
                  onFocus={() => setNoteFocused(true)}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  onBlur={() => void commitNote()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      e.currentTarget.blur();
                    } else if (e.key === 'Escape') {
                      e.stopPropagation();
                      setNoteDraft(project.notes);
                      e.currentTarget.blur();
                    }
                  }}
                  className="ga-subtle-field h-7 flex-1 rounded-full px-3 text-[11px] outline-none transition-colors placeholder:text-[var(--ga-text-muted)] focus:border-[#68e78e]/65"
                />

                <button
                  type="button"
                  onClick={() => void handleRemoveClick()}
                  title={confirmRemove ? '再次点击移出列表（不会删除本地文件）' : '从项目列表中移出'}
                  className={`inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 text-[10.5px] font-medium transition-colors ${
                    confirmRemove
                      ? 'ga-danger-confirm'
                      : 'ga-subtle-field text-[var(--ga-text-sub)] hover:border-rose-400/45 hover:text-rose-400'
                  }`}
                >
                  <Trash2 className="h-3 w-3" />
                  {confirmRemove ? '确认移出（不删文件）' : '移出列表'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Column — Recessed Charcoal Card (`项目文件 · 快捷入口`) with Floor-Glow Pill */}
      <div className="ga-side-deck relative flex flex-col justify-between overflow-hidden rounded-[22px] p-4 lg:h-[276px]">
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold tracking-wider text-[var(--ga-text-sub)] uppercase">
              项目文件 · 快捷入口
            </span>
            <span className="font-mono text-[10.5px] text-[var(--ga-text-muted)]">
              {project.totalFileCount} 项
            </span>
          </div>

          <div className="ga-scroll mt-3 flex-1 space-y-1.5 overflow-y-auto pr-1">
            {previewFiles.map((filePath) => {
              const isMain = isSameRelativeFile(filePath, project.mainFile);
              const isTex = /\.tex$/i.test(filePath);
              return (
                <div
                  key={filePath}
                  className={`group flex items-center justify-between gap-2 rounded-[11px] border px-2.5 py-1.5 transition-colors ${
                    isMain
                      ? 'border-[#68e78e]/38 bg-[#68e78e]/12'
                      : 'ga-menu-item border-transparent bg-white/3 hover:border-[var(--ga-border-strong)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onOpenProject(project.id, filePath)}
                    title={`打开 ${filePath}`}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
                  >
                    <FileCode2
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isMain
                          ? 'ga-accent-text'
                          : isTex
                            ? 'text-[var(--ga-text-sub)]'
                            : 'text-[var(--ga-text-muted)]'
                      }`}
                    />
                    <span className="truncate font-mono text-[11px] text-[var(--ga-text)]">
                      {baseName(filePath)}
                    </span>
                  </button>

                  {isMain ? (
                    <span className="ga-tag-chip shrink-0 rounded-full px-2 py-0.5 text-[9.5px] font-medium">
                      主入口
                    </span>
                  ) : (
                    isTex && (
                      <button
                        type="button"
                        title="设为主入口 .tex"
                        onClick={(e) => {
                          e.stopPropagation();
                          void onUpdateMeta(project.id, { mainFile: filePath });
                        }}
                        className="ga-subtle-field hidden shrink-0 cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[9.5px] text-[var(--ga-text-sub)] transition-colors hover:border-[#68e78e]/55 hover:text-[var(--ga-text)] group-hover:inline-flex"
                      >
                        <Star className="h-2.5 w-2.5" />
                        设为主
                      </button>
                    )
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* ClauseOS iconic #68E78E Floor-Glow Pill + subtle bottom timeline tick marks */}
        <div className="relative mt-3 flex flex-col items-center pt-1">
          <button
            type="button"
            onClick={() => onOpenProject(project.id)}
            className="ga-floor-glow-btn relative z-10 inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full px-4 text-[11.5px] font-semibold"
          >
            {isCurrent ? '当前正在编辑' : '立即打开项目'}
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>

          {/* Subtle bottom timeline tick marks */}
          <div
            aria-hidden="true"
            className="mt-2.5 flex w-full items-center justify-between px-2 opacity-30"
          >
            {Array.from({ length: 13 }).map((_, idx) => (
              <span
                key={idx}
                className={`w-[1px] rounded-full bg-current ${
                  idx % 4 === 0 ? 'h-2' : 'h-1'
                }`}
              />
            ))}
          </div>
        </div>
      </div>
    </motion.div>
  );
}
