import React, { useCallback, useRef } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  MoveHorizontal,
  Pin,
  Plus,
} from 'lucide-react';
import type { ProjectCompileStatus, ProjectRecord } from '../../../shared/types';

export interface GlassFolderCarouselProps {
  projects: ProjectRecord[];
  activeIndex: number;
  currentProjectId: string | null;
  onChangeIndex: (index: number) => void;
  onOpenProject: (projectId: string) => void;
  onImportFolder: () => void;
  formatRelativeTime: (ts: number) => string;
}

const STATUS_META: Record<
  ProjectCompileStatus,
  { label: string; dotCls: string; pillCls: string }
> = {
  success: {
    label: '编译通过',
    dotCls: 'bg-emerald-500',
    pillCls: 'bg-emerald-950/12 text-emerald-900 border-emerald-700/20',
  },
  warning: {
    label: '存在警告',
    dotCls: 'bg-amber-500',
    pillCls: 'bg-amber-500/15 text-amber-900 border-amber-700/25',
  },
  error: {
    label: '编译失败',
    dotCls: 'bg-rose-500',
    pillCls: 'bg-rose-500/15 text-rose-900 border-rose-700/25',
  },
  uncompiled: {
    label: '未编译',
    dotCls: 'bg-slate-400',
    pillCls: 'bg-slate-900/8 text-slate-700 border-slate-700/15',
  },
};

function shortSpineLabel(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length <= 10) return trimmed;
  return `${trimmed.slice(0, 9)}…`;
}

export function GlassFolderCarousel({
  projects,
  activeIndex,
  currentProjectId,
  onChangeIndex,
  onOpenProject,
  onImportFolder,
  formatRelativeTime,
}: GlassFolderCarouselProps) {
  const dragRef = useRef<{ startX: number; startIndex: number; dragging: boolean }>({
    startX: 0,
    startIndex: 0,
    dragging: false,
  });
  const wheelLockRef = useRef(0);

  const clampedIndex = projects.length > 0 ? Math.min(Math.max(activeIndex, 0), projects.length - 1) : 0;

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      if (projects.length <= 1) return;
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(delta) < 16) return;
      const now = performance.now();
      if (now - wheelLockRef.current < 130) return;
      wheelLockRef.current = now;
      const dir = delta > 0 ? 1 : -1;
      const next = Math.min(projects.length - 1, Math.max(0, clampedIndex + dir));
      if (next !== clampedIndex) onChangeIndex(next);
    },
    [projects.length, clampedIndex, onChangeIndex]
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if ((e.target as HTMLElement).closest('button')) return;
      dragRef.current = { startX: e.clientX, startIndex: clampedIndex, dragging: true };
    },
    [clampedIndex]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!dragRef.current.dragging || projects.length <= 1) return;
      const dx = e.clientX - dragRef.current.startX;
      const step = Math.round(-dx / 72);
      const next = Math.min(projects.length - 1, Math.max(0, dragRef.current.startIndex + step));
      if (next !== clampedIndex) onChangeIndex(next);
    },
    [projects.length, clampedIndex, onChangeIndex]
  );

  const endDrag = useCallback(() => {
    dragRef.current.dragging = false;
  }, []);

  const totalCount = projects.length;
  const activeProject = totalCount > 0 ? projects[clampedIndex] : null;
  const statusInfo = activeProject ? STATUS_META[activeProject.lastCompileStatus] : null;
  const isCurrent = activeProject ? activeProject.id === currentProjectId : false;

  // Tail "+ 导入项目" ghost slot sits one slot to the right of the last project
  const importSlotOffset = totalCount - clampedIndex;
  const importSlotVisible = Math.abs(importSlotOffset) <= 6;

  return (
    <div
      className="relative flex w-full select-none flex-col items-center justify-center"
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerLeave={endDrag}
      onPointerCancel={endDrag}
    >
      {/* Subtle circular scrub indicator sitting at the crest of the arc rail */}
      <div className="pointer-events-none relative z-20 mb-2 flex items-center justify-center">
        <div
          className="flex h-6 w-6 items-center justify-center rounded-full border border-[var(--ga-emerald-border)] bg-[var(--ga-emerald-soft)] text-[var(--ga-emerald-bright)]"
          style={{ boxShadow: '0 0 18px -4px var(--ga-emerald-glow)' }}
        >
          <MoveHorizontal className="h-3 w-3 opacity-85" />
        </div>
      </div>

      {/* 3D Perspective Stage */}
      <div
        className="relative flex h-[238px] w-full max-w-[1280px] items-center justify-center overflow-visible"
        style={{
          perspective: '1400px',
          perspectiveOrigin: '50% 48%',
        }}
      >
        <div
          className="relative h-[204px] w-full"
          style={{ transformStyle: 'preserve-3d' }}
        >
          {projects.map((project, idx) => {
            const offset = idx - clampedIndex;
            const absOffset = Math.abs(offset);
            if (absOffset > 6) return null;

            const isActive = offset === 0;
            const sign = offset === 0 ? 0 : offset > 0 ? 1 : -1;

            // Curved museum fan geometry inspired by luxury glass archive showcase
            const tx = isActive
              ? -18
              : sign * (108 + Math.min(absOffset - 1, 5) * 66) - Math.pow(absOffset, 1.35) * sign * 4;
            const tz = isActive ? 105 : 22 - absOffset * 38;
            const ry = isActive ? -14 : sign * (30 + Math.min(absOffset - 1, 5) * 4.5) * -1;
            const ty = isActive ? -6 : absOffset * 5;
            const scale = isActive ? 1.07 : Math.max(0.76, 0.94 - absOffset * 0.032);
            const opacity = isActive ? 1 : Math.max(0.28, 0.92 - absOffset * 0.13);
            const zIndex = isActive ? 40 : 30 - absOffset;

            const isProjectCurrent = project.id === currentProjectId;

            return (
              <motion.button
                key={project.id}
                type="button"
                aria-label={`选择项目 ${project.name}`}
                onClick={() => onChangeIndex(idx)}
                onDoubleClick={() => {
                  if (isActive) onOpenProject(project.id);
                }}
                initial={false}
                animate={{
                  x: tx,
                  y: ty,
                  z: tz,
                  rotateY: ry,
                  scale,
                  opacity,
                }}
                transition={{
                  type: 'spring',
                  stiffness: 290,
                  damping: 30,
                  mass: 0.78,
                }}
                style={{
                  zIndex,
                  left: '50%',
                  top: '50%',
                  marginLeft: -74,
                  marginTop: -96,
                  transformStyle: 'preserve-3d',
                }}
                className={`group absolute h-[192px] w-[148px] cursor-pointer rounded-[16px] text-left outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70 ${
                  isActive ? 'ga-folder-card-active' : 'ga-folder-card'
                }`}
              >
                {/* Authentic top-left glass folder tab notch */}
                <div
                  className={`absolute -top-[9px] left-[12px] h-[11px] w-[58px] rounded-t-[8px] border border-b-0 ${
                    isActive
                      ? 'border-emerald-200/75 bg-emerald-400/45'
                      : 'border-white/30 bg-white/16'
                  }`}
                />

                {/* Layered translucent inner paper sheets */}
                <div
                  className="ga-folder-sheet pointer-events-none absolute inset-x-[12px] top-[14px] bottom-[34px] rounded-[9px]"
                  style={{ transform: 'translateZ(-4px) rotate(-1.5deg)' }}
                />
                <div
                  className="ga-folder-sheet pointer-events-none absolute inset-x-[15px] top-[20px] bottom-[30px] rounded-[9px] opacity-80"
                  style={{ transform: 'translateZ(2px) rotate(0.8deg)' }}
                />

                {/* Hairline specular bevel highlight along left edge (folder thickness) */}
                <div
                  className={`pointer-events-none absolute inset-y-[10px] left-[1px] w-[2px] rounded-full ${
                    isActive ? 'bg-emerald-100/80' : 'bg-white/40'
                  }`}
                />

                {/* Top indicators: index + pin + missing warning */}
                <div className="relative z-10 flex items-center justify-between px-3 pt-3">
                  <span
                    className={`font-mono text-[10px] font-medium tracking-wider ${
                      isActive ? 'text-emerald-50/90' : 'text-[var(--ga-text-muted)]'
                    }`}
                  >
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <div className="flex items-center gap-1">
                    {!project.exists && (
                      <span
                        title="本地文件夹缺失"
                        className="flex h-4 w-4 items-center justify-center rounded-full bg-amber-500/90 text-amber-950 shadow-sm"
                      >
                        <AlertTriangle className="h-2.5 w-2.5" />
                      </span>
                    )}
                    {project.pinned && (
                      <span
                        title="已置顶"
                        className={`flex h-4 w-4 items-center justify-center rounded-full ${
                          isActive
                            ? 'bg-emerald-100/28 text-emerald-50'
                            : 'bg-emerald-500/22 text-emerald-300'
                        }`}
                      >
                        <Pin className="h-2.5 w-2.5" />
                      </span>
                    )}
                  </div>
                </div>

                {/* Vertical glass spine emblem for non-active fanned folders */}
                {!isActive && (
                  <div className="pointer-events-none absolute inset-x-3 bottom-9 flex flex-col gap-1.5 opacity-80">
                    <div className="h-[1px] w-8 bg-current opacity-20" />
                    <div className="h-[1px] w-12 bg-current opacity-15" />
                    <div className="h-[1px] w-6 bg-current opacity-15" />
                  </div>
                )}

                {/* Active subtle current-open badge */}
                {isActive && isProjectCurrent && (
                  <div className="relative z-10 mt-2 px-3">
                    <span className="inline-flex items-center rounded-full border border-emerald-100/45 bg-emerald-50/20 px-2 py-0.5 text-[10px] font-medium text-emerald-50">
                      当前打开
                    </span>
                  </div>
                )}

                {/* Bottom spine title & tex file count */}
                <div className="absolute inset-x-3 bottom-3 z-10 flex items-end justify-between gap-2">
                  <span
                    className={`truncate text-[11.5px] font-medium tracking-wide ${
                      isActive ? 'text-white drop-shadow-sm' : 'text-[var(--ga-text)]'
                    }`}
                  >
                    {shortSpineLabel(project.name)}
                  </span>
                  <span
                    className={`shrink-0 font-mono text-[10px] ${
                      isActive ? 'text-emerald-100/90' : 'text-[var(--ga-text-muted)]'
                    }`}
                  >
                    {project.texFileCount}
                  </span>
                </div>
              </motion.button>
            );
          })}

          {/* Tail frosted glass "+ 导入项目" slot to balance sparse fans */}
          {importSlotVisible && (
            <motion.button
              type="button"
              onClick={onImportFolder}
              initial={false}
              animate={{
                x:
                  importSlotOffset === 0
                    ? 0
                    : 108 + Math.min(Math.abs(importSlotOffset) - 1, 5) * 66,
                y: Math.max(0, importSlotOffset) * 5,
                z: 18 - Math.abs(importSlotOffset) * 38,
                rotateY: -(30 + Math.min(Math.abs(importSlotOffset) - 1, 5) * 4.5),
                scale: Math.max(0.76, 0.92 - Math.abs(importSlotOffset) * 0.03),
                opacity: Math.max(0.32, 0.78 - Math.abs(importSlotOffset) * 0.1),
              }}
              transition={{ type: 'spring', stiffness: 280, damping: 30, mass: 0.8 }}
              style={{
                zIndex: 20 - Math.abs(importSlotOffset),
                left: '50%',
                top: '50%',
                marginLeft: -72,
                marginTop: -92,
              }}
              className="ga-folder-import-slot absolute flex h-[184px] w-[144px] cursor-pointer flex-col items-center justify-center gap-2 rounded-[16px] text-[var(--ga-text-muted)] hover:text-[var(--ga-emerald-bright)]"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-full border border-current/30 bg-white/5">
                <Plus className="h-4.5 w-4.5" />
              </div>
              <span className="text-[11.5px] font-medium tracking-wide">导入项目</span>
            </motion.button>
          )}
        </div>

        {/* Floating Frosted Glass Callout Card anchored beside focused emerald folder */}
        {activeProject && statusInfo && (
          <motion.div
            key={activeProject.id}
            initial={{ opacity: 0, y: 10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="ga-folder-callout absolute left-[calc(50%+36px)] top-[calc(50%-58px)] z-50 w-[212px] rounded-[16px] p-3.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-[13.5px] font-semibold leading-tight tracking-tight">
                  {activeProject.name}
                </div>
                <div
                  className="mt-1 text-[10.5px] font-medium"
                  style={{ color: 'var(--ga-callout-muted)' }}
                >
                  {formatRelativeTime(activeProject.lastOpenedAt)}
                </div>
              </div>
              <button
                type="button"
                title={isCurrent ? '返回当前编辑' : '打开项目'}
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenProject(activeProject.id);
                }}
                className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-emerald-600 text-white shadow-sm transition-transform hover:scale-105 hover:bg-emerald-500 active:scale-95"
              >
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-3 flex items-end justify-between gap-2">
              <div className="flex items-baseline gap-1">
                <span className="font-mono text-[22px] font-semibold leading-none tracking-tight">
                  {activeProject.texFileCount}
                </span>
                <span
                  className="text-[10.5px] font-medium"
                  style={{ color: 'var(--ga-callout-muted)' }}
                >
                  .tex 文件
                </span>
              </div>

              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${statusInfo.pillCls}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${statusInfo.dotCls}`} />
                {activeProject.exists ? statusInfo.label : '路径缺失'}
              </span>
            </div>

            {isCurrent && (
              <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-emerald-600/14 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                当前正在编辑
              </div>
            )}
          </motion.div>
        )}
      </div>

      {/* Subtle carousel navigation pill */}
      {totalCount > 0 && (
        <div className="ga-capsule relative z-20 mt-1 inline-flex items-center gap-1 rounded-full px-1.5 py-1">
          <button
            type="button"
            aria-label="上一个项目"
            disabled={clampedIndex === 0}
            onClick={() => onChangeIndex(Math.max(0, clampedIndex - 1))}
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[var(--ga-text-sub)] transition-colors hover:bg-white/10 hover:text-[var(--ga-text)] disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-[52px] text-center font-mono text-[11px] text-[var(--ga-text-sub)]">
            {String(clampedIndex + 1).padStart(2, '0')} / {String(totalCount).padStart(2, '0')}
          </span>
          <button
            type="button"
            aria-label="下一个项目"
            disabled={clampedIndex >= totalCount - 1}
            onClick={() => onChangeIndex(Math.min(totalCount - 1, clampedIndex + 1))}
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[var(--ga-text-sub)] transition-colors hover:bg-white/10 hover:text-[var(--ga-text)] disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
