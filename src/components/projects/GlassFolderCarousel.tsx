import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  ChevronRight,
  FileCode2,
  FileText,
  FolderPlus,
  Minimize2,
  Sparkles,
} from 'lucide-react';
import type {
  AppTheme,
  ProjectCompileStatus,
  ProjectPreviewData,
  ProjectRecord,
} from '../../../shared/types';
import { LatexPaperPreview } from './LatexPaperPreview';

export interface GlassFolderCarouselProps {
  projects: ProjectRecord[];
  previewId: string | null;
  currentProjectId: string | null;
  theme?: AppTheme;
  onPreviewChange: (projectId: string) => void;
  onOpenProject: (projectId: string, preferredFile?: string) => void;
  onImportFolder: () => void;
  formatRelativeTime: (ts: number) => string;
  expandedProjectId: string | null;
  onExpandProject: (projectId: string | null) => void;
  preview?: ProjectPreviewData | null;
  previewLoading?: boolean;
  previewViewMode?: 'pdf' | 'latex';
  onPreviewViewModeChange?: (mode: 'pdf' | 'latex') => void;
  onSelectPreviewFile?: (filePath: string) => void;
  onPreviewScreenOffsetChange?: (normX: number) => void;
}

interface Pt2 {
  x: number;
  y: number;
}

interface FolderSpring {
  a: number;
  v: number;
  shift: number;
}

// Unified logical coordinate system (matches drawer.html oblique side-view proportions)
const VB_W = 1360;
const VB_H = 448;
const PITCH_X = 82;
const BASE_W = 121;
const BASE_H = 200;
const BASE_D = 54;
const BASE_Y = 148;
const RAIL_Y = 356;

// Centered reading geometry for Stage 3 (unfolded dual-page folio, 278..1077 -> midpoint 677.5)
const SPINE_X = 564;
const LEFT_COVER_W = 286;
const RIGHT_PAGE_W = 508;
const READ_Y = 58;
const READ_H = 342;
const SPINE_GAP = 5;

const NEIGHBOR_LEFT_OFFSETS = [0, 26, 12, 4];
const NEIGHBOR_RIGHT_OFFSETS = [0, 36, 15, 5];

const STATUS_DOT: Record<ProjectCompileStatus, { label: string; color: string }> = {
  success: { label: '编译通过', color: '#68e78e' },
  warning: { label: '存在警告', color: '#fbbf24' },
  error: { label: '编译失败', color: '#fb7185' },
  uncompiled: { label: '未编译', color: '#94a3b8' },
};

const clamp = (x: number, l = 0, h = 1) => Math.min(h, Math.max(l, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => t * t * (3 - 2 * t);
const stage = (z: number, a: number, b: number) => ease(clamp((z - a) / (b - a)));
const numLabel = (i: number) => String(i + 1).padStart(2, '0');

function polyPoints(arr: Array<[number, number]>, pt: (s: number, t: number) => Pt2): string {
  return arr
    .map(([s, t]) => {
      const p = pt(s, t);
      return `${p.x.toFixed(2)},${p.y.toFixed(2)}`;
    })
    .join(' ');
}

function shortSpineName(name: string): string {
  const clean = name.trim();
  if (clean.length <= 9) return clean;
  return `${clean.slice(0, 8)}…`;
}

function baseName(filePath: string): string {
  const parts = filePath.split(/[\\/]/);
  return parts[parts.length - 1] || filePath;
}

export function GlassFolderCarousel({
  projects,
  previewId,
  currentProjectId,
  theme = 'dark',
  onPreviewChange,
  onOpenProject,
  onImportFolder,
  formatRelativeTime,
  expandedProjectId,
  onExpandProject,
  preview = null,
  previewLoading = false,
  previewViewMode = 'latex',
  onPreviewViewModeChange,
  onSelectPreviewFile,
  onPreviewScreenOffsetChange,
}: GlassFolderCarouselProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const [reducedMotion, setReducedMotion] = useState(false);
  const [pillVisible, setPillVisible] = useState(true);
  const [tick, setTick] = useState(0);

  // Refs for input priority, hysteresis, scroll accumulation & animation loop
  const springsRef = useRef<Map<string, FolderSpring>>(new Map());
  const pRef = useRef<number>(expandedProjectId ? 1 : 0);
  const scrollRef = useRef<number>(0);
  const targetScrollRef = useRef<number>(0);
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number>(0);
  const pillTimerRef = useRef<number | null>(null);

  // Remember which folder is physically unfolding/closing even as expandedProjectId flips null
  const animatingExpIdRef = useRef<string | null>(expandedProjectId);
  const expOriginRef = useRef<{ scroll: number; index: number } | null>(null);

  // Wheel accumulation + stationary pointer lock (exact prototype semantics)
  const wheelRemRef = useRef(0);
  const wheelWhenRef = useRef(0);
  const lockPtrRef = useRef<{ x: number; y: number } | null>(null);
  const lastPtrRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lastHitIdxRef = useRef<number>(-1);
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startScroll: number;
    moved: boolean;
  }>({ active: false, startX: 0, startScroll: 0, moved: false });
  const suppressClickRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const count = projects.length;
  const previewIdx = useMemo(() => {
    if (count === 0) return -1;
    if (previewId) {
      const idx = projects.findIndex((p) => p.id === previewId);
      if (idx >= 0) return idx;
    }
    return 0;
  }, [projects, count, previewId]);

  // Ensure every project has a persistent spring entry keyed by project.id
  useEffect(() => {
    const map = springsRef.current;
    const alive = new Set(projects.map((p) => p.id));
    for (const key of map.keys()) {
      if (!alive.has(key)) map.delete(key);
    }
    projects.forEach((p, idx) => {
      if (!map.has(p.id)) {
        map.set(p.id, { a: idx === previewIdx ? 1 : 0, v: 0, shift: 0 });
      }
    });
  }, [projects, previewIdx]);

  // Compute natural rail start: centered when sparse (<=13 projects), left-aligned when scrolling
  const { railStart, maxScroll } = useMemo(() => {
    if (count === 0) return { railStart: 88, maxScroll: 0 };
    const contentSpan = (count - 1) * PITCH_X + BASE_W + 78; // +78 gives right breathing room for +导入
    if (contentSpan <= VB_W - 140) {
      return {
        railStart: Math.round((VB_W - contentSpan) / 2) + 20,
        maxScroll: 0,
      };
    }
    return {
      railStart: 88,
      maxScroll: Math.max(0, contentSpan - (VB_W - 120)),
    };
  }, [count]);

  // Keep previewId smoothly scrolled inside safe horizontal margins (~15%..85%)
  const ensurePreviewInView = useCallback(
    (idx: number) => {
      if (idx < 0 || maxScroll <= 0) {
        targetScrollRef.current = 0;
        return;
      }
      const centerContentX = railStart + idx * PITCH_X + BASE_W * 0.4;
      const minScreen = VB_W * 0.16;
      const maxScreen = VB_W * 0.80;
      const currentScreenX = centerContentX - targetScrollRef.current;
      if (currentScreenX < minScreen) {
        targetScrollRef.current = clamp(centerContentX - minScreen, 0, maxScroll);
      } else if (currentScreenX > maxScreen) {
        targetScrollRef.current = clamp(centerContentX - maxScreen, 0, maxScroll);
      }
    },
    [railStart, maxScroll]
  );

  // Refs read inside RAF loop so RAF never goes stale
  const latestRef = useRef({
    projects,
    previewIdx,
    expandedProjectId,
    reducedMotion,
    railStart,
    maxScroll,
  });
  latestRef.current = {
    projects,
    previewIdx,
    expandedProjectId,
    reducedMotion,
    railStart,
    maxScroll,
  };

  const kickLoop = useCallback(() => {
    if (rafRef.current !== null) return;
    lastTsRef.current = performance.now();

    const step = (now: number) => {
      rafRef.current = null;
      const dt = clamp((now - lastTsRef.current) / 1000, 0.001, 0.035);
      lastTsRef.current = now;
      const {
        projects: projs,
        previewIdx: pIdx,
        expandedProjectId: expId,
        reducedMotion: reduced,
      } = latestRef.current;

      let moving = false;

      // Expand/collapse trajectory progress (0 -> 1 over 0.55s, exact reverse 1 -> 0)
      const targetP = expId ? 1 : 0;
      if (reduced) {
        pRef.current = targetP;
      } else if (pRef.current !== targetP) {
        pRef.current = clamp(pRef.current + (targetP > pRef.current ? 1 : -1) * (dt / 0.55));
        moving = true;
      }
      if (!expId && pRef.current <= 0.001) {
        animatingExpIdRef.current = null;
        expOriginRef.current = null;
      }

      // Smooth spring scrollOffset along the horizontal rail (locked while unfolding)
      if (!expId && pRef.current <= 0.001) {
        const sDelta = targetScrollRef.current - scrollRef.current;
        if (reduced || Math.abs(sDelta) < 0.35) {
          scrollRef.current = targetScrollRef.current;
        } else {
          scrollRef.current += sDelta * (1 - Math.exp(-dt * 14));
          moving = true;
        }
      }

      // 4-substep damped springs (k=470, c=36) + elastic neighbor parting (±29, ±13, ±4)
      const map = springsRef.current;
      const activeIdx = expId
        ? projs.findIndex((x) => x.id === expId)
        : animatingExpIdRef.current
          ? projs.findIndex((x) => x.id === animatingExpIdRef.current)
          : pIdx;

      for (let i = 0; i < projs.length; i++) {
        const pObj = projs[i];
        let s = map.get(pObj.id);
        if (!s) {
          s = { a: i === activeIdx ? 1 : 0, v: 0, shift: 0 };
          map.set(pObj.id, s);
        }
        const goal = i === activeIdx ? 1 : 0;
        const diff = activeIdx >= 0 ? i - activeIdx : 99;
        const absDiff = Math.abs(diff);
        const offset =
          activeIdx >= 0 && absDiff <= 3
            ? diff > 0
              ? NEIGHBOR_RIGHT_OFFSETS[absDiff]
              : -NEIGHBOR_LEFT_OFFSETS[absDiff]
            : 0;

        if (reduced) {
          s.a = goal;
          s.v = 0;
          s.shift = offset;
        } else {
          for (let j = 0; j < 4; j++) {
            s.v += ((goal - s.a) * 470 - 36 * s.v) * (dt / 4);
            s.a += s.v * (dt / 4);
          }
          s.shift += (offset - s.shift) * (1 - Math.exp(-dt * 19));
          if (Math.abs(goal - s.a) + Math.abs(s.v) + Math.abs(offset - s.shift) < 0.012) {
            s.a = goal;
            s.v = 0;
            s.shift = offset;
          } else {
            moving = true;
          }
        }
      }

      setTick((t) => t + 1);
      if (moving) {
        rafRef.current = requestAnimationFrame(step);
      }
    };

    rafRef.current = requestAnimationFrame(step);
  }, []);

  // Trigger animation loop whenever preview/expand/projects change
  useEffect(() => {
    if (expandedProjectId) {
      const idx = projects.findIndex((p) => p.id === expandedProjectId);
      if (idx >= 0) {
        if (animatingExpIdRef.current !== expandedProjectId) {
          animatingExpIdRef.current = expandedProjectId;
          expOriginRef.current = { scroll: scrollRef.current, index: idx };
        }
        ensurePreviewInView(idx);
      }
    } else if (previewIdx >= 0) {
      ensurePreviewInView(previewIdx);
    }
    kickLoop();
  }, [expandedProjectId, previewIdx, projects, ensurePreviewInView, kickLoop]);

  // Dwell timer (~90ms) before revealing the single lightweight floating pill
  useEffect(() => {
    if (expandedProjectId) {
      setPillVisible(false);
      return;
    }
    if (pillTimerRef.current !== null) window.clearTimeout(pillTimerRef.current);
    setPillVisible(false);
    pillTimerRef.current = window.setTimeout(() => {
      setPillVisible(true);
    }, reducedMotion ? 0 : 90);
    return () => {
      if (pillTimerRef.current !== null) window.clearTimeout(pillTimerRef.current);
    };
  }, [previewId, expandedProjectId, reducedMotion]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (pillTimerRef.current !== null) window.clearTimeout(pillTimerRef.current);
    };
  }, []);

  // Exposed imperative-like lock when parent keyboard ArrowLeft/ArrowRight moves previewId
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        lockPtrRef.current = { x: lastPtrRef.current.x, y: lastPtrRef.current.y };
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Map client pointer coordinates to static resting spine hit-zone (NO animated SVG listeners!)
  const hitIndexFromClient = useCallback(
    (clientX: number, clientY: number): number => {
      const svg = svgRef.current;
      if (!svg || count === 0) return -1;
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return -1;

      const x = ((clientX - rect.left) * VB_W) / rect.width;
      const y = ((clientY - rect.top) * VB_H) / rect.height;

      // Vertical bounds cover full lifted folder + bottom ticks
      if (y < 42 || y > VB_H - 8) return -1;
      const contentX = x + scrollRef.current;

      const minHitX = railStart - 34;
      const maxHitX = railStart + (count - 1) * PITCH_X + Math.max(PITCH_X, 64);
      if (contentX < minHitX || contentX > maxHitX) return -1;

      const raw = (contentX - (railStart - PITCH_X * 0.45)) / PITCH_X;
      let idx = clamp(Math.floor(raw), 0, count - 1);

      // ~8px boundary hysteresis prevents flickering right on a spine boundary
      if (lastHitIdxRef.current >= 0 && lastHitIdxRef.current < count && idx !== lastHitIdxRef.current) {
        const boundaryX =
          idx > lastHitIdxRef.current
            ? railStart + lastHitIdxRef.current * PITCH_X + PITCH_X * 0.55
            : railStart + lastHitIdxRef.current * PITCH_X - PITCH_X * 0.45;
        if (Math.abs(contentX - boundaryX) < 8) {
          idx = lastHitIdxRef.current;
        }
      }
      return idx;
    },
    [count, railStart]
  );

  const selectByIndex = useCallback(
    (idx: number) => {
      if (expandedProjectId || pRef.current > 0.01) return;
      const clamped = clamp(idx, 0, count - 1);
      const target = projects[clamped];
      if (!target) return;
      lastHitIdxRef.current = clamped;
      if (target.id !== previewId) {
        onPreviewChange(target.id);
      }
    },
    [expandedProjectId, count, projects, previewId, onPreviewChange]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      lastPtrRef.current = { x: e.clientX, y: e.clientY };

      // Drag-to-scroll on drawer rail when overflow exists
      if (dragRef.current.active && !expandedProjectId && pRef.current <= 0.01) {
        const dx = e.clientX - dragRef.current.startX;
        if (Math.abs(dx) > 6) {
          dragRef.current.moved = true;
          const rect = svgRef.current?.getBoundingClientRect();
          const scale = rect && rect.width > 0 ? VB_W / rect.width : 1;
          targetScrollRef.current = clamp(dragRef.current.startScroll - dx * scale, 0, maxScroll);
          kickLoop();
        }
        return;
      }

      if (expandedProjectId || pRef.current > 0.01) return;

      // Stationary pointer lock after wheel / keyboard navigation: unlock only after >= 7px real travel
      if (lockPtrRef.current) {
        const dist = Math.hypot(e.clientX - lockPtrRef.current.x, e.clientY - lockPtrRef.current.y);
        if (dist < 7) return;
        lockPtrRef.current = null;
      }

      const idx = hitIndexFromClient(e.clientX, e.clientY);
      if (idx >= 0 && idx !== previewIdx) {
        selectByIndex(idx);
      }
    },
    [expandedProjectId, maxScroll, kickLoop, hitIndexFromClient, previewIdx, selectByIndex]
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (expandedProjectId || pRef.current > 0.01) return;
      if ((e.target as HTMLElement).closest('button')) return;
      dragRef.current = {
        active: true,
        startX: e.clientX,
        startScroll: targetScrollRef.current,
        moved: false,
      };
    },
    [expandedProjectId]
  );

  const endDrag = useCallback(() => {
    if (dragRef.current.moved) {
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 40);
    }
    dragRef.current.active = false;
    dragRef.current.moved = false;
  }, []);

  // Wheel & trackpad accumulator (normalized deltaMode, 160ms idle reset, instant reversal, NO hard lock!)
  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      if (expandedProjectId || pRef.current > 0.01) return;
      if (count <= 1) return;
      e.preventDefault();

      const now = performance.now();
      if (now - wheelWhenRef.current > 160) wheelRemRef.current = 0;
      wheelWhenRef.current = now;

      lockPtrRef.current = { x: e.clientX, y: e.clientY };
      lastPtrRef.current = { x: e.clientX, y: e.clientY };

      const raw = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      const norm = raw * (e.deltaMode === 1 ? 30 : 1);

      // Instant reset when reversing scroll direction
      if (wheelRemRef.current !== 0 && Math.sign(norm) !== Math.sign(wheelRemRef.current)) {
        wheelRemRef.current = 0;
      }
      wheelRemRef.current += norm;

      if (Math.abs(wheelRemRef.current) >= 70) {
        const steps = Math.sign(wheelRemRef.current);
        wheelRemRef.current = 0;
        const nextIdx = clamp(previewIdx + steps, 0, count - 1);
        if (nextIdx !== previewIdx) {
          selectByIndex(nextIdx);
        }
      }
    },
    [expandedProjectId, count, previewIdx, selectByIndex]
  );

  // Single click expands CURRENT previewId if pointer-locked; otherwise hits folder & expands it!
  const handleStageClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (suppressClickRef.current) return;
      if ((e.target as HTMLElement).closest('button')) return;
      if ((e.target as HTMLElement).closest('.ga-folio-interactive')) return;

      // Clicking outside unfolded folio cleanly reverses back to drawer
      if (expandedProjectId) {
        onExpandProject(null);
        return;
      }
      if (pRef.current > 0.05) return;

      const isLocked =
        lockPtrRef.current !== null &&
        Math.hypot(e.clientX - lockPtrRef.current.x, e.clientY - lockPtrRef.current.y) < 7;

      if (isLocked && previewIdx >= 0 && projects[previewIdx]) {
        onExpandProject(projects[previewIdx].id);
        return;
      }

      const idx = hitIndexFromClient(e.clientX, e.clientY);
      if (idx < 0 || !projects[idx]) return;
      const target = projects[idx];
      if (target.id !== previewId) {
        onPreviewChange(target.id);
      }
      lockPtrRef.current = { x: e.clientX, y: e.clientY };
      onExpandProject(target.id);
    },
    [expandedProjectId, onExpandProject, previewIdx, projects, hitIndexFromClient, previewId, onPreviewChange]
  );

  // Notify parent of normalized preview screen X so ambient studio contact pool tracks smoothly
  useEffect(() => {
    if (!onPreviewScreenOffsetChange || previewIdx < 0) return;
    const screenX = railStart + previewIdx * PITCH_X - scrollRef.current + BASE_W * 0.4;
    onPreviewScreenOffsetChange((screenX / VB_W - 0.5) * 2);
  }, [previewIdx, railStart, onPreviewScreenOffsetChange, tick]);

  const isLight = theme === 'light';
  const p = pRef.current;
  const expId = expandedProjectId ?? animatingExpIdRef.current;
  const expIdx = expId ? projects.findIndex((x) => x.id === expId) : -1;
  const activeProject =
    (expId ? projects.find((x) => x.id === expId) : null) ??
    (previewIdx >= 0 ? projects[previewIdx] : null);
  const activeStatus = activeProject ? STATUS_DOT[activeProject.lastCompileStatus] : null;
  const isCurrent = activeProject ? activeProject.id === currentProjectId : false;

  const scrollX = scrollRef.current;

  // Physical left-to-right painter's order so every folder `i`'s right half tucks
  // cleanly BEHIND folder `i + 1`'s crisp left spine (every spine label stays unobstructed!).
  // During Stage 2 preview, `previewIdx` stays physically inside its true rail slot;
  // only once extracted clear of the slot (Stage 3: `expIdx >= 0 && p > 0.12`) does it move on top.
  const renderOrder = useMemo(() => {
    const floatOnTop = expIdx >= 0 && p > 0.12 ? expIdx : -1;
    const list: number[] = [];
    for (let i = 0; i < count; i++) {
      if (i === floatOnTop) continue;
      // Horizontal culling for 40+ projects (generous 240px buffer)
      const bx = railStart + i * PITCH_X - scrollX;
      if (p < 0.02 && (bx < -260 || bx > VB_W + 260)) continue;
      list.push(i);
    }
    if (floatOnTop >= 0 && floatOnTop < count) list.push(floatOnTop);
    return list;
  }, [count, expIdx, railStart, scrollX, p]);

  // Empty decorative graduation tick count when few projects (clearly NOT interactive folders!)
  const decorativeTickCount = count < 12 ? 12 : count;

  // Current unfolded folder's final cover swing factor for pixel-aligned real DOM hand-off
  const fFinal = expIdx >= 0 ? stage(p, 0.42, 1.0) : 0;
  const domHandOffOpacity = fFinal > 0.72 ? stage(fFinal, 0.72, 1) : 0;

  // Pill screen coordinate tracking the active preview folder
  let pillX = VB_W / 2;
  let pillY = 44;
  if (previewIdx >= 0 && projects[previewIdx]) {
    const sp = springsRef.current.get(projects[previewIdx].id);
    const a = clamp(sp?.a ?? 1, 0, 1.05);
    const fx = railStart + previewIdx * PITCH_X - scrollX + (sp?.shift ?? 0) - 12 * a;
    const fy = BASE_Y - 48 * a;
    const fd = BASE_D + 6 * a;
    pillX = clamp(fx + 56, 128, VB_W - 128);
    pillY = Math.max(12, fy - fd - 42);
  }

  const previewFilesList = preview?.texFiles?.length
    ? preview.texFiles
    : activeProject?.previewFiles?.filter((f) => /\.tex$/i.test(f)) ?? [];

  const importTailX = railStart + Math.max(0, count - 1) * PITCH_X + BASE_W + 62 - scrollX;
  const showTailImport = !expandedProjectId && p < 0.05 && importTailX < VB_W - 84;

  return (
    <div
      ref={stageRef}
      onPointerMove={handlePointerMove}
      onPointerDown={handlePointerDown}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onPointerLeave={endDrag}
      onWheel={handleWheel}
      onClick={handleStageClick}
      className="relative flex w-full select-none flex-col items-center justify-center px-3"
    >
      <div className="relative w-full max-w-[1360px]">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${VB_W} ${VB_H}`}
          className="block h-auto w-full overflow-visible"
          role="img"
          aria-label="PrismTeX 侧视物理文件抽屉"
        >
          <defs>
            {/* Resting silver-gray frosted glass gradient (dark) / pearl frosted (light) — crisper opacity for clean physical occlusion */}
            <linearGradient id="ga-dr-back" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={isLight ? '#f8fafc' : 'rgba(130,142,154,0.92)'} />
              <stop offset="48%" stopColor={isLight ? '#dce5ef' : 'rgba(54,64,76,0.94)'} />
              <stop offset="100%" stopColor={isLight ? '#bac9d9' : 'rgba(18,24,31,0.97)'} />
            </linearGradient>

            <linearGradient id="ga-dr-active" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={isLight ? '#86f2a6' : '#a2f5bc'} />
              <stop offset="48%" stopColor={isLight ? '#22c55e' : '#26ae6f'} />
              <stop offset="100%" stopColor={isLight ? '#065f46' : '#07523a'} />
            </linearGradient>

            <linearGradient id="ga-dr-cover-swing" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor={isLight ? '#a7f3c2' : '#69d497'} />
              <stop offset="58%" stopColor={isLight ? '#16a34a' : '#155d47'} />
              <stop offset="100%" stopColor={isLight ? '#064e3b' : '#10372d'} />
            </linearGradient>

            <linearGradient id="ga-dr-flap-rest" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={isLight ? 'rgba(255,255,255,0.90)' : 'rgba(104,114,126,0.82)'} />
              <stop offset="55%" stopColor={isLight ? 'rgba(222,232,244,0.94)' : 'rgba(42,50,60,0.95)'} />
              <stop offset="100%" stopColor={isLight ? 'rgba(198,212,226,0.97)' : 'rgba(20,26,34,0.98)'} />
            </linearGradient>

            <linearGradient id="ga-dr-flap-act" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={isLight ? 'rgba(134,242,166,0.94)' : 'rgba(119,230,170,0.92)'} />
              <stop offset="60%" stopColor={isLight ? 'rgba(22,163,74,0.96)' : 'rgba(23,133,99,0.96)'} />
              <stop offset="100%" stopColor={isLight ? 'rgba(6,78,59,0.98)' : 'rgba(16,55,45,0.98)'} />
            </linearGradient>

            <linearGradient id="ga-dr-rail" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor={isLight ? '#cbd5e1' : '#253039'} />
              <stop offset="100%" stopColor={isLight ? '#94a3b8' : '#0c1013'} />
            </linearGradient>

            <radialGradient id="ga-dr-shadow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor={isLight ? 'rgba(15,23,42,0.20)' : 'rgba(0,0,0,0.78)'} />
              <stop offset="100%" stopColor="rgba(0,0,0,0)" />
            </radialGradient>

            <radialGradient id="ga-dr-green-bounce" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="rgba(92,245,162,0.34)" />
              <stop offset="100%" stopColor="rgba(92,245,162,0)" />
            </radialGradient>

            <clipPath id="ga-dr-rail-clip">
              <rect x="0" y="0" width={VB_W} height={VB_H} />
            </clipPath>
          </defs>

          {/* Thin metallic/glass drawer rail */}
          <rect
            x={42}
            y={RAIL_Y}
            width={VB_W - 84}
            height={2.5}
            rx={1.2}
            fill={isLight ? 'rgba(15,23,42,0.18)' : 'rgba(99,116,126,0.42)'}
          />
          <rect
            x={42}
            y={RAIL_Y + 5}
            width={VB_W - 84}
            height={13}
            rx={5}
            fill="url(#ga-dr-rail)"
          />

          {/* Subtle muted empty-rail graduation ticks when project count is small */}
          {count < 12 &&
            Array.from({ length: decorativeTickCount }).map((_, ti) => {
              const tx = 88 + ti * PITCH_X;
              if (tx > VB_W - 88) return null;
              return (
                <line
                  key={`deco-${ti}`}
                  x1={tx}
                  y1={RAIL_Y + 26}
                  x2={tx}
                  y2={RAIL_Y + 31}
                  stroke={isLight ? 'rgba(15,23,42,0.10)' : 'rgba(255,255,255,0.09)'}
                  strokeWidth="1"
                />
              );
            })}

          {/* Physical parallel side-view folders sorted back-to-front */}
          <g clipPath="url(#ga-dr-rail-clip)">
            {renderOrder.map((i) => {
              const proj = projects[i];
              const sp = springsRef.current.get(proj.id) ?? { a: 0, v: 0, shift: 0 };
              const a = clamp(sp.a, 0, 1.05);
              const isExp = i === expIdx;
              const u = isExp ? stage(p, 0, 0.71) : 0;
              const f = isExp ? stage(p, 0.42, 1.0) : 0;

              let x = railStart + i * PITCH_X - scrollX + sp.shift - 12 * a;
              let y = BASE_Y - 48 * a;
              let w = BASE_W + 32 * a;
              let h = BASE_H + 8 * a;
              let d = BASE_D + 6 * a;
              let folderOpacity = 1;

              // Non-selected folders compress cleanly outward to left/right flanks while one unfolds
              if (expIdx >= 0 && !isExp) {
                const t = stage(p, 0, 0.72);
                const leftCount = Math.max(1, expIdx);
                const rightIdx = i - expIdx - 1;
                const wingLeft = 36 + (i / leftCount) * Math.min(185, expIdx * 19);
                const wingRight = VB_W - 246 + Math.min(190, rightIdx * 19);
                x = mix(x, i < expIdx ? wingLeft : wingRight, t);
                y += 17 * t;
                folderOpacity = 1 - 0.76 * t;
              }

              // Unfolding folder continues smoothly along its OWN origin arc into the center reading pose
              if (isExp && u > 0) {
                // Short smooth arc lift during transit
                const arcLift = Math.sin(u * Math.PI) * -22;
                x = mix(x, SPINE_X, u);
                y = mix(y, READ_Y, u) + arcLift;
                w = mix(w, RIGHT_PAGE_W, u);
                h = mix(h, READ_H, u);
                d *= 1 - u;
              }

              const pt = (s: number, t: number): Pt2 => ({
                x: x + s * w,
                y: y + t * h - s * d,
              });

              const isProjCurrent = proj.id === currentProjectId;

              // Swinging cover vertices hinged on vertical spine `x`
              const cA: Pt2 = { x, y: y + 0.37 * h * (1 - f) };
              const cB: Pt2 = {
                x: x + w * (1 - f) - LEFT_COVER_W * f,
                y: y - d + 0.27 * h * (1 - f),
              };
              const cC: Pt2 = { x: cB.x, y: y + h - d };
              const cD: Pt2 = { x, y: y + h };

              const isActiveVisual = a > 0.38 || isExp;

              return (
                <g
                  key={proj.id}
                  data-project-id={proj.id}
                  data-folder-index={i}
                  data-preview={i === previewIdx ? 'true' : 'false'}
                  style={{ opacity: folderOpacity }}
                >
                  {/* Contact shadow grounded on rail */}
                  <ellipse
                    cx={x + 48}
                    cy={y + h + 6}
                    rx={isExp ? mix(102, 220, u) : 96}
                    ry={13}
                    fill="url(#ga-dr-shadow)"
                    opacity={isExp ? 0.55 : 0.85}
                  />

                  {/* Localized emerald floor contact bounce only under active/lifted folder */}
                  {a > 0.02 && (
                    <ellipse
                      cx={x + 44}
                      cy={y + h + 13}
                      rx={116}
                      ry={22}
                      fill="url(#ga-dr-green-bounce)"
                      opacity={a * 0.92}
                    />
                  )}

                  {/* Backplate with top-left tab notch */}
                  <polygon
                    points={polyPoints(
                      [
                        [0, 0],
                        [0.13, 0],
                        [0.16, -0.06],
                        [0.46, -0.06],
                        [0.5, 0],
                        [1, 0],
                        [1, 1],
                        [0, 1],
                      ],
                      pt
                    )}
                    fill="url(#ga-dr-back)"
                    stroke={isLight ? 'rgba(255,255,255,0.92)' : 'rgba(218,229,243,0.62)'}
                    strokeWidth={1.1}
                  />

                  {/* Active emerald glass backplate crossfade */}
                  {a > 0.01 && (
                    <polygon
                      points={polyPoints(
                        [
                          [0, 0],
                          [0.13, 0],
                          [0.16, -0.06],
                          [0.46, -0.06],
                          [0.5, 0],
                          [1, 0],
                          [1, 1],
                          [0, 1],
                        ],
                        pt
                      )}
                      fill="url(#ga-dr-active)"
                      stroke="#b5ffce"
                      strokeWidth={1.35}
                      opacity={clamp(a)}
                    />
                  )}

                  {/* Internal translucent paper sheets (fade out cleanly as it becomes flat reading page) */}
                  {u < 0.99 && (
                    <g opacity={1 - u}>
                      {[0, 1].map((j) => {
                        const k = 0.07 + j * 0.05;
                        const liftPaper = a * (j === 1 ? -0.028 : -0.012);
                        return (
                          <polygon
                            key={j}
                            points={polyPoints(
                              [
                                [k, k + liftPaper],
                                [0.94 - j * 0.04, k + liftPaper],
                                [0.94 - j * 0.04, 0.78],
                                [k, 0.78],
                              ],
                              pt
                            )}
                            fill={
                              isLight
                                ? 'rgba(255,255,255,0.72)'
                                : 'rgba(225,238,246,0.26)'
                            }
                            stroke={
                              isLight
                                ? 'rgba(255,255,255,0.95)'
                                : 'rgba(243,249,255,0.58)'
                            }
                            strokeWidth="0.7"
                          />
                        );
                      })}
                      {[0, 1, 2, 3, 4].map((j) => {
                        const k = 0.2 + j * 0.039;
                        return (
                          <polygon
                            key={j}
                            points={polyPoints(
                              [
                                [0.2, k],
                                [j === 4 ? 0.54 : 0.76, k],
                                [j === 4 ? 0.54 : 0.76, k + 0.009],
                                [0.2, k + 0.009],
                              ],
                              pt
                            )}
                            fill={
                              isLight
                                ? 'rgba(30,41,59,0.20)'
                                : 'rgba(255,255,255,0.44)'
                            }
                          />
                        );
                      })}
                    </g>
                  )}

                  {/* Right clean white paper page unveiled behind the swinging emerald cover */}
                  {f > 0.02 && (
                    <rect
                      x={x + SPINE_GAP}
                      y={y}
                      width={Math.max(0, w - SPINE_GAP)}
                      height={h}
                      rx={3}
                      fill="#f6f8f7"
                      stroke="rgba(226,255,238,0.65)"
                      strokeWidth="1"
                      opacity={clamp(f * 1.4)}
                    />
                  )}

                  {/* Scalloped front pocket flap -> swings leftward around vertical spine axis (`f: 0 -> 1`) */}
                  {f < 0.01 ? (
                    <polygon
                      points={polyPoints(
                        [
                          [0, 0.37],
                          [0.41, 0.37],
                          [0.54, 0.27],
                          [1, 0.27],
                          [1, 1],
                          [0, 1],
                        ],
                        pt
                      )}
                      fill={isActiveVisual ? 'url(#ga-dr-flap-act)' : 'url(#ga-dr-flap-rest)'}
                      stroke={
                        isActiveVisual
                          ? 'rgba(218,255,232,0.88)'
                          : isLight
                            ? 'rgba(255,255,255,0.92)'
                            : 'rgba(225,248,255,0.52)'
                      }
                      strokeWidth="1"
                    />
                  ) : (
                    <polygon
                      points={`${cA.x.toFixed(2)},${cA.y.toFixed(2)} ${cB.x.toFixed(2)},${cB.y.toFixed(2)} ${cC.x.toFixed(2)},${cC.y.toFixed(2)} ${cD.x.toFixed(2)},${cD.y.toFixed(2)}`}
                      fill="url(#ga-dr-cover-swing)"
                      stroke="#a2ffcc"
                      strokeWidth="1.2"
                    />
                  )}

                  {/* Physical vertical glass spine (`~7px`) anchoring the hinge */}
                  <rect
                    x={x - 3.5}
                    y={y}
                    width={7}
                    height={h}
                    rx={3}
                    fill={isActiveVisual ? '#c6ffdb' : isLight ? '#ffffff' : '#d2dbe3'}
                  />
                  <rect
                    x={x - 1.75}
                    y={y + 3}
                    width={3.5}
                    height={Math.max(4, h - 5)}
                    rx={1}
                    fill={isActiveVisual ? '#39b477' : isLight ? '#94a3b8' : '#81909e'}
                  />

                  {/* Low-key spine dot for currently open project in editor */}
                  {isProjCurrent && u < 0.8 && (
                    <circle
                      cx={x}
                      cy={y + 14}
                      r={2.2}
                      fill={isActiveVisual ? '#042217' : '#68e78e'}
                    />
                  )}

                  {/* Amber warning dot if local folder is missing */}
                  {!proj.exists && u < 0.8 && (
                    <circle cx={x} cy={y + 24} r={2.6} fill="#f59e0b" />
                  )}

                  {/* Rotated vertical spine label (`01 / 项目名`) */}
                  {u < 0.82 && (
                    <g
                      opacity={1 - u}
                      transform={`translate(${x + 14}, ${y + h - 13}) rotate(-90)`}
                    >
                      <text
                        x={0}
                        y={8}
                        fill={
                          isLight && !isActiveVisual
                            ? 'rgba(15,23,42,0.78)'
                            : 'rgba(241,246,255,0.88)'
                        }
                        fontSize="12"
                        fontFamily="Inter, Microsoft YaHei, sans-serif"
                        fontWeight={isActiveVisual ? 600 : 400}
                      >
                        {`${numLabel(i)}  /  ${shortSpineName(proj.name)}`}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </g>

          {/* Bottom monospace index tick marks strictly aligned to real projects */}
          <g clipPath="url(#ga-dr-rail-clip)">
            {projects.map((proj, i) => {
              const tx = railStart + i * PITCH_X - scrollX;
              if (tx < -40 || tx > VB_W + 40) return null;
              const isSelTick = i === (expIdx >= 0 ? expIdx : previewIdx);
              return (
                <g key={`tick-${proj.id}`}>
                  <line
                    x1={tx}
                    y1={RAIL_Y + 26}
                    x2={tx}
                    y2={RAIL_Y + (isSelTick ? 42 : 33)}
                    stroke={
                      isSelTick
                        ? isLight
                          ? '#059669'
                          : '#92fdb9'
                        : isLight
                          ? 'rgba(15,23,42,0.28)'
                          : '#657179'
                    }
                    strokeWidth={isSelTick ? 1.8 : 1.1}
                  />
                  <text
                    x={tx}
                    y={RAIL_Y + 59}
                    textAnchor="middle"
                    fontSize="12"
                    fontFamily="JetBrains Mono, Consolas, monospace"
                    fontWeight={isSelTick ? 600 : 400}
                    fill={
                      isSelTick
                        ? isLight
                          ? '#047857'
                          : '#9cf9c1'
                        : isLight
                          ? 'rgba(15,23,42,0.48)'
                          : '#78868d'
                    }
                  >
                    {numLabel(i)}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>

        {/* Distinct tail "+ 导入" button (clearly differentiated from real folders!) */}
        {showTailImport && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onImportFolder();
            }}
            style={{
              left: `${(importTailX / VB_W) * 100}%`,
              top: `${((BASE_Y + 46) / VB_H) * 100}%`,
            }}
            className="ga-drawer-import-btn absolute z-10 flex h-[96px] w-[54px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[12px] text-[10px] font-medium"
          >
            <FolderPlus className="h-4 w-4" />
            <span>导入</span>
          </button>
        )}

        {/* Single lightweight floating tag pill (pointer-events: none, ~90ms dwell fade-in) */}
        {!expandedProjectId && p < 0.08 && activeProject && activeStatus && pillVisible && (
          <div
            style={{
              left: `${(pillX / VB_W) * 100}%`,
              top: `${(pillY / VB_H) * 100}%`,
              transform: 'translate(-50%, 0)',
            }}
            className="ga-drawer-pill pointer-events-none absolute z-30 inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[11.5px] font-medium whitespace-nowrap"
          >
            <span className="font-mono text-[10.5px] opacity-75">
              {numLabel(previewIdx)}
            </span>
            <span className="max-w-[180px] truncate">{activeProject.name}</span>
            <span className="opacity-40">·</span>
            <span className="font-mono text-[10.5px] opacity-85">
              {activeProject.texFileCount} .tex
            </span>
            <span
              className="h-2 w-2 rounded-full"
              style={{
                backgroundColor: activeProject.exists ? activeStatus.color : '#f59e0b',
              }}
            />
          </div>
        )}

        {/* Pixel-aligned Real Interactive DOM Hand-Off (opacity fades in strictly at f >= 0.72, ZERO scaleX!) */}
        {expIdx >= 0 && activeProject && activeStatus && domHandOffOpacity > 0.01 && (
          <div
            style={{ opacity: domHandOffOpacity }}
            className="ga-folio-interactive pointer-events-none absolute inset-0 z-40"
          >
            {/* Left Cover Leaf (exact match to SVG swung cover quad) */}
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                left: `${((SPINE_X - LEFT_COVER_W) / VB_W) * 100}%`,
                top: `${(READ_Y / VB_H) * 100}%`,
                width: `${(LEFT_COVER_W / VB_W) * 100}%`,
                height: `${(READ_H / VB_H) * 100}%`,
              }}
              className="ga-folio-cover-leaf pointer-events-auto absolute flex min-h-0 flex-col justify-between overflow-hidden rounded-l-[6px] p-4"
            >
              <div className="flex min-h-0 flex-1 flex-col">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono text-[10px] tracking-[0.14em] opacity-75">
                      {`PROJECT  /  ${numLabel(expIdx)}`}
                    </div>
                    <div className="mt-1 truncate text-[16px] font-semibold leading-tight tracking-tight">
                      {activeProject.name}
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 text-[10px] opacity-85">
                      <span
                        className="inline-block h-1.5 w-1.5 rounded-full"
                        style={{
                          backgroundColor: activeProject.exists ? activeStatus.color : '#f59e0b',
                        }}
                      />
                      <span>{activeProject.exists ? activeStatus.label : '路径缺失'}</span>
                      <span>·</span>
                      <span>{formatRelativeTime(activeProject.lastOpenedAt)}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    title="收起文件夹 (Esc)"
                    onClick={() => onExpandProject(null)}
                    className="ga-folio-chip flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full"
                  >
                    <Minimize2 className="h-3 w-3" />
                  </button>
                </div>

                {!activeProject.exists && (
                  <div className="mt-2 inline-flex items-center gap-1 rounded-[8px] bg-amber-500/20 px-2 py-1 text-[10px] text-amber-200">
                    <AlertTriangle className="h-3 w-3 shrink-0" />
                    本地目录缺失，请重新定位
                  </div>
                )}

                {activeProject.tags.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1">
                    {activeProject.tags.slice(0, 3).map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full bg-white/14 px-2 py-0.5 text-[9.5px] font-medium"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}

                {/* Clickable .tex File Switcher */}
                <div className="mt-3 flex min-h-0 flex-1 flex-col">
                  <div className="mb-1 flex shrink-0 items-center justify-between text-[9.5px] font-medium uppercase tracking-wider opacity-75">
                    <span>文档列表</span>
                    <span className="font-mono">{previewFilesList.length}</span>
                  </div>
                  <div
                    onWheel={(e) => e.stopPropagation()}
                    className="ga-scroll min-h-0 flex-1 space-y-1 overflow-y-auto pr-0.5"
                  >
                    {previewFilesList.map((filePath) => {
                      const activeFile =
                        (preview?.filePath || activeProject.mainFile)
                          .replace(/\\/g, '/')
                          .toLowerCase() === filePath.replace(/\\/g, '/').toLowerCase();
                      return (
                        <button
                          key={filePath}
                          type="button"
                          onClick={() => onSelectPreviewFile?.(filePath)}
                          className={`flex w-full cursor-pointer items-center justify-between gap-1.5 rounded-[8px] px-2 py-1 text-left font-mono text-[10.5px] ${
                            activeFile ? 'ga-folio-chip-active font-semibold' : 'ga-folio-chip'
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-1.5">
                            <FileCode2 className="h-3 w-3 shrink-0" />
                            <span className="truncate">{baseName(filePath)}</span>
                          </span>
                          <ChevronRight className="h-2.5 w-2.5 shrink-0 opacity-65" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="mt-2 shrink-0 space-y-2">
                {preview?.pdfData ? (
                  <div className="grid grid-cols-2 gap-1 rounded-full bg-black/22 p-0.5">
                    <button
                      type="button"
                      onClick={() => onPreviewViewModeChange?.('pdf')}
                      className={`inline-flex h-6 cursor-pointer items-center justify-center gap-1 rounded-full text-[10px] font-medium ${
                        previewViewMode === 'pdf'
                          ? 'ga-folio-chip-active'
                          : 'opacity-80 hover:opacity-100'
                      }`}
                    >
                      <FileText className="h-2.5 w-2.5" />
                      PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => onPreviewViewModeChange?.('latex')}
                      className={`inline-flex h-6 cursor-pointer items-center justify-center gap-1 rounded-full text-[10px] font-medium ${
                        previewViewMode === 'latex'
                          ? 'ga-folio-chip-active'
                          : 'opacity-80 hover:opacity-100'
                      }`}
                    >
                      <Sparkles className="h-2.5 w-2.5" />
                      结构预览
                    </button>
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-1 rounded-full bg-black/22 px-2.5 py-0.5 text-[9.5px] opacity-90">
                    <Sparkles className="h-2.5 w-2.5 text-[#86f2a6]" />
                    离线解析预览（免编译）
                  </div>
                )}

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onOpenProject(activeProject.id, preview?.filePath)}
                    className="ga-emerald-cta inline-flex h-7 flex-1 cursor-pointer items-center justify-center gap-1 rounded-full px-3 text-[11px] font-semibold"
                  >
                    {isCurrent ? '返回编辑' : '进入编辑器'}
                    <ArrowUpRight className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onExpandProject(null)}
                    className="ga-folio-chip h-7 shrink-0 cursor-pointer rounded-full px-2.5 text-[10.5px] font-medium"
                  >
                    收起
                  </button>
                </div>
              </div>
            </div>

            {/* Right Paper Leaf (exact match to SVG paper rect behind swinging cover) */}
            <div
              onClick={(e) => e.stopPropagation()}
              onDoubleClick={() => onOpenProject(activeProject.id, preview?.filePath)}
              title="双击在主编辑器中打开此文件"
              style={{
                left: `${((SPINE_X + SPINE_GAP) / VB_W) * 100}%`,
                top: `${(READ_Y / VB_H) * 100}%`,
                width: `${((RIGHT_PAGE_W - SPINE_GAP) / VB_W) * 100}%`,
                height: `${(READ_H / VB_H) * 100}%`,
              }}
              className="pointer-events-auto absolute overflow-hidden rounded-r-[4px]"
            >
              <LatexPaperPreview
                preview={preview}
                loading={previewLoading}
                viewMode={previewViewMode}
                theme={theme}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
