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
    dotCls: 'bg-emerald-500',
    badgeCls: 'ga-status-success',
  },
  warning: {
    label: '存在警告',
    dotCls: 'bg-amber-500',
    badgeCls: 'ga-status-warning',
  },
  error: {
    label: '编译失败',
    dotCls: 'bg-rose-500',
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

  useEffect(() => {
    setRenaming(false);
    setNameDraft(project.name);
    setNoteDraft(project.notes);
    setAddingTag(false);
    setTagDraft('');
    setConfirmRemove(false);
    setCopiedPath(false);
  }, [project.id]);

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
    if (!trimmed || trimmed === project.name) {
      setNameDraft(project.name);
      return;
    }
    await onUpdateMeta(project.id, { name: trimmed });
  };

  const commitNote = async () => {
    setNoteFocused(false);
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

  return (
    <motion.div
      key={project.id}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      className="mx-auto grid w-full max-w-[1180px] grid-cols-1 gap-4 px-5 pb-5 lg:grid-cols-[minmax(220px,1fr)_minmax(420px,1.72fr)_minmax(220px,1fr)] lg:items-end"
    >
      {/* Left Dimmed Glass Card: Key Info · Timeline */}
      <div className="ga-side-deck flex flex-col justify-between rounded-[20px] p-4 lg:h-[268px]">
        <div>
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold tracking-wider text-[var(--ga-text-sub)] uppercase">
              关键信息 · 时间轴
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-medium ${statusMeta.badgeCls}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotCls}`} />
              {statusMeta.label}
            </span>
          </div>

          <div className="mt-3.5 space-y-2.5 text-[12px]">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[var(--ga-text-muted)]">
                <Clock className="h-3.5 w-3.5" />
                最近打开
              </span>
              <span className="font-medium text-[var(--ga-text)]">
                {formatRelativeTime(project.lastOpenedAt)}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[var(--ga-text-muted)]">
                <Calendar className="h-3.5 w-3.5" />
                创建日期
              </span>
              <span className="font-mono text-[11px] text-[var(--ga-text-sub)]">
                {formatDateTime(project.createdAt).split(' ')[0]}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[var(--ga-text-muted)]">
                <FileCode2 className="h-3.5 w-3.5" />
                最近编译
              </span>
              <span className="font-mono text-[11px] text-[var(--ga-text-sub)]">
                {project.lastCompiledAt ? formatRelativeTime(project.lastCompiledAt) : '尚未编译'}
              </span>
            </div>
          </div>

          {/* Path strip */}
          <div className="ga-subtle-field mt-3.5 rounded-[12px] p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-medium text-[var(--ga-text-muted)]">本地路径</span>
              <button
                type="button"
                onClick={handleCopyPath}
                title="复制完整路径"
                className="inline-flex cursor-pointer items-center gap-1 text-[10px] text-[var(--ga-text-sub)] transition-colors hover:text-[var(--ga-emerald-bright)]"
              >
                {copiedPath ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-400" />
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

        {/* Bottom quick actions */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {!project.exists ? (
            <button
              type="button"
              onClick={() => void onRelocateProject(project.id)}
              className="inline-flex h-8 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full ga-status-warning px-3 text-[11.5px] font-medium transition-colors hover:brightness-110"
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

      {/* Center Emerald Layered Glass Dossier Stack */}
      <div className="relative pt-10">
        {/* 3 Perspective-Stacked Back Folder Sheets */}
        <div
          aria-hidden="true"
          className="ga-dossier-back-sheet pointer-events-none absolute inset-x-[10%] top-0 h-[72px] rounded-t-[18px]"
          style={{ transform: 'perspective(900px) rotateX(6deg) scale(0.92)' }}
        >
          <div className="absolute -top-[8px] left-[18px] h-[10px] w-[62px] rounded-t-[7px] border border-b-0 border-emerald-200/30 bg-emerald-300/15" />
        </div>
        <div
          aria-hidden="true"
          className="ga-dossier-back-sheet pointer-events-none absolute inset-x-[5%] top-[14px] h-[72px] rounded-t-[18px]"
          style={{ transform: 'perspective(900px) rotateX(4deg) scale(0.96)' }}
        >
          <div className="absolute -top-[8px] left-[22px] h-[10px] w-[68px] rounded-t-[7px] border border-b-0 border-emerald-200/35 bg-emerald-300/18" />
        </div>
        <div
          aria-hidden="true"
          className="ga-dossier-back-sheet pointer-events-none absolute inset-x-[2%] top-[28px] h-[64px] rounded-t-[18px]"
          style={{ transform: 'perspective(900px) rotateX(2deg) scale(0.985)' }}
        />

        {/* Front Emerald Glass Dossier Pocket */}
        <div className="ga-dossier-pocket relative z-10 rounded-[22px] px-5 pt-4 pb-4">
          {/* Authentic top-left folder tab notch */}
          <div className="pointer-events-none absolute -top-[10px] left-[20px] h-[12px] w-[86px] rounded-t-[9px] border border-b-0 border-emerald-200/55 bg-emerald-400/28" />

          {/* Header row: title + inline rename + pin + primary CTA */}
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
                  className="ga-subtle-field w-full max-w-[240px] rounded-lg border-emerald-400/55 px-2.5 py-1 text-[16px] font-semibold outline-none focus:border-emerald-400"
                />
              ) : (
                <button
                  type="button"
                  onDoubleClick={() => setRenaming(true)}
                  title="双击重命名项目"
                  className="truncate text-left text-[18px] font-semibold tracking-tight text-[var(--ga-text)]"
                >
                  {project.name}
                </button>
              )}

              {!renaming && (
                <button
                  type="button"
                  title="重命名项目"
                  onClick={() => setRenaming(true)}
                  className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--ga-text-sub)] transition-colors hover:bg-white/14 hover:text-[var(--ga-text)]"
                >
                  <Pencil className="h-3 w-3" />
                </button>
              )}

              <button
                type="button"
                title={project.pinned ? '取消置顶' : '置顶项目'}
                onClick={() => void onUpdateMeta(project.id, { pinned: !project.pinned })}
                className={`flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors ${
                  project.pinned
                    ? 'ga-tag-chip'
                    : 'text-[var(--ga-text-sub)] hover:bg-white/14 hover:text-[var(--ga-text)]'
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

          {/* Crisp specular horizontal divider line mirroring the reference glass bag seam */}
          <div className="my-3 h-[1px] w-full bg-gradient-to-r from-emerald-200/15 via-emerald-100/45 to-emerald-200/15" />

          {/* Highlighted main .tex file strip */}
          <button
            type="button"
            onClick={() => onOpenProject(project.id, project.mainFile)}
            className="ga-dossier-highlight-strip flex w-full cursor-pointer items-center justify-between gap-3 rounded-[13px] px-3.5 py-2.5 text-left transition-transform duration-150 hover:scale-[1.008] active:scale-[0.995]"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-emerald-500/22 ga-accent-text">
                <FileCode2 className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="truncate font-mono text-[12.5px] font-semibold text-[var(--ga-text)]">
                  {mainFileName}
                </div>
                <div className="truncate text-[10.5px] text-[var(--ga-text-sub)]">
                  主入口 · {project.texFileCount} 个 .tex · 共 {project.totalFileCount} 个文件
                </div>
              </div>
            </div>
            <span className="ga-tag-chip shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-medium">
              主入口
            </span>
          </button>

          {/* Interactive Tag Chips */}
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <Tag className="ga-accent-text mr-0.5 h-3 w-3 opacity-80" />
            {project.tags.map((tag) => (
              <span
                key={tag}
                className="ga-tag-chip inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium"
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
                  className="ga-subtle-field cursor-pointer rounded-full px-2 py-0.5 text-[10.5px] text-[var(--ga-text-sub)] transition-colors hover:border-emerald-400/50 hover:text-[var(--ga-text)]"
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
                className="ga-subtle-field h-5 w-20 rounded-full border-emerald-400/55 px-2 text-[10.5px] outline-none placeholder:text-[var(--ga-text-muted)]"
              />
            ) : (
              <button
                type="button"
                onClick={() => setAddingTag(true)}
                className="ga-accent-text inline-flex h-5 cursor-pointer items-center gap-0.5 rounded-full border border-dashed border-emerald-400/45 px-2 text-[10.5px] transition-colors hover:bg-emerald-500/12"
              >
                <Plus className="h-2.5 w-2.5" />
                标签
              </button>
            )}
          </div>

          {/* Inline note + safe remove footer */}
          <div className="mt-3 flex items-center gap-2">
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
              className="ga-subtle-field h-8 flex-1 rounded-full px-3.5 text-[11.5px] outline-none transition-colors placeholder:text-[var(--ga-text-muted)] focus:border-emerald-400/60"
            />

            <button
              type="button"
              onClick={() => void handleRemoveClick()}
              title={confirmRemove ? '再次点击移出列表（不会删除本地文件）' : '从项目列表中移出'}
              className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full px-3 text-[11px] font-medium transition-colors ${
                confirmRemove
                  ? 'ga-danger-confirm'
                  : 'ga-subtle-field text-[var(--ga-text-sub)] hover:border-rose-400/45 hover:text-rose-400'
              }`}
            >
              <Trash2 className="h-3 w-3" />
              {confirmRemove ? '确认移出（不删本地文件）' : '移出列表'}
            </button>
          </div>
        </div>
      </div>

      {/* Right Dimmed Glass Card: Project Files · Quick Entry */}
      <div className="ga-side-deck flex flex-col rounded-[20px] p-4 lg:h-[268px]">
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
                className={`group flex items-center justify-between gap-2 rounded-[11px] border px-2.5 py-2 transition-colors ${
                  isMain
                    ? 'border-emerald-400/35 bg-emerald-500/12'
                    : 'border-transparent bg-white/4 hover:border-[var(--ga-border-strong)] hover:bg-white/9'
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
                  <span className="truncate font-mono text-[11.5px] text-[var(--ga-text)]">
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
                      className="ga-subtle-field hidden shrink-0 cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[9.5px] text-[var(--ga-text-sub)] transition-colors hover:border-emerald-400/50 hover:text-[var(--ga-text)] group-hover:inline-flex"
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
    </motion.div>
  );
}
