import React, { useCallback, useMemo, useRef } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  FileCode2,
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

const STATUS_META: Record<ProjectCompileStatus, { label: string; dotColor: string }> = {
  success: { label: '编译通过', dotColor: '#68e78e' },
  warning: { label: '存在警告', dotColor: '#fbbf24' },
  error: { label: '编译失败', dotColor: '#fb7185' },
  uncompiled: { label: '未编译', dotColor: '#94a3b8' },
};

function shortSpineLabel(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length <= 9) return trimmed;
  return `${trimmed.slice(0, 8)}…`;
}

type CarouselSlot =
  | { kind: 'project'; project: ProjectRecord; projectIndex: number; slotKey: string }
  | { kind: 'import'; slotKey: string }
  | { kind: 'ambient'; slotKey: string };

/**
 * Computes ClauseOS dense coverflow slot coordinates so the fanned acrylic glass
 * divider array always feels architecturally balanced, parting gently around the active folder.
 */
function computeFanTransform(offset: number, isActive: boolean) {
  const absOffset = Math.abs(offset);
  const sign = offset === 0 ? 0 : offset > 0 ? 1 : -1;

  if (isActive) {
    return {
      x: -24,
      y: -6,
      z: 118,
      rotateY: -16,
      scale: 1.07,
      opacity: 1,
      blur: 0,
      zIndex: 42,
    };
  }

  // Wider architectural parting gap around the focused folder, then tight dense packing
  const x = sign * (126 + Math.max(0, absOffset - 1) * 50) - sign * Math.pow(absOffset, 1.15) * 1.4;
  const y = Math.min(18, absOffset * 3.8);
  const z = 24 - absOffset * 34;
  const rotateY = -sign * Math.min(60, 44 + (absOffset - 1) * 3.6);
  const scale = Math.max(0.72, 0.94 - absOffset * 0.032);
  const opacity = Math.max(0.16, 0.92 - absOffset * 0.125);
  const blur = absOffset <= 1 ? 0 : Math.min(2.5, (absOffset - 1) * 0.55);
  const zIndex = 34 - absOffset;

  return { x, y, z, rotateY, scale, opacity, blur, zIndex };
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

  const totalCount = projects.length;
  const clampedIndex = totalCount > 0 ? Math.min(Math.max(activeIndex, 0), totalCount - 1) : 0;

  // Pad sparse lists with non-interactive atmospheric smoked-glass flank leaves
  // so the curved fan ALWAYS maintains ClauseOS's dense architectural silhouette.
  const { slots, activeSlotIndex } = useMemo(() => {
    const minLeftFlank = 5;
    const minRightFlank = 5;

    const realSlots: CarouselSlot[] = projects.map((project, idx) => ({
      kind: 'project',
      project,
      projectIndex: idx,
      slotKey: `proj-${project.id}`,
    }));

    const importSlot: CarouselSlot = { kind: 'import', slotKey: 'slot-import' };
    const rightAvailable = (totalCount - 1 - clampedIndex) + 1; // +1 for import slot
    const leftPadCount = Math.max(0, minLeftFlank - clampedIndex);
    const rightPadCount = Math.max(0, minRightFlank - rightAvailable);

    const leftAmbient: CarouselSlot[] = Array.from({ length: leftPadCount }, (_, i) => ({
      kind: 'ambient',
      slotKey: `amb-l-${i}`,
    }));
    const rightAmbient: CarouselSlot[] = Array.from({ length: rightPadCount }, (_, i) => ({
      kind: 'ambient',
      slotKey: `amb-r-${i}`,
    }));

    return {
      slots: [...leftAmbient, ...realSlots, importSlot, ...rightAmbient],
      activeSlotIndex: leftPadCount + clampedIndex,
    };
  }, [projects, totalCount, clampedIndex]);

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      if (totalCount <= 1) return;
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(delta) < 16) return;
      const now = performance.now();
      if (now - wheelLockRef.current < 125) return;
      wheelLockRef.current = now;
      const dir = delta > 0 ? 1 : -1;
      const next = Math.min(totalCount - 1, Math.max(0, clampedIndex + dir));
      if (next !== clampedIndex) onChangeIndex(next);
    },
    [totalCount, clampedIndex, onChangeIndex]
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
      if (!dragRef.current.dragging || totalCount <= 1) return;
      const dx = e.clientX - dragRef.current.startX;
      const step = Math.round(-dx / 64);
      const next = Math.min(totalCount - 1, Math.max(0, dragRef.current.startIndex + step));
      if (next !== clampedIndex) onChangeIndex(next);
    },
    [totalCount, clampedIndex, onChangeIndex]
  );

  const endDrag = useCallback(() => {
    dragRef.current.dragging = false;
  }, []);

  const activeProject = totalCount > 0 ? projects[clampedIndex] : null;
  const statusInfo = activeProject ? STATUS_META[activeProject.lastCompileStatus] : null;
  const isCurrent = activeProject ? activeProject.id === currentProjectId : false;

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
      {/* ClauseOS Curved Hairline SVG Arc Track & `< >` Apex Handle */}
      <div className="relative z-20 -mb-5 flex h-[54px] w-full max-w-[960px] items-start justify-center px-6">
        <svg
          aria-hidden="true"
          viewBox="0 0 920 76"
          fill="none"
          className="pointer-events-none absolute inset-x-0 top-0 h-[58px] w-full overflow-visible"
        >
          <defs>
            <linearGradient id="ga-arc-grad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#68e78e" stopOpacity="0" />
              <stop offset="22%" stopColor="#68e78e" stopOpacity="0.22" />
              <stop offset="50%" stopColor="#68e78e" stopOpacity="0.72" />
              <stop offset="78%" stopColor="#68e78e" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#68e78e" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d="M 40 68 Q 460 -22 880 68"
            stroke="url(#ga-arc-grad)"
            strokeWidth="1.25"
            strokeLinecap="round"
          />
          <path
            d="M 150 48 Q 460 -16 770 48"
            stroke="url(#ga-arc-grad)"
            strokeWidth="5"
            opacity="0.16"
            strokeLinecap="round"
          />
        </svg>

        {/* Centered glowing `< >` scrub apex pill */}
        <div
          className="relative z-10 mt-[10px] inline-flex h-7 items-center rounded-full border border-[var(--ga-emerald-border)] bg-[var(--ga-surface-strong)] px-1 text-[var(--ga-emerald-bright)]"
          style={{
            backdropFilter: 'blur(16px)',
            boxShadow:
              '0 0 22px -2px var(--ga-emerald-glow), inset 0 1px 0 rgba(235, 255, 242, 0.42)',
          }}
        >
          <button
            type="button"
            aria-label="上一个项目"
            disabled={clampedIndex === 0}
            onClick={() => onChangeIndex(Math.max(0, clampedIndex - 1))}
            className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-emerald-400/20 disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ChevronLeft className="h-3 w-3" />
          </button>
          <span className="min-w-[44px] text-center font-mono text-[10px] font-medium opacity-90">
            {totalCount > 0
              ? `${String(clampedIndex + 1).padStart(2, '0')}/${String(totalCount).padStart(2, '0')}`
              : '00/00'}
          </span>
          <button
            type="button"
            aria-label="下一个项目"
            disabled={clampedIndex >= totalCount - 1}
            onClick={() => onChangeIndex(Math.min(totalCount - 1, clampedIndex + 1))}
            className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-emerald-400/20 disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ChevronRight className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* 3D Perspective Coverflow Stage */}
      <div
        className="relative flex h-[252px] w-full max-w-[1320px] items-center justify-center overflow-visible"
        style={{
          perspective: '1380px',
          perspectiveOrigin: '50% 46%',
        }}
      >
        {/* Subtle Harmony-Green floor reflection ellipse under focused folder */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 bottom-[8px] h-[34px] w-[360px] -translate-x-1/2 rounded-full opacity-75 blur-xl"
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(104, 231, 142, 0.34) 0%, rgba(16, 185, 129, 0.14) 48%, transparent 78%)',
          }}
        />

        <div className="relative h-[212px] w-full" style={{ transformStyle: 'preserve-3d' }}>
          {slots.map((slot, slotIdx) => {
            const offset = slotIdx - activeSlotIndex;
            const absOffset = Math.abs(offset);
            if (absOffset > 7) return null;

            const isActive = slot.kind === 'project' && offset === 0;
            const t = computeFanTransform(offset, isActive);

            // Non-interactive atmospheric smoked-glass flank divider
            if (slot.kind === 'ambient') {
              return (
                <motion.div
                  key={slot.slotKey}
                  aria-hidden="true"
                  initial={false}
                  animate={{
                    x: t.x,
                    y: t.y,
                    z: t.z,
                    rotateY: t.rotateY,
                    scale: t.scale,
                    opacity: t.opacity * 0.62,
                    filter: `blur(${Math.max(0.4, t.blur)}px)`,
                  }}
                  transition={{ type: 'spring', stiffness: 250, damping: 32 }}
                  style={{
                    zIndex: t.zIndex,
                    left: '50%',
                    top: '50%',
                    marginLeft: -78,
                    marginTop: -102,
                  }}
                  className="ga-folder-backplate pointer-events-none absolute h-[204px] w-[156px] overflow-hidden rounded-[18px]"
                >
                  {/* Curved top-left tab hint */}
                  <div className="absolute -top-[8px] left-[12px] h-[10px] w-[58px] rounded-t-[8px] border border-b-0 border-white/24 bg-white/10" />
                  {/* Inner document silhouette */}
                  <div className="ga-folder-sheet absolute inset-x-[12px] top-[16px] bottom-[30px] rounded-[10px] opacity-45" />
                  {/* Front pocket hairline lip */}
                  <div className="absolute inset-x-0 bottom-0 h-[126px] rounded-b-[18px] border-t border-white/30 bg-gradient-to-b from-white/10 to-black/28" />
                </motion.div>
              );
            }

            // Clickable "+ 导入项目" frosted glass slot
            if (slot.kind === 'import') {
              return (
                <motion.button
                  key={slot.slotKey}
                  type="button"
                  onClick={onImportFolder}
                  initial={false}
                  animate={{
                    x: t.x,
                    y: t.y,
                    z: t.z,
                    rotateY: t.rotateY,
                    scale: t.scale,
                    opacity: Math.max(0.36, t.opacity),
                    filter: `blur(${Math.min(1.2, t.blur * 0.6)}px)`,
                  }}
                  transition={{ type: 'spring', stiffness: 280, damping: 30, mass: 0.78 }}
                  style={{
                    zIndex: t.zIndex,
                    left: '50%',
                    top: '50%',
                    marginLeft: -78,
                    marginTop: -102,
                  }}
                  className="ga-folder-import-slot absolute flex h-[204px] w-[156px] cursor-pointer flex-col items-center justify-center gap-2 rounded-[18px] text-[var(--ga-text-muted)] hover:text-[var(--ga-emerald-bright)]"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-full border border-current/35 bg-white/6">
                    <Plus className="h-4.5 w-4.5" />
                  </div>
                  <span className="text-[11.5px] font-medium tracking-wide">导入项目</span>
                </motion.button>
              );
            }

            // Real interactive two-layer acrylic glass folder
            const { project, projectIndex } = slot;
            const isProjectCurrent = project.id === currentProjectId;

            return (
              <motion.button
                key={slot.slotKey}
                type="button"
                aria-label={`选择项目 ${project.name}`}
                onClick={() => onChangeIndex(projectIndex)}
                onDoubleClick={() => {
                  if (isActive) onOpenProject(project.id);
                }}
                initial={false}
                animate={{
                  x: t.x,
                  y: t.y,
                  z: t.z,
                  rotateY: t.rotateY,
                  scale: t.scale,
                  opacity: t.opacity,
                  filter: `blur(${t.blur}px)`,
                }}
                transition={{
                  type: 'spring',
                  stiffness: 290,
                  damping: 30,
                  mass: 0.76,
                }}
                style={{
                  zIndex: t.zIndex,
                  left: '50%',
                  top: '50%',
                  marginLeft: -78,
                  marginTop: -102,
                  transformStyle: 'preserve-3d',
                }}
                className={`group absolute h-[204px] w-[156px] cursor-pointer rounded-[18px] text-left outline-none focus-visible:ring-2 focus-visible:ring-[#68e78e]/80 ${
                  isActive ? 'ga-folder-backplate-active' : 'ga-folder-backplate'
                }`}
              >
                {/* Layer 1: Curved backplate tab notch */}
                <div
                  className={`absolute -top-[10px] left-[12px] h-[12px] w-[62px] rounded-t-[9px] border border-b-0 ${
                    isActive
                      ? 'border-[#d8ffe4]/85 bg-[#68e78e]/50'
                      : 'border-white/36 bg-white/18'
                  }`}
                />

                {/* Top metadata row: index + pin + missing warning */}
                <div className="relative z-10 flex items-center justify-between px-3 pt-2.5">
                  <span
                    className={`font-mono text-[9.5px] font-medium tracking-wider ${
                      isActive ? 'text-[#e8ffef]/95' : 'text-[var(--ga-text-muted)]'
                    }`}
                  >
                    {String(projectIndex + 1).padStart(2, '0')}
                  </span>
                  <div className="flex items-center gap-1">
                    {!project.exists && (
                      <span
                        title="本地文件夹缺失"
                        className="flex h-4 w-4 items-center justify-center rounded-full bg-amber-400/95 text-amber-950 shadow-sm"
                      >
                        <AlertTriangle className="h-2.5 w-2.5" />
                      </span>
                    )}
                    {project.pinned && (
                      <span
                        title="已置顶"
                        className={`flex h-4 w-4 items-center justify-center rounded-full ${
                          isActive
                            ? 'bg-white/24 text-[#e8ffef]'
                            : 'bg-[#68e78e]/22 text-[var(--ga-emerald-bright)]'
                        }`}
                      >
                        <Pin className="h-2.5 w-2.5" />
                      </span>
                    )}
                  </div>
                </div>

                {/* Layer 2: 2–3 stacked translucent internal document pages with skeleton lines */}
                <div
                  className="ga-folder-sheet pointer-events-none absolute inset-x-[15px] top-[24px] h-[94px] rounded-[9px]"
                  style={{ transform: 'translateZ(-3px) rotate(-2.2deg)' }}
                />
                <div
                  className="ga-folder-sheet pointer-events-none absolute inset-x-[12px] top-[30px] h-[92px] rounded-[9px] px-2.5 pt-2.5"
                  style={{ transform: 'translateZ(2px) rotate(1.1deg)' }}
                >
                  <div className="h-[2px] w-12 rounded-full bg-white/40" />
                  <div className="mt-1.5 h-[1.5px] w-full rounded-full bg-white/25" />
                  <div className="mt-1.5 h-[1.5px] w-4/5 rounded-full bg-white/22" />
                  <div className="mt-1.5 h-[1.5px] w-3/5 rounded-full bg-white/18" />
                </div>

                {/* Layer 3: Scalloped / S-curved translucent front pocket flap (inline SVG) */}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-[126px] overflow-hidden rounded-b-[18px]">
                  <svg
                    viewBox="0 0 156 126"
                    preserveAspectRatio="none"
                    className="absolute inset-0 h-full w-full"
                  >
                    <defs>
                      <linearGradient
                        id={`ga-flap-${project.id}`}
                        x1="0%"
                        y1="0%"
                        x2="100%"
                        y2="100%"
                      >
                        {isActive ? (
                          <>
                            <stop offset="0%" stopColor="rgba(104, 231, 142, 0.44)" />
                            <stop offset="55%" stopColor="rgba(16, 158, 106, 0.56)" />
                            <stop offset="100%" stopColor="rgba(5, 46, 34, 0.84)" />
                          </>
                        ) : (
                          <>
                            <stop offset="0%" stopColor="rgba(232, 240, 248, 0.24)" />
                            <stop offset="52%" stopColor="rgba(162, 178, 196, 0.14)" />
                            <stop offset="100%" stopColor="rgba(12, 18, 26, 0.56)" />
                          </>
                        )}
                      </linearGradient>
                    </defs>
                    <path
                      d="M 0 16 C 28 16, 36 4, 62 4 L 140 4 C 150 4, 156 10, 156 20 L 156 126 L 0 126 Z"
                      fill={`url(#ga-flap-${project.id})`}
                    />
                    {/* Razor-sharp 1.5px specular top rim */}
                    <path
                      d="M 0 16 C 28 16, 36 4, 62 4 L 140 4 C 150 4, 156 10, 156 20"
                      fill="none"
                      stroke={
                        isActive ? 'rgba(232, 255, 240, 0.88)' : 'rgba(255, 255, 255, 0.54)'
                      }
                      strokeWidth="1.4"
                    />
                  </svg>

                  {/* Lower flap label & file-count icon badge */}
                  <div className="relative z-10 flex h-full flex-col justify-end px-3 pb-3">
                    {isActive && isProjectCurrent && (
                      <div className="mb-1.5">
                        <span className="inline-flex items-center rounded-full border border-white/40 bg-white/18 px-2 py-0.5 text-[9.5px] font-medium text-[#f4fff7]">
                          当前打开
                        </span>
                      </div>
                    )}
                    <div className="flex items-end justify-between gap-2">
                      <span
                        className={`truncate text-[11.5px] font-medium tracking-wide ${
                          isActive ? 'text-white drop-shadow-sm' : 'text-[var(--ga-text)]'
                        }`}
                      >
                        {shortSpineLabel(project.name)}
                      </span>
                      <span
                        className={`inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-0.5 font-mono text-[9.5px] ${
                          isActive
                            ? 'bg-black/22 text-[#dcffe6]'
                            : 'bg-black/18 text-[var(--ga-text-sub)]'
                        }`}
                      >
                        <FileCode2 className="h-2.5 w-2.5" />
                        {project.texFileCount}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Directional 1px bright left-edge thickness catch-light */}
                <div
                  className={`pointer-events-none absolute inset-y-[12px] left-[0.5px] w-[1.5px] rounded-full ${
                    isActive
                      ? 'bg-gradient-to-b from-white/90 via-[#baffce]/65 to-transparent'
                      : 'bg-gradient-to-b from-white/60 via-white/18 to-transparent'
                  }`}
                />
              </motion.button>
            );
          })}
        </div>

        {/* ClauseOS Subsurface Emerald Bleed Floating Preview Card */}
        {activeProject && statusInfo && (
          <motion.div
            key={activeProject.id}
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="ga-folder-callout absolute left-[calc(50%+30px)] top-[calc(50%-68px)] z-50 w-[224px] rounded-[20px] p-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-[14px] font-semibold leading-tight tracking-tight">
                  {activeProject.name}
                </div>
                <div
                  className="mt-1 text-[10.5px] font-medium"
                  style={{ color: 'var(--ga-callout-muted)' }}
                >
                  {formatRelativeTime(activeProject.lastOpenedAt)}
                  {isCurrent ? ' · 当前编辑' : ''}
                </div>
              </div>
              <button
                type="button"
                title={isCurrent ? '返回当前编辑' : '打开项目'}
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenProject(activeProject.id);
                }}
                className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#062417]/12 text-[#062417] transition-all hover:scale-105 hover:bg-[#062417] hover:text-[#68e78e] active:scale-95"
              >
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-5 flex items-end justify-between gap-2">
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono text-[32px] font-light leading-none tracking-tight">
                  {activeProject.texFileCount}
                </span>
                <span
                  className="text-[11px] font-medium"
                  style={{ color: 'var(--ga-callout-muted)' }}
                >
                  .tex
                </span>
              </div>

              {/* Signature ClauseOS vivid #68E78E radial status orb with tiny dark center dot */}
              <div className="flex items-center gap-1.5">
                <span
                  className="text-[10px] font-medium"
                  style={{ color: 'var(--ga-callout-muted)' }}
                >
                  {activeProject.exists ? statusInfo.label : '路径缺失'}
                </span>
                <span
                  title={activeProject.exists ? statusInfo.label : '本地路径缺失'}
                  className="ga-orb-glow flex h-6 w-6 items-center justify-center rounded-full"
                  style={
                    activeProject.exists && activeProject.lastCompileStatus === 'success'
                      ? undefined
                      : {
                          background: `radial-gradient(circle, ${
                            !activeProject.exists ? '#fbbf24' : statusInfo.dotColor
                          } 0%, ${
                            !activeProject.exists ? '#f59e0b66' : `${statusInfo.dotColor}55`
                          } 65%, transparent 100%)`,
                          boxShadow: `0 0 14px 1px ${
                            !activeProject.exists ? '#fbbf2466' : `${statusInfo.dotColor}66`
                          }`,
                        }
                  }
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: 'var(--ga-orb-core)' }}
                  />
                </span>
              </div>
            </div>
          </motion.div>
        )}
      </div>
    </div>
  );
}
