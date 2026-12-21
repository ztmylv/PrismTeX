import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  CircleDashed,
  Download,
  FileWarning,
  Loader2,
  XCircle,
} from 'lucide-react';
import type { CompileUiPhase, ConcreteEngineId, InstallProgress } from '../../../shared/types';
import { BorderBeam } from './BorderBeam';
import { LiquidGlass } from './LiquidGlass';

export interface DynamicStatusIslandProps {
  phase?: CompileUiPhase;
  hasEngine: boolean;
  engineId: ConcreteEngineId | null;
  /** @deprecated Prefer `phase`; retained for transitional callers. */
  isCompiling?: boolean;
  compileMessage: string;
  lastDurationMs: number | null;
  errorCount: number;
  warningCount: number;
  installProgress: InstallProgress | null;
  onClickErrors: () => void;
  onClickInstall: () => void;
}

type IslandStateKey =
  | 'installing'
  | 'no-engine'
  | 'uncompiled'
  | 'compiling'
  | 'loading-pdf'
  | 'compile-error'
  | 'pdf-load-error'
  | 'warning'
  | 'success';

const AUTO_COLLAPSE_DELAY_MS = 3200;
const LEAVE_GRACE_MS = 700;
const COLLAPSED_SIZE_PX = 30;
const EXPANDED_HEIGHT_PX = 32;
const MAX_EXPANDED_WIDTH_PX = 340;

const ISLAND_SPRING = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 32,
  mass: 0.7,
};

const LAYER_TRANSITION = {
  duration: 0.16,
  ease: [0.22, 1, 0.36, 1] as const,
};

function isAutoCollapsible(stateKey: IslandStateKey): boolean {
  return stateKey === 'success' || stateKey === 'warning' || stateKey === 'uncompiled';
}

function resolveStateKey(props: DynamicStatusIslandProps): IslandStateKey {
  const { installProgress, hasEngine, phase, isCompiling, errorCount, warningCount, lastDurationMs } = props;

  const isInstalling =
    installProgress &&
    (installProgress.stage === 'fetching' ||
      installProgress.stage === 'downloading' ||
      installProgress.stage === 'extracting' ||
      installProgress.stage === 'verifying');

  if (isInstalling) return 'installing';
  if (!hasEngine) return 'no-engine';

  if (phase) return phase;

  // Fallback derivation when legacy caller passes `isCompiling` without `phase`
  if (isCompiling) return 'compiling';
  if (errorCount > 0) return 'compile-error';
  if (warningCount > 0) return 'warning';
  if (lastDurationMs !== null) return 'success';
  return 'uncompiled';
}

export function DynamicStatusIsland(props: DynamicStatusIslandProps) {
  const {
    phase,
    hasEngine,
    engineId,
    compileMessage,
    lastDurationMs,
    errorCount,
    warningCount,
    installProgress,
    onClickErrors,
    onClickInstall,
  } = props;

  const stateKey = resolveStateKey(props);
  const canAutoCollapse = isAutoCollapsible(stateKey);
  const isBusy = stateKey === 'compiling' || stateKey === 'loading-pdf' || stateKey === 'installing';

  const [collapsedState, setCollapsedState] = useState(false);
  const [expandedWidth, setExpandedWidth] = useState<number | null>(null);

  const isHoveredRef = useRef(false);
  const isFocusedRef = useRef(false);
  const collapseTimerRef = useRef<number | null>(null);
  const expandedContentRef = useRef<HTMLDivElement | null>(null);

  const isCollapsed = canAutoCollapse && collapsedState;

  const clearCollapseTimer = useCallback(() => {
    if (collapseTimerRef.current !== null) {
      window.clearTimeout(collapseTimerRef.current);
      collapseTimerRef.current = null;
    }
  }, []);

  const scheduleCollapse = useCallback(
    (delayMs: number) => {
      clearCollapseTimer();
      collapseTimerRef.current = window.setTimeout(() => {
        collapseTimerRef.current = null;
        if (!isHoveredRef.current && !isFocusedRef.current) {
          setCollapsedState(true);
        }
      }, delayMs);
    },
    [clearCollapseTimer]
  );

  // Immediately show expanded full pill whenever status changes, then schedule auto-shrink for settled states
  useEffect(() => {
    clearCollapseTimer();
    setCollapsedState(false);

    if (canAutoCollapse && !isHoveredRef.current && !isFocusedRef.current) {
      scheduleCollapse(AUTO_COLLAPSE_DELAY_MS);
    }

    return clearCollapseTimer;
  }, [
    stateKey,
    phase,
    lastDurationMs,
    warningCount,
    errorCount,
    canAutoCollapse,
    clearCollapseTimer,
    scheduleCollapse,
  ]);

  const handleMouseEnter = useCallback(() => {
    isHoveredRef.current = true;
    clearCollapseTimer();
    setCollapsedState(false);
  }, [clearCollapseTimer]);

  const handleMouseLeave = useCallback(() => {
    isHoveredRef.current = false;
    if (canAutoCollapse && !isFocusedRef.current) {
      scheduleCollapse(LEAVE_GRACE_MS);
    }
  }, [canAutoCollapse, scheduleCollapse]);

  const handleFocus = useCallback(() => {
    isFocusedRef.current = true;
    clearCollapseTimer();
    setCollapsedState(false);
  }, [clearCollapseTimer]);

  const handleBlur = useCallback(() => {
    isFocusedRef.current = false;
    if (canAutoCollapse && !isHoveredRef.current) {
      scheduleCollapse(LEAVE_GRACE_MS);
    }
  }, [canAutoCollapse, scheduleCollapse]);

  const handleClick = () => {
    if (!hasEngine && stateKey !== 'installing') {
      onClickInstall();
    } else if (
      stateKey === 'compile-error' ||
      stateKey === 'pdf-load-error' ||
      stateKey === 'warning' ||
      errorCount > 0 ||
      warningCount > 0
    ) {
      onClickErrors();
    }
  };

  const displayEngine = engineId ? engineId : 'Tectonic';

  // Measure intrinsic untransformed width of expanded pill content (+2px for LiquidGlass 1px borders)
  useLayoutEffect(() => {
    if (isCollapsed) return;
    const el = expandedContentRef.current;
    if (!el) return;

    const measure = () => {
      const next = Math.min(
        MAX_EXPANDED_WIDTH_PX,
        Math.max(COLLAPSED_SIZE_PX, Math.ceil(el.offsetWidth) + 2)
      );
      setExpandedWidth((prev) => (prev === next ? prev : next));
    };

    measure();

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [
    isCollapsed,
    stateKey,
    compileMessage,
    lastDurationMs,
    errorCount,
    warningCount,
    installProgress?.percent,
    displayEngine,
  ]);

  const ariaLabel = (() => {
    switch (stateKey) {
      case 'installing':
        return `正在安装 Tectonic ${installProgress?.percent ?? 0}%`;
      case 'no-engine':
        return '未配置引擎';
      case 'uncompiled':
        return '尚未编译';
      case 'compiling':
        return compileMessage || '正在编译';
      case 'loading-pdf':
        return '正在加载 PDF';
      case 'compile-error':
        return errorCount > 0 ? `${errorCount} 个错误` : '编译失败';
      case 'pdf-load-error':
        return 'PDF 加载失败';
      case 'warning':
        return `${warningCount} 条警告${lastDurationMs !== null ? ` · ${lastDurationMs}ms` : ''}`;
      case 'success':
      default:
        return `${displayEngine}${lastDurationMs !== null ? ` · ${lastDurationMs}ms` : ''}`;
    }
  })();

  return (
    <motion.button
      type="button"
      onClick={handleClick}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onFocus={handleFocus}
      onBlur={handleBlur}
      data-island-collapsed={isCollapsed ? 'true' : 'false'}
      aria-label={ariaLabel}
      initial={false}
      animate={{
        width: isCollapsed ? COLLAPSED_SIZE_PX : (expandedWidth ?? 'auto'),
        height: isCollapsed ? COLLAPSED_SIZE_PX : EXPANDED_HEIGHT_PX,
        borderRadius: 9999,
      }}
      transition={ISLAND_SPRING}
      style={{ maxWidth: MAX_EXPANDED_WIDTH_PX }}
      className="app-no-drag relative flex shrink-0 cursor-pointer items-center justify-center rounded-full bg-transparent p-0 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50"
    >
      <LiquidGlass
        variant="island"
        refractive
        radius={999}
        interactive
        className="flex h-full w-full items-center justify-center overflow-hidden rounded-full text-xs font-medium text-[var(--text-primary)]"
      >
        <BorderBeam active={isBusy} borderRadius={999} thickness={1.25} />

        {/* Collapsed Circular Orb Indicator Layer */}
        <AnimatePresence initial={false}>
          {isCollapsed && (
            <motion.div
              key="collapsed-dot"
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.6 }}
              transition={LAYER_TRANSITION}
              className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center"
            >
              {stateKey === 'success' && (
                <span
                  aria-hidden="true"
                  className="h-[7px] w-[7px] rounded-full bg-[var(--success)] shadow-[0_0_8px_color-mix(in_srgb,var(--success)_48%,transparent)]"
                />
              )}
              {stateKey === 'warning' && (
                <span
                  aria-hidden="true"
                  className="h-[7px] w-[7px] rounded-full bg-[color-mix(in_srgb,var(--warning)_78%,#f59e0b_22%)] opacity-85 shadow-[0_0_6px_color-mix(in_srgb,var(--warning)_32%,transparent)]"
                />
              )}
              {stateKey === 'uncompiled' && (
                <span
                  aria-hidden="true"
                  className="h-[6px] w-[6px] rounded-full bg-[var(--text-muted)] opacity-75"
                />
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Expanded Full Status Pill Content Layer */}
        <AnimatePresence initial={false}>
          {!isCollapsed && (
            <motion.div
              key="expanded-pill"
              ref={expandedContentRef}
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.92 }}
              transition={LAYER_TRANSITION}
              className="relative z-10 flex shrink-0 items-center justify-center whitespace-nowrap px-3.5"
            >
              <AnimatePresence mode="wait" initial={false}>
                {stateKey === 'installing' && installProgress && (
                  <motion.div
                    key="installing"
                    initial={{ opacity: 0, y: 2 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -2 }}
                    transition={{ duration: 0.14 }}
                    className="flex items-center gap-2"
                  >
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--accent)]" />
                    <span className="max-w-[260px] truncate">
                      正在安装 Tectonic {installProgress.percent}%
                    </span>
                  </motion.div>
                )}

                {stateKey === 'no-engine' && (
                  <motion.div
                    key="no-engine"
                    initial={{ opacity: 0, y: 2 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -2 }}
                    transition={{ duration: 0.14 }}
                    className="flex items-center gap-1.5 text-[var(--warning)]"
                  >
                    <Download className="h-3.5 w-3.5 shrink-0" />
                    <span>未配置引擎</span>
                  </motion.div>
                )}

                {stateKey === 'uncompiled' && (
                  <motion.div
                    key="uncompiled"
                    initial={{ opacity: 0, y: 2 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -2 }}
                    transition={{ duration: 0.14 }}
                    className="flex items-center gap-1.5 text-[var(--text-secondary)]"
                  >
                    <CircleDashed className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                    <span>尚未编译</span>
                  </motion.div>
                )}

                {stateKey === 'compiling' && (
                  <motion.div
                    key="compiling"
                    initial={{ opacity: 0, y: 2 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -2 }}
                    transition={{ duration: 0.14 }}
                    className="flex items-center gap-2"
                  >
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--accent)]" />
                    <span className="max-w-[220px] truncate text-[var(--text-primary)]">
                      {compileMessage || '正在编译'}
                    </span>
                  </motion.div>
                )}

                {stateKey === 'loading-pdf' && (
                  <motion.div
                    key="loading-pdf"
                    initial={{ opacity: 0, y: 2 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -2 }}
                    transition={{ duration: 0.14 }}
                    className="flex items-center gap-2"
                  >
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--accent)]" />
                    <span>正在加载 PDF</span>
                  </motion.div>
                )}

                {stateKey === 'compile-error' && (
                  <motion.div
                    key="compile-error"
                    initial={{ opacity: 0, y: 2 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -2 }}
                    transition={{ duration: 0.14 }}
                    className="flex items-center gap-1.5 text-[var(--danger)]"
                  >
                    <XCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{errorCount > 0 ? `${errorCount} 个错误` : '编译失败'}</span>
                  </motion.div>
                )}

                {stateKey === 'pdf-load-error' && (
                  <motion.div
                    key="pdf-load-error"
                    initial={{ opacity: 0, y: 2 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -2 }}
                    transition={{ duration: 0.14 }}
                    className="flex items-center gap-1.5 text-[var(--danger)]"
                  >
                    <FileWarning className="h-3.5 w-3.5 shrink-0" />
                    <span>PDF 加载失败</span>
                  </motion.div>
                )}

                {stateKey === 'warning' && (
                  <motion.div
                    key="warning"
                    initial={{ opacity: 0, y: 2 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -2 }}
                    transition={{ duration: 0.14 }}
                    className="flex items-center gap-1.5 text-[var(--warning)]"
                  >
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      {warningCount} 条警告
                      {lastDurationMs !== null ? ` · ${lastDurationMs}ms` : ''}
                    </span>
                  </motion.div>
                )}

                {stateKey === 'success' && (
                  <motion.div
                    key="success"
                    initial={{ opacity: 0, y: 2 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -2 }}
                    transition={{ duration: 0.14 }}
                    className="flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--success)]" />
                    <span className="text-[var(--text-primary)]">
                      {displayEngine}
                      {lastDurationMs !== null ? ` · ${lastDurationMs}ms` : ''}
                    </span>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          )}
        </AnimatePresence>
      </LiquidGlass>
    </motion.button>
  );
}
