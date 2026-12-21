import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronDown,
  ChevronRight,
  FileCode2,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  Image as ImageIcon,
  Play,
  Sparkles,
} from 'lucide-react';
import type { FileNode, TemplateId, WorkspaceInfo } from '../../../shared/types';

interface WorkspaceSidebarProps {
  open: boolean;
  workspace: WorkspaceInfo | null;
  activeFile: string;
  onOpenFolder: () => void;
  onOpenFile: () => void;
  onSelectFile: (filePath: string) => void;
  onSetMainFile: (filePath: string) => void;
  onCreateFile: (name: string) => void;
  onApplyTemplate: (id: TemplateId) => void;
}

function FileIcon({ name }: { name: string }) {
  const lower = name.toLowerCase();
  if (lower.endsWith('.tex') || lower.endsWith('.ltx')) return <FileCode2 className="h-3.5 w-3.5 text-[var(--accent)]" />;
  if (/\.(png|jpg|jpeg|svg|pdf|webp)$/.test(lower)) return <ImageIcon className="h-3.5 w-3.5 text-[var(--accent-2)]" />;
  return <FileText className="h-3.5 w-3.5 text-[var(--text-muted)]" />;
}

function TreeNode({
  node,
  depth,
  activeFile,
  mainFile,
  onSelectFile,
  onSetMainFile,
}: {
  node: FileNode;
  depth: number;
  activeFile: string;
  mainFile: string;
  onSelectFile: (p: string) => void;
  onSetMainFile: (p: string) => void;
}) {
  const [expanded, setExpanded] = useState(true);
  const isActive = node.path.toLowerCase() === activeFile.toLowerCase();
  const isMain = node.path.toLowerCase() === mainFile.toLowerCase();
  const isTex = node.name.toLowerCase().endsWith('.tex');

  if (node.isDirectory) {
    return (
      <div>
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          className="flex w-full cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-left text-xs text-[var(--text-secondary)] transition hover:bg-[var(--glass-bg-pill-hover)]"
          style={{ paddingLeft: 8 + depth * 12 }}
        >
          {expanded ? <ChevronDown className="h-3 w-3 opacity-60" /> : <ChevronRight className="h-3 w-3 opacity-60" />}
          <Folder className="h-3.5 w-3.5 text-[var(--warning)]" />
          <span className="truncate">{node.name}</span>
        </button>
        {expanded &&
          node.children?.map((child) => (
            <TreeNode
              key={child.path}
              node={child}
              depth={depth + 1}
              activeFile={activeFile}
              mainFile={mainFile}
              onSelectFile={onSelectFile}
              onSetMainFile={onSetMainFile}
            />
          ))}
      </div>
    );
  }

  return (
    <div
      className={`group flex items-center justify-between rounded-lg pr-1.5 transition ${
        isActive
          ? 'bg-[var(--accent-soft)] text-[var(--text-primary)] border border-[var(--accent)]/40'
          : 'border border-transparent text-[var(--text-secondary)] hover:bg-[var(--glass-bg-pill-hover)]'
      }`}
    >
      <button
        type="button"
        onClick={() => onSelectFile(node.path)}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 py-1.5 text-left text-xs"
        style={{ paddingLeft: 12 + depth * 12 }}
      >
        <FileIcon name={node.name} />
        <span className="truncate">{node.name}</span>
        {isMain && (
          <span className="shrink-0 rounded-full bg-[var(--accent-soft)] px-1.5 py-0.2 text-[9px] font-semibold text-[var(--accent)]">
            主
          </span>
        )}
      </button>
      {isTex && !isMain && (
        <button
          type="button"
          onClick={() => onSetMainFile(node.path)}
          title="设为主编译入口文件"
          className="hidden cursor-pointer rounded p-1 text-[var(--text-muted)] hover:text-[var(--accent)] group-hover:flex"
        >
          <Play className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}

const TEMPLATES: { id: TemplateId; title: string; sub: string }[] = [
  { id: 'academic', title: '学术论文模板', sub: '摘要 / 公式 / 定理 / 表格' },
  { id: 'math-notes', title: '数学物理笔记', sub: '高密度公式与矩阵推导' },
  { id: 'chinese-xelatex', title: '中文排版示例', sub: 'xeCJK 中文混排' },
];

export function WorkspaceSidebar({
  open,
  workspace,
  activeFile,
  onOpenFolder,
  onOpenFile,
  onSelectFile,
  onSetMainFile,
  onCreateFile,
  onApplyTemplate,
}: WorkspaceSidebarProps) {
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');

  const submitCreate = () => {
    const trimmed = newName.trim();
    if (!trimmed) {
      setCreating(false);
      return;
    }
    const finalName = trimmed.includes('.') ? trimmed : `${trimmed}.tex`;
    onCreateFile(finalName);
    setNewName('');
    setCreating(false);
  };

  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.aside
          initial={{ width: 0, opacity: 0, x: -16 }}
          animate={{ width: 256, opacity: 1, x: 0 }}
          exit={{ width: 0, opacity: 0, x: -16 }}
          transition={{ type: 'spring', stiffness: 380, damping: 34 }}
          className="liquid-glass mr-2.5 flex h-full shrink-0 flex-col overflow-hidden rounded-[20px]"
        >
          <div className="flex h-11 shrink-0 items-center justify-between border-b border-[var(--divider)] px-3">
            <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
              {workspace?.name || '工作区'}
            </span>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => setCreating((v) => !v)}
                title="新建文件"
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-[var(--text-secondary)] transition hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)]"
              >
                <FilePlus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onOpenFolder}
                title="打开文件夹"
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-[var(--text-secondary)] transition hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)]"
              >
                <FolderOpen className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="flex gap-1.5 px-2.5 pt-2.5">
            <button
              type="button"
              onClick={onOpenFile}
              className="flex-1 cursor-pointer rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] py-1.5 text-[11px] font-medium text-[var(--text-secondary)] transition hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
            >
              打开文件
            </button>
            <button
              type="button"
              onClick={onOpenFolder}
              className="flex-1 cursor-pointer rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] py-1.5 text-[11px] font-medium text-[var(--text-secondary)] transition hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
            >
              打开项目
            </button>
          </div>

          {creating && (
            <div className="px-2.5 pt-2">
              <input
                autoFocus
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') submitCreate();
                  if (e.key === 'Escape') setCreating(false);
                }}
                onBlur={submitCreate}
                placeholder="section1.tex"
                className="font-mono-jb w-full rounded-lg border border-[var(--accent)] bg-[var(--glass-bg-editor)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] outline-none"
              />
            </div>
          )}

          {/* File Tree */}
          <div className="flex-1 overflow-y-auto px-2 py-2.5">
            <div className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              文件列表
            </div>
            {workspace?.files.map((node) => (
              <TreeNode
                key={node.path}
                node={node}
                depth={0}
                activeFile={activeFile}
                mainFile={workspace.mainFile}
                onSelectFile={onSelectFile}
                onSetMainFile={onSetMainFile}
              />
            ))}
          </div>

          {/* Starter Templates */}
          <div className="border-t border-[var(--divider)] p-2.5">
            <div className="mb-1.5 flex items-center gap-1.5 px-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              <Sparkles className="h-3 w-3 text-[var(--accent)]" />
              <span>内置模板</span>
            </div>
            <div className="space-y-1">
              {TEMPLATES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onApplyTemplate(t.id)}
                  className="w-full cursor-pointer rounded-xl border border-transparent px-2.5 py-1.5 text-left transition hover:border-[var(--glass-border)] hover:bg-[var(--glass-bg-pill-hover)]"
                >
                  <div className="text-xs font-medium text-[var(--text-primary)]">{t.title}</div>
                  <div className="text-[10px] text-[var(--text-muted)]">{t.sub}</div>
                </button>
              ))}
            </div>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
