import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  ChevronRight,
  FileCode2,
  FileText,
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
  activeIndex: number;
  currentProjectId: string | null;
  theme?: AppTheme;
  onChangeIndex: (index: number) => void;
  onOpenProject: (projectId: string, preferredFile?: string) => void;
  onImportFolder: () => void;
  formatRelativeTime: (ts: number) => string;
  /** Controlled unfolded folio state (optional; works controlled or standalone) */
  expandedProjectId?: string | null;
  onExpandProject?: (projectId: string | null) => void;
  preview?: ProjectPreviewData | null;
  previewLoading?: boolean;
  previewViewMode?: 'pdf' | 'latex';
  onPreviewViewModeChange?: (mode: 'pdf' | 'latex') => void;
  onSelectPreviewFile?: (filePath: string) => void;
  /** Internal flag for Stage 1 pure geometry verification */
  stage1Neutral?: boolean;
  onSelectedScreenXChange?: (normX: number) => void;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface Pt2 {
  x: number;
  y: number;
}

interface SlabSpring {
  hover: number;
  offsetX: number;
  liftY: number;
  pullZ: number;
  sheen: number;
}

interface ProjectedSlab {
  slotIndex: number;
  projectIndex: number | null;
  project: ProjectRecord | null;
  isSelected: boolean;
  innerFace: [Pt2, Pt2, Pt2, Pt2];
  frontEdge: [Pt2, Pt2, Pt2, Pt2];
  docSheet: [Pt2, Pt2, Pt2, Pt2];
  docLines: Array<[Pt2, Pt2]>;
  sortDepth: number;
  centerX: number;
  worldX: number;
  exposedSide: 'right' | 'left' | 'edge';
  frontTopY: number;
  frontBotY: number;
  slabWidthPx: number;
  hoverAmount: number;
  sheenPos: number;
}

const SLAB_COUNT = 25;
const CENTER_SLOT = 12;
const DEFAULT_SELECTED_SLOT = 7;

const VB_W = 1280;
const VB_H = 268;
const CX = VB_W / 2;
const CY = 128;

const CAM_Y = -26;
const CAM_Z = 560;
const FOCAL = 820;

const SLAB_PITCH_X = 27.6;
const SLAB_THICK = 3.1;
const SLAB_H = 124;
const SLAB_D = 126;

const STATUS_DOT: Record<ProjectCompileStatus, { label: string; color: string }> = {
  success: { label: '编译通过', color: '#4ade80' },
  warning: { label: '存在警告', color: '#fbbf24' },
  error: { label: '编译失败', color: '#fb7185' },
  uncompiled: { label: '未编译', color: '#94a3b8' },
};

function projectPoint(p: Vec3): Pt2 {
  const dz = Math.max(40, CAM_Z - p.z);
  return {
    x: CX + (p.x / dz) * FOCAL,
    y: CY + ((p.y - CAM_Y) / dz) * FOCAL,
  };
}

function transformSlabLocal(
  lx: number,
  ly: number,
  lz: number,
  worldX: number,
  worldY: number,
  worldZ: number,
  tiltZRad: number
): Vec3 {
  const cos = Math.cos(tiltZRad);
  const sin = Math.sin(tiltZRad);
  const rx = lx * cos - ly * sin;
  const ry = lx * sin + ly * cos;
  return {
    x: worldX + rx,
    y: worldY + ry,
    z: worldZ + lz,
  };
}

function roundedQuadPath(pts: [Pt2, Pt2, Pt2, Pt2], radius: number): string {
  const n = pts.length;
  let d = '';
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];
    const v1x = prev.x - curr.x;
    const v1y = prev.y - curr.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const len1 = Math.hypot(v1x, v1y) || 1;
    const len2 = Math.hypot(v2x, v2y) || 1;
    const r = Math.min(radius, len1 * 0.35, len2 * 0.35);
    const p1x = curr.x + (v1x / len1) * r;
    const p1y = curr.y + (v1y / len1) * r;
    const p2x = curr.x + (v2x / len2) * r;
    const p2y = curr.y + (v2y / len2) * r;
    d += `${i === 0 ? 'M' : 'L'} ${p1x.toFixed(2)} ${p1y.toFixed(2)} Q ${curr.x.toFixed(2)} ${curr.y.toFixed(2)} ${p2x.toFixed(2)} ${p2y.toFixed(2)} `;
  }
  return `${d}Z`;
}

function lerpPt(a: Pt2, b: Pt2, t: number): Pt2 {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function baseName(filePath: string): string {
  const parts = filePath.split(/[\\/]/);
  return parts[parts.length - 1] || filePath;
}

function makeInitialSprings(): SlabSpring[] {
  return Array.from({ length: SLAB_COUNT }, () => ({
    hover: 0,
    offsetX: 0,
    liftY: 0,
    pullZ: 0,
    sheen: 0,
  }));
}

function projectSlab(opts: {
  slotIndex: number;
  selectedSlot: number;
  project: ProjectRecord | null;
  projectIndex: number | null;
  isSelected: boolean;
  stage1Neutral: boolean;
  spring: SlabSpring;
  expandProgress: number;
}): ProjectedSlab {
  const {
    slotIndex,
    selectedSlot,
    project,
    projectIndex,
    isSelected,
    stage1Neutral,
    spring,
    expandProgress,
  } = opts;

  const rel = slotIndex - CENTER_SLOT; // -12 .. +12
  let baseX = rel * SLAB_PITCH_X;
  let baseZ = 0;

  if (!stage1Neutral) {
    const distFromSel = slotIndex - selectedSlot;
    if (isSelected) {
      baseZ = 34;
    } else if (distFromSel !== 0) {
      const partSign = distFromSel > 0 ? 1 : -1;
      const falloff = Math.exp(-Math.abs(distFromSel) * 0.55);
      baseX += partSign * 8.5 * falloff;
    }
  }

  // Symmetric flank retraction when the center dual-page folio unfolds (expandProgress: 0 -> 1)
  // Left half (0..11) packs cleanly into ~0..21% left wing; right half (12..24) into ~79..100% right wing.
  if (expandProgress > 0.001) {
    if (slotIndex < CENTER_SLOT) {
      const norm = slotIndex / (CENTER_SLOT - 1); // 0 (far left) .. 1 (inner left)
      const targetWingX = -352 + norm * 116; // tightly packed left mirrored wing
      baseX += (targetWingX - baseX) * expandProgress;
    } else {
      const norm = (slotIndex - CENTER_SLOT) / (SLAB_COUNT - 1 - CENTER_SLOT); // 0 (inner right) .. 1 (far right)
      const targetWingX = 236 + norm * 116; // tightly packed right mirrored wing
      baseX += (targetWingX - baseX) * expandProgress;
    }
    baseZ -= 18 * expandProgress;
  }

  // Apply continuous hover lift/pull & neighbor ripple springs
  const worldX = baseX + spring.offsetX;
  const worldY = spring.liftY;
  const worldZ = baseZ + spring.pullZ;

  // Symmetric A-frame tilt around Z
  const tiltZRad = (rel / 12) * 0.16;

  const hx = SLAB_THICK / 2;
  const hy = SLAB_H / 2;
  const hz = SLAB_D / 2;

  const pt = (lx: number, ly: number, lz: number) =>
    projectPoint(transformSlabLocal(lx, ly, lz, worldX, worldY, worldZ, tiltZRad));

  const LNT = pt(-hx, -hy, hz);
  const LNB = pt(-hx, hy, hz);
  const LFT = pt(-hx, -hy, -hz);
  const LFB = pt(-hx, hy, -hz);

  const RNT = pt(hx, -hy, hz);
  const RNB = pt(hx, hy, hz);
  const RFT = pt(hx, -hy, -hz);
  const RFB = pt(hx, hy, -hz);

  const isLeft = worldX < -0.1;
  const isRight = worldX > 0.1;
  const exposedSide: 'right' | 'left' | 'edge' = isLeft ? 'right' : isRight ? 'left' : 'edge';

  const innerFace: [Pt2, Pt2, Pt2, Pt2] = isLeft
    ? [RNT, RFT, RFB, RNB]
    : [LNT, LFT, LFB, LNB];

  const frontEdge: [Pt2, Pt2, Pt2, Pt2] = isLeft
    ? [LNT, RNT, RNB, LNB]
    : [RNT, LNT, LNB, RNB];

  const faceX = isLeft ? hx - 0.1 : -hx + 0.1;
  const dNT = pt(faceX, -hy + 14, hz - 12);
  const dFT = pt(faceX, -hy + 14, -hz + 14);
  const dFB = pt(faceX, hy - 18, -hz + 14);
  const dNB = pt(faceX, hy - 18, hz - 12);
  const docSheet: [Pt2, Pt2, Pt2, Pt2] = [dNT, dFT, dFB, dNB];

  const docLines: Array<[Pt2, Pt2]> = [0.22, 0.34, 0.46, 0.58, 0.70].map((t, i) => {
    const a = lerpPt(dNT, dNB, t);
    const b = lerpPt(dFT, dFB, t);
    return [lerpPt(a, b, 0.12), lerpPt(a, b, i === 0 ? 0.62 : 0.84)];
  });

  const frontTopY = Math.min(LNT.y, RNT.y);
  const frontBotY = Math.max(LNB.y, RNB.y);
  const slabMinX = Math.min(innerFace[0].x, innerFace[1].x, frontEdge[0].x);
  const slabMaxX = Math.max(innerFace[0].x, innerFace[1].x, frontEdge[0].x);

  return {
    slotIndex,
    projectIndex,
    project,
    isSelected,
    innerFace,
    frontEdge,
    docSheet,
    docLines,
    sortDepth: Math.abs(worldX) - (isSelected ? 0.5 : 0) - spring.hover * 0.8,
    centerX: (frontEdge[0].x + frontEdge[1].x) / 2,
    worldX,
    exposedSide,
    frontTopY,
    frontBotY,
    slabWidthPx: Math.abs(slabMaxX - slabMinX),
    hoverAmount: spring.hover,
    sheenPos: spring.sheen,
  };
}

export function GlassFolderCarousel({
  projects,
  activeIndex,
  currentProjectId,
  theme = 'dark',
  onChangeIndex,
  onOpenProject,
  formatRelativeTime,
  expandedProjectId = null,
  onExpandProject,
  preview = null,
  previewLoading = false,
  previewViewMode = 'latex',
  onPreviewViewModeChange,
  onSelectPreviewFile,
  stage1Neutral = false,
  onSelectedScreenXChange,
}: GlassFolderCarouselProps) {
  const dragRef = useRef<{ startX: number; startIndex: number; dragging: boolean }>({
    startX: 0,
    startIndex: 0,
    dragging: false,
  });
  const wheelLockRef = useRef(0);
  const bubbleTimerRef = useRef<number | null>(null);

  const [hoveredSlot, setHoveredSlot] = useState<number | null>(null);
  const [scrollBubbleVisible, setScrollBubbleVisible] = useState(false);

  // Continuous auto-sleeping rAF spring physics state
  const springsRef = useRef<SlabSpring[]>(makeInitialSprings());
  const expandRef = useRef(expandedProjectId ? 1 : 0);
  const targetHoveredRef = useRef<number | null>(null);
  const targetExpandedRef = useRef(Boolean(expandedProjectId));
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number>(0);

  // Render snapshot updated smoothly by rAF loop
  const [, setTick] = useState(0);

  const isExpanded = Boolean(expandedProjectId && !stage1Neutral);
  targetHoveredRef.current = stage1Neutral ? null : hoveredSlot;
  targetExpandedRef.current = isExpanded;

  const kickSpringLoop = useCallback(() => {
    if (rafRef.current !== null) return;
    lastTsRef.current = performance.now();

    const step = (ts: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTsRef.current) / 1000));
      lastTsRef.current = ts;
      const k = 1 - Math.exp(-dt * 12);
      const kExpand = 1 - Math.exp(-dt * 9.5);
      const hSlot = targetHoveredRef.current;
      const tExpand = targetExpandedRef.current ? 1 : 0;

      let moving = false;
      const expDelta = tExpand - expandRef.current;
      if (Math.abs(expDelta) > 0.001) {
        expandRef.current += expDelta * kExpand;
        moving = true;
      } else {
        expandRef.current = tExpand;
      }

      const springs = springsRef.current;
      for (let s = 0; s < SLAB_COUNT; s++) {
        const sp = springs[s];
        const isH = hSlot === s;

        const targetHover = isH ? 1 : 0;
        const targetLift = isH ? -10.5 : 0;
        const targetPull = isH ? 24 : 0;
        const targetSheen = isH ? 1 : 0;

        let targetOffsetX = 0;
        if (hSlot !== null && s !== hSlot) {
          const dist = Math.abs(s - hSlot);
          if (dist <= 3) {
            const sign = s > hSlot ? 1 : -1;
            targetOffsetX = sign * Math.exp(-dist * 0.7) * 10.5;
          }
        }

        if (Math.abs(targetHover - sp.hover) > 0.001) {
          sp.hover += (targetHover - sp.hover) * k;
          moving = true;
        } else {
          sp.hover = targetHover;
        }
        if (Math.abs(targetOffsetX - sp.offsetX) > 0.01) {
          sp.offsetX += (targetOffsetX - sp.offsetX) * k;
          moving = true;
        } else {
          sp.offsetX = targetOffsetX;
        }
        if (Math.abs(targetLift - sp.liftY) > 0.01) {
          sp.liftY += (targetLift - sp.liftY) * k;
          moving = true;
        } else {
          sp.liftY = targetLift;
        }
        if (Math.abs(targetPull - sp.pullZ) > 0.01) {
          sp.pullZ += (targetPull - sp.pullZ) * k;
          moving = true;
        } else {
          sp.pullZ = targetPull;
        }
        const sheenRate = isH ? 1 - Math.exp(-dt * 4.2) : k;
        if (Math.abs(targetSheen - sp.sheen) > 0.002) {
          sp.sheen += (targetSheen - sp.sheen) * sheenRate;
          moving = true;
        } else {
          sp.sheen = targetSheen;
        }
      }

      setTick((t) => t + 1);

      if (moving) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        rafRef.current = null;
      }
    };

    rafRef.current = requestAnimationFrame(step);
  }, []);

  useEffect(() => {
    kickSpringLoop();
  }, [hoveredSlot, isExpanded, kickSpringLoop]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (bubbleTimerRef.current !== null) window.clearTimeout(bubbleTimerRef.current);
    };
  }, []);

  const totalCount = projects.length;
  const clampedIndex = totalCount > 0 ? Math.min(Math.max(activeIndex, 0), totalCount - 1) : 0;

  const { slotAssignments, selectedSlot } = useMemo(() => {
    const assignments: Array<{ project: ProjectRecord | null; projectIndex: number | null }> =
      Array.from({ length: SLAB_COUNT }, () => ({ project: null, projectIndex: null }));

    if (totalCount === 0) {
      return { slotAssignments: assignments, selectedSlot: DEFAULT_SELECTED_SLOT };
    }

    if (totalCount < SLAB_COUNT) {
      let baseOffset = DEFAULT_SELECTED_SLOT - clampedIndex;
      if (baseOffset < 0) baseOffset = 0;
      if (baseOffset + totalCount > SLAB_COUNT) baseOffset = SLAB_COUNT - totalCount;

      for (let i = 0; i < totalCount; i++) {
        assignments[baseOffset + i] = { project: projects[i], projectIndex: i };
      }
      return { slotAssignments: assignments, selectedSlot: baseOffset + clampedIndex };
    }

    for (let s = 0; s < SLAB_COUNT; s++) {
      const pIdx =
        (((clampedIndex + (s - DEFAULT_SELECTED_SLOT)) % totalCount) + totalCount) % totalCount;
      assignments[s] = { project: projects[pIdx], projectIndex: pIdx };
    }
    return { slotAssignments: assignments, selectedSlot: DEFAULT_SELECTED_SLOT };
  }, [projects, totalCount, clampedIndex]);

  const expandProgress = expandRef.current;

  const { orderedSlabs, selectedSlab } = (() => {
    const list: ProjectedSlab[] = [];
    for (let s = 0; s < SLAB_COUNT; s++) {
      const assigned = slotAssignments[s];
      const isSelected = !stage1Neutral && s === selectedSlot && assigned.project !== null;
      list.push(
        projectSlab({
          slotIndex: s,
          selectedSlot,
          project: assigned.project,
          projectIndex: assigned.projectIndex,
          isSelected,
          stage1Neutral,
          spring: springsRef.current[s],
          expandProgress,
        })
      );
    }

    const sel = list[selectedSlot] ?? null;
    const ordered = [...list].sort((a, b) => b.sortDepth - a.sortDepth);
    return { orderedSlabs: ordered, selectedSlab: sel };
  })();

  useEffect(() => {
    if (!selectedSlab || !onSelectedScreenXChange) return;
    const norm = isExpanded ? 0 : (selectedSlab.centerX / VB_W - 0.5) * 2;
    onSelectedScreenXChange(norm);
  }, [selectedSlab?.centerX, isExpanded, onSelectedScreenXChange]);

  const flashScrollBubble = useCallback(() => {
    setScrollBubbleVisible(true);
    if (bubbleTimerRef.current !== null) window.clearTimeout(bubbleTimerRef.current);
    bubbleTimerRef.current = window.setTimeout(() => {
      setScrollBubbleVisible(false);
    }, 1200);
  }, []);

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      if (totalCount <= 1) return;
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(delta) < 16) return;
      const now = performance.now();
      if (now - wheelLockRef.current < 120) return;
      wheelLockRef.current = now;

      // Wheel-scrolling folds back the unfolded folio cleanly and scrubs projects
      if (isExpanded) {
        onExpandProject?.(null);
      }

      const dir = delta > 0 ? 1 : -1;
      const next =
        totalCount >= SLAB_COUNT
          ? (clampedIndex + dir + totalCount) % totalCount
          : Math.min(totalCount - 1, Math.max(0, clampedIndex + dir));
      if (next !== clampedIndex) onChangeIndex(next);
      flashScrollBubble();
    },
    [totalCount, clampedIndex, isExpanded, onExpandProject, onChangeIndex, flashScrollBubble]
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (isExpanded) return;
      if ((e.target as HTMLElement).closest('button')) return;
      dragRef.current = { startX: e.clientX, startIndex: clampedIndex, dragging: true };
    },
    [clampedIndex, isExpanded]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!dragRef.current.dragging || totalCount <= 1) return;
      const dx = e.clientX - dragRef.current.startX;
      const step = Math.round(-dx / 42);
      const next = Math.min(totalCount - 1, Math.max(0, dragRef.current.startIndex + step));
      if (next !== clampedIndex) {
        onChangeIndex(next);
        flashScrollBubble();
      }
    },
    [totalCount, clampedIndex, onChangeIndex, flashScrollBubble]
  );

  const endDrag = useCallback(() => {
    dragRef.current.dragging = false;
  }, []);

  const isLight = theme === 'light';
  const activeProject = totalCount > 0 ? projects[clampedIndex] : null;
  const activeStatus = activeProject ? STATUS_DOT[activeProject.lastCompileStatus] : null;
  const isCurrent = activeProject ? activeProject.id === currentProjectId : false;

  const calloutStyle: React.CSSProperties = selectedSlab
    ? {
        left: `${Math.max(
          2,
          Math.min(72, ((selectedSlab.centerX + selectedSlab.slabWidthPx * 0.42 - 196) / VB_W) * 100)
        ).toFixed(2)}%`,
        top: `${Math.max(14, Math.min(54, ((selectedSlab.frontTopY + 14) / VB_H) * 100)).toFixed(2)}%`,
        width: 'clamp(172px, 15.6%, 212px)',
        opacity: Math.max(0, 1 - expandProgress * 2.2),
        pointerEvents: expandProgress > 0.2 ? 'none' : 'auto',
      }
    : {};

  const scrollBubbleStyle: React.CSSProperties = selectedSlab
    ? {
        left: `${Math.max(10, Math.min(90, (selectedSlab.centerX / VB_W) * 100)).toFixed(2)}%`,
        top: `${Math.max(2, ((selectedSlab.frontTopY - 38) / VB_H) * 100).toFixed(2)}%`,
        transform: 'translate(-50%, 0)',
      }
    : {};

  const arcHalfSpan = VB_W * 0.15;
  const previewFilesList = preview?.texFiles?.length
    ? preview.texFiles
    : activeProject?.previewFiles?.filter((f) => /\.tex$/i.test(f)) ?? [];

  return (
    <div
      className="relative flex w-full select-none flex-col items-center justify-center px-3"
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerLeave={() => {
        endDrag();
        setHoveredSlot(null);
      }}
      onPointerCancel={endDrag}
      onClick={(e) => {
        if (isExpanded && e.target === e.currentTarget) {
          onExpandProject?.(null);
        }
      }}
    >
      <div
        className="relative w-full max-w-[1320px]"
        onClick={(e) => {
          if (isExpanded && (e.target === e.currentTarget || (e.target as Element).tagName === 'svg')) {
            onExpandProject?.(null);
          }
        }}
      >
        <svg
          viewBox={`0 0 ${VB_W} ${VB_H}`}
          className="block h-auto w-full overflow-visible"
          role="img"
          aria-label="PrismTeX 3D 玻璃档案阵列"
        >
          <defs>
            <linearGradient id="ga-slab-face-l" x1="0%" y1="0%" x2="100%" y2="42%">
              <stop
                offset="0%"
                stopColor={isLight ? 'rgba(255,255,255,0.96)' : 'rgba(238,242,248,0.44)'}
              />
              <stop
                offset="48%"
                stopColor={isLight ? 'rgba(222,232,242,0.78)' : 'rgba(178,186,198,0.22)'}
              />
              <stop
                offset="100%"
                stopColor={isLight ? 'rgba(196,208,222,0.52)' : 'rgba(26,30,36,0.34)'}
              />
            </linearGradient>

            <linearGradient id="ga-slab-face-r" x1="100%" y1="0%" x2="0%" y2="42%">
              <stop
                offset="0%"
                stopColor={isLight ? 'rgba(255,255,255,0.96)' : 'rgba(238,242,248,0.44)'}
              />
              <stop
                offset="48%"
                stopColor={isLight ? 'rgba(222,232,242,0.78)' : 'rgba(178,186,198,0.22)'}
              />
              <stop
                offset="100%"
                stopColor={isLight ? 'rgba(196,208,222,0.52)' : 'rgba(26,30,36,0.34)'}
              />
            </linearGradient>

            <linearGradient id="ga-slab-emerald-face" x1="0%" y1="0%" x2="100%" y2="85%">
              <stop offset="0%" stopColor="rgba(104, 231, 142, 0.78)" />
              <stop offset="46%" stopColor="rgba(22, 163, 74, 0.68)" />
              <stop offset="100%" stopColor="rgba(6, 78, 59, 0.88)" />
            </linearGradient>

            <linearGradient id="ga-slab-edge-neutral" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor={isLight ? '#ffffff' : 'rgba(248, 250, 252, 0.90)'} />
              <stop offset="42%" stopColor={isLight ? '#cbd5e1' : 'rgba(198, 206, 218, 0.42)'} />
              <stop offset="100%" stopColor={isLight ? '#e2e8f0' : 'rgba(235, 240, 248, 0.78)'} />
            </linearGradient>

            <linearGradient id="ga-slab-edge-emerald" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="rgba(224, 255, 234, 0.98)" />
              <stop offset="52%" stopColor="rgba(104, 231, 142, 0.86)" />
              <stop offset="100%" stopColor="rgba(210, 255, 224, 0.94)" />
            </linearGradient>

            <linearGradient id="ga-short-arc" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor={isLight ? '#059669' : '#e2e8f0'} stopOpacity="0" />
              <stop offset="50%" stopColor={isLight ? '#059669' : '#94e2b0'} stopOpacity="0.44" />
              <stop offset="100%" stopColor={isLight ? '#059669' : '#e2e8f0'} stopOpacity="0" />
            </linearGradient>

            <radialGradient id="ga-sel-contact" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="rgba(86, 226, 134, 0.48)" />
              <stop offset="55%" stopColor="rgba(16, 185, 129, 0.16)" />
              <stop offset="100%" stopColor="rgba(16, 185, 129, 0)" />
            </radialGradient>

            <filter id="ga-emerald-edge-blur" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="5" />
            </filter>
          </defs>

          {/* Short subtle concave hairline arc */}
          <path
            d={`M ${(CX - arcHalfSpan).toFixed(1)} 30 Q ${CX} -4 ${(CX + arcHalfSpan).toFixed(1)} 30`}
            fill="none"
            stroke="url(#ga-short-arc)"
            strokeWidth="1"
            opacity={1 - expandProgress * 0.65}
          />
          <circle
            cx={CX}
            cy={13}
            r={3.2}
            fill={isLight ? '#059669' : '#030406'}
            stroke={isLight ? '#059669' : 'rgba(150, 232, 178, 0.65)'}
            strokeWidth="1"
            opacity={1 - expandProgress * 0.65}
          />

          {/* Localized emerald contact bounce beneath selected slab */}
          {!stage1Neutral && selectedSlab && expandProgress < 0.7 && (
            <ellipse
              cx={selectedSlab.centerX + selectedSlab.slabWidthPx * 0.18}
              cy={selectedSlab.frontBotY + 8}
              rx={Math.max(46, selectedSlab.slabWidthPx * 1.4)}
              ry={12}
              fill="url(#ga-sel-contact)"
              opacity={Math.max(0, 1 - expandProgress * 1.5)}
            />
          )}

          {/* Painter's-algorithm sorted 25 upright acrylic slabs */}
          {orderedSlabs.map((slab) => {
            const interactive = !stage1Neutral && slab.project !== null && slab.projectIndex !== null;
            const isSel = !stage1Neutral && slab.isSelected;
            // Fade out the original selected slab as the unfolded folio opens in center
            const slabOpacity = isSel ? Math.max(0, 1 - expandProgress * 2.4) : 1;
            if (slabOpacity <= 0.02) return null;

            const faceFill = isSel
              ? 'url(#ga-slab-emerald-face)'
              : slab.exposedSide === 'left'
                ? 'url(#ga-slab-face-r)'
                : 'url(#ga-slab-face-l)';
            const edgeFill = isSel
              ? 'url(#ga-slab-edge-emerald)'
              : 'url(#ga-slab-edge-neutral)';

            const sweepX = slab.innerFace[0].x + (slab.innerFace[1].x - slab.innerFace[0].x) * slab.sheenPos;
            const sweepTopY = slab.innerFace[0].y + (slab.innerFace[1].y - slab.innerFace[0].y) * slab.sheenPos;
            const sweepBotY = slab.innerFace[3].y + (slab.innerFace[2].y - slab.innerFace[3].y) * slab.sheenPos;

            return (
              <g
                key={`slab-${slab.slotIndex}`}
                data-slab-slot={slab.slotIndex}
                data-project-id={slab.project?.id ?? ''}
                style={{ opacity: slabOpacity }}
                className={interactive ? 'cursor-pointer' : 'pointer-events-none'}
                onClick={
                  interactive
                    ? (e) => {
                        e.stopPropagation();
                        onChangeIndex(slab.projectIndex!);
                        onExpandProject?.(slab.project!.id);
                      }
                    : undefined
                }
                onDoubleClick={
                  interactive
                    ? (e) => {
                        e.stopPropagation();
                        onOpenProject(slab.project!.id);
                      }
                    : undefined
                }
                onMouseEnter={
                  interactive ? () => setHoveredSlot(slab.slotIndex) : undefined
                }
                onMouseLeave={interactive ? () => setHoveredSlot(null) : undefined}
              >
                {/* Selected emerald aura OR subtle hover aura */}
                {(isSel || slab.hoverAmount > 0.05) && (
                  <path
                    d={roundedQuadPath(slab.innerFace, 7)}
                    fill={
                      isSel
                        ? 'rgba(72, 224, 126, 0.30)'
                        : `rgba(220, 255, 234, ${(slab.hoverAmount * 0.16).toFixed(3)})`
                    }
                    filter="url(#ga-emerald-edge-blur)"
                  />
                )}

                {/* Exposed frosted acrylic side face */}
                <path
                  d={roundedQuadPath(slab.innerFace, 7)}
                  fill={faceFill}
                  stroke={
                    isSel
                      ? 'rgba(190, 255, 212, 0.78)'
                      : slab.hoverAmount > 0.1
                        ? `rgba(220, 255, 234, ${(0.22 + slab.hoverAmount * 0.56).toFixed(3)})`
                        : isLight
                          ? 'rgba(15, 23, 42, 0.14)'
                          : 'rgba(255, 255, 255, 0.18)'
                  }
                  strokeWidth={isSel ? 1.0 : 0.68 + slab.hoverAmount * 0.4}
                />

                {/* Animated specular sheen sweep across glass face on hover */}
                {slab.sheenPos > 0.03 && slab.sheenPos < 0.97 && (
                  <line
                    x1={sweepX}
                    y1={sweepTopY + 3}
                    x2={sweepX}
                    y2={sweepBotY - 3}
                    stroke={isSel ? 'rgba(255,255,255,0.68)' : 'rgba(255,255,255,0.48)'}
                    strokeWidth={3.5}
                    strokeLinecap="round"
                    opacity={Math.sin(slab.sheenPos * Math.PI) * 0.65}
                  />
                )}

                {/* Internal translucent document sheet & skeleton hairlines */}
                {slab.slabWidthPx > 14 && (
                  <g opacity={isSel ? 0.44 : isLight ? 0.56 : 0.32 + slab.hoverAmount * 0.16}>
                    <path
                      d={roundedQuadPath(slab.docSheet, 4)}
                      fill={
                        isSel
                          ? 'rgba(235, 255, 242, 0.18)'
                          : isLight
                            ? 'rgba(255, 255, 255, 0.62)'
                            : 'rgba(240, 246, 252, 0.11)'
                      }
                      stroke={
                        isSel
                          ? 'rgba(220, 255, 232, 0.38)'
                          : isLight
                            ? 'rgba(15, 23, 42, 0.08)'
                            : 'rgba(255, 255, 255, 0.16)'
                      }
                      strokeWidth="0.55"
                    />
                    {slab.docLines.map(([a, b], li) => (
                      <line
                        key={li}
                        x1={a.x}
                        y1={a.y}
                        x2={b.x}
                        y2={b.y}
                        stroke={
                          isSel
                            ? 'rgba(240, 255, 245, 0.58)'
                            : isLight
                              ? 'rgba(30, 41, 59, 0.22)'
                              : 'rgba(255, 255, 255, 0.32)'
                        }
                        strokeWidth={li === 0 ? 1.15 : 0.75}
                        strokeLinecap="round"
                      />
                    ))}
                  </g>
                )}

                {/* Dark occluded separation crease */}
                <line
                  x1={slab.innerFace[1].x}
                  y1={slab.innerFace[1].y}
                  x2={slab.innerFace[2].x}
                  y2={slab.innerFace[2].y}
                  stroke={isLight ? 'rgba(15,23,42,0.16)' : 'rgba(0,0,0,0.68)'}
                  strokeWidth="1"
                />

                {/* Top specular rim */}
                <line
                  x1={slab.innerFace[0].x}
                  y1={slab.innerFace[0].y}
                  x2={slab.innerFace[1].x}
                  y2={slab.innerFace[1].y}
                  stroke={
                    isSel
                      ? 'rgba(232, 255, 240, 0.92)'
                      : isLight
                        ? 'rgba(255, 255, 255, 0.98)'
                        : `rgba(248, 250, 252, ${(0.62 + slab.hoverAmount * 0.32).toFixed(3)})`
                  }
                  strokeWidth={isSel ? 1.2 : 0.85 + slab.hoverAmount * 0.3}
                />

                {/* Bright refractive bottom edge */}
                <line
                  x1={slab.innerFace[3].x}
                  y1={slab.innerFace[3].y}
                  x2={slab.innerFace[2].x}
                  y2={slab.innerFace[2].y}
                  stroke={
                    isSel
                      ? 'rgba(198, 255, 218, 0.95)'
                      : isLight
                        ? 'rgba(15, 23, 42, 0.26)'
                        : 'rgba(242, 246, 252, 0.82)'
                  }
                  strokeWidth={isSel ? 1.5 : 1.0 + slab.hoverAmount * 0.35}
                />

                {/* Ultra-thin physical glass front edge */}
                <path
                  d={roundedQuadPath(slab.frontEdge, 1.8)}
                  fill={edgeFill}
                  stroke={
                    isSel
                      ? 'rgba(236, 255, 242, 0.95)'
                      : isLight
                        ? 'rgba(148, 163, 184, 0.45)'
                        : 'rgba(255, 255, 255, 0.78)'
                  }
                  strokeWidth="0.4"
                />

                {/* Outer edge catch-light */}
                <line
                  x1={slab.frontEdge[0].x}
                  y1={slab.frontEdge[0].y}
                  x2={slab.frontEdge[3].x}
                  y2={slab.frontEdge[3].y}
                  stroke={
                    isSel
                      ? 'rgba(242, 255, 246, 0.98)'
                      : isLight
                        ? 'rgba(255, 255, 255, 0.96)'
                        : 'rgba(255, 255, 255, 0.88)'
                  }
                  strokeWidth={isSel ? 1.15 : 0.75 + slab.hoverAmount * 0.35}
                />

                {/* Subtle emerald index dot on real unselected slabs */}
                {!stage1Neutral && slab.project && !isSel && (
                  <circle
                    cx={lerpPt(slab.frontEdge[3], slab.innerFace[2], 0.5).x}
                    cy={lerpPt(slab.frontEdge[3], slab.innerFace[2], 0.5).y - 6}
                    r={1.15 + slab.hoverAmount * 0.7}
                    fill={isLight ? 'rgba(5, 150, 105, 0.65)' : 'rgba(130, 240, 168, 0.65)'}
                  />
                )}
              </g>
            );
          })}
        </svg>

        {/* Wheel-Scroll Tracking Frosted Glass HUD Bubble (auto-fades ~1.2s after scroll stops) */}
        {!stage1Neutral && !isExpanded && scrollBubbleVisible && activeProject && activeStatus && (
          <div
            style={scrollBubbleStyle}
            className="ga-scroll-bubble pointer-events-none absolute z-40 inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-[11px] font-medium whitespace-nowrap transition-opacity duration-300"
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: activeStatus.color }}
            />
            <span>{activeProject.name}</span>
            <span className="font-mono text-[10px] opacity-65">
              {activeProject.texFileCount} tex
            </span>
            <span className="rounded-full bg-white/10 px-1.5 py-0.5 font-mono text-[9.5px] opacity-80">
              {String(clampedIndex + 1).padStart(2, '0')} / {String(totalCount).padStart(2, '0')}
            </span>
          </div>
        )}

        {/* Hover Pill for Unselected Real Project Slabs */}
        {!stage1Neutral &&
          !scrollBubbleVisible &&
          hoveredSlot !== null &&
          hoveredSlot !== selectedSlot &&
          slotAssignments[hoveredSlot]?.project && (
            <div
              style={{
                left: `${Math.max(
                  8,
                  Math.min(92, (orderedSlabs.find((s) => s.slotIndex === hoveredSlot)?.centerX ?? CX) / VB_W * 100)
                ).toFixed(2)}%`,
                top: `${Math.max(
                  0,
                  ((orderedSlabs.find((s) => s.slotIndex === hoveredSlot)?.frontTopY ?? 40) - 18) / VB_H * 100
                ).toFixed(2)}%`,
                transform: 'translate(-50%, -100%)',
              }}
              className="ga-capsule pointer-events-none absolute z-40 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-medium whitespace-nowrap text-[var(--ga-text)]"
            >
              <span>{slotAssignments[hoveredSlot].project!.name}</span>
              <span className="font-mono text-[9.5px] opacity-65">
                {slotAssignments[hoveredSlot].project!.texFileCount} tex
              </span>
            </div>
          )}

        {/* Dynamic Floating Callout Card (fades out cleanly as folio unfolds) */}
        {!stage1Neutral && activeProject && activeStatus && selectedSlab && expandProgress < 0.45 && (
          <div
            style={calloutStyle}
            onClick={() => onExpandProject?.(activeProject.id)}
            className="ga-folder-callout absolute z-30 cursor-pointer rounded-[18px] px-4 py-3.5 transition-[left,top] duration-200 ease-out"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-[13.5px] font-medium leading-tight tracking-tight">
                  {activeProject.name}
                </div>
                <div
                  className="mt-1 truncate text-[10px] font-normal"
                  style={{ color: 'var(--ga-callout-muted)' }}
                >
                  {formatRelativeTime(activeProject.lastOpenedAt)}
                  {isCurrent ? ' · 当前打开' : ''}
                </div>
              </div>
              <button
                type="button"
                title={isCurrent ? '返回当前编辑' : '打开项目'}
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenProject(activeProject.id);
                }}
                className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#062417] transition-transform hover:scale-110 active:scale-95"
              >
                <ArrowUpRight className="h-3.5 w-3.5 stroke-[1.7]" />
              </button>
            </div>

            <div className="mt-4 flex items-end justify-between gap-2">
              <div className="flex items-baseline gap-1">
                <span className="font-sans text-[30px] font-light leading-none tracking-tight">
                  {activeProject.texFileCount}
                </span>
                <span
                  className="text-[10.5px] font-normal"
                  style={{ color: 'var(--ga-callout-muted)' }}
                >
                  .tex
                </span>
              </div>

              <span
                title={activeProject.exists ? activeStatus.label : '本地路径缺失'}
                className="flex h-5 w-5 items-center justify-center rounded-full"
                style={{
                  background: `radial-gradient(circle, ${
                    !activeProject.exists ? '#fbbf24' : activeStatus.color
                  } 0%, ${
                    !activeProject.exists ? 'rgba(251,191,36,0.4)' : `${activeStatus.color}66`
                  } 64%, transparent 100%)`,
                  boxShadow: `0 0 12px 1px ${
                    !activeProject.exists ? 'rgba(251,191,36,0.45)' : `${activeStatus.color}70`
                  }`,
                }}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: 'var(--ga-orb-core)' }}
                />
              </span>
            </div>
          </div>
        )}

        {/* Unfolded Flat Dual-Page Liquid Glass Folio (`平向展开`) in the ~54% center stage */}
        {!stage1Neutral && activeProject && activeStatus && expandProgress > 0.04 && (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '54%',
              minWidth: '520px',
              maxWidth: '720px',
              height: '306px',
              left: '50%',
              top: '50%',
              transform: `translate(-50%, -50%) scaleX(${(0.35 + expandProgress * 0.65).toFixed(4)}) scaleY(${(0.88 + expandProgress * 0.12).toFixed(4)})`,
              opacity: Math.min(1, expandProgress * 1.35),
            }}
            className="ga-folio-shell absolute z-40 grid grid-cols-[36%_6px_minmax(0,1fr)] grid-rows-[minmax(0,1fr)] overflow-hidden rounded-[20px]"
          >
            {/* Left Cover Leaf (~36%): Translucent Emerald Liquid Glass */}
            <div className="ga-folio-cover flex h-full min-h-0 min-w-0 flex-col justify-between overflow-hidden p-3.5">
              <div className="flex min-h-0 flex-1 flex-col min-w-0">
                <div className="flex items-start justify-between gap-1.5">
                  <div className="min-w-0">
                    <div className="truncate text-[15px] font-semibold leading-snug tracking-tight">
                      {activeProject.name}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[10px] opacity-80">
                      <span
                        className="inline-block h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: activeStatus.color }}
                      />
                      <span>{activeProject.exists ? activeStatus.label : '路径缺失'}</span>
                      <span>·</span>
                      <span>{formatRelativeTime(activeProject.lastOpenedAt)}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    title="收起展开预览 (Esc)"
                    onClick={() => onExpandProject?.(null)}
                    className="ga-folio-chip flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full"
                  >
                    <Minimize2 className="h-3 w-3" />
                  </button>
                </div>

                {/* Tags */}
                {activeProject.tags.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1">
                    {activeProject.tags.slice(0, 3).map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full bg-white/16 px-2 py-0.5 text-[9.5px] font-medium"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}

                {/* Clickable .tex File Switcher */}
                <div className="mt-2.5 flex min-h-0 flex-1 flex-col">
                  <div className="mb-1 flex shrink-0 items-center justify-between text-[9.5px] font-medium uppercase tracking-wider opacity-75">
                    <span>文档切换</span>
                    <span className="font-mono">{previewFilesList.length}</span>
                  </div>
                  <div className="ga-scroll min-h-0 flex-1 space-y-1 overflow-y-auto pr-0.5">
                    {previewFilesList.map((filePath) => {
                      const activeFile =
                        (preview?.filePath || activeProject.mainFile).replace(/\\/g, '/').toLowerCase() ===
                        filePath.replace(/\\/g, '/').toLowerCase();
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

              {/* Bottom Controls: PDF/LaTeX Toggle + Primary Open CTA */}
              <div className="mt-2 shrink-0 space-y-2">
                {preview?.pdfData ? (
                  <div className="grid grid-cols-2 gap-1 rounded-full bg-black/22 p-0.5">
                    <button
                      type="button"
                      onClick={() => onPreviewViewModeChange?.('pdf')}
                      className={`inline-flex h-6 cursor-pointer items-center justify-center gap-1 rounded-full text-[10px] font-medium ${
                        previewViewMode === 'pdf' ? 'ga-folio-chip-active' : 'opacity-80 hover:opacity-100'
                      }`}
                    >
                      <FileText className="h-2.5 w-2.5" />
                      PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => onPreviewViewModeChange?.('latex')}
                      className={`inline-flex h-6 cursor-pointer items-center justify-center gap-1 rounded-full text-[10px] font-medium ${
                        previewViewMode === 'latex' ? 'ga-folio-chip-active' : 'opacity-80 hover:opacity-100'
                      }`}
                    >
                      <Sparkles className="h-2.5 w-2.5" />
                      结构预览
                    </button>
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-1 rounded-full bg-black/20 px-2.5 py-0.5 text-[9.5px] opacity-90">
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
                    onClick={() => onExpandProject?.(null)}
                    className="ga-folio-chip h-7 shrink-0 cursor-pointer rounded-full px-2.5 text-[10.5px] font-medium"
                  >
                    收起
                  </button>
                </div>
              </div>
            </div>

            {/* Subtle Central Glass Spine Crease */}
            <div aria-hidden="true" className="ga-folio-spine h-full w-full" />

            {/* Right Document Leaf (~64%): Dual-Mode PDF / Instant Offline LaTeX + KaTeX */}
            <div
              className="h-full min-h-0 min-w-0 overflow-hidden"
              onDoubleClick={() => onOpenProject(activeProject.id, preview?.filePath)}
              title="双击在主编辑器中打开此文件"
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
