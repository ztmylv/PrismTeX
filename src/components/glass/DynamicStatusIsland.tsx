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
import { MOTION_TOKENS } from '../../styles/tokens';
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
  const isBusy = stateKey === 'compiling' || stateKey === 'loading-pdf' || stateKey === 'installing';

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

  return (
    <motion.button
      layout
      type="button"
      onClick={handleClick}
      transition={MOTION_TOKENS.statusMorph}
      className="app-no-drag block max-w-[340px] cursor-pointer rounded-full bg-transparent p-0 text-left focus:outline-none"
    >
      <LiquidGlass
        variant="island"
        refractive
        radius={999}
        interactive
        className="flex h-8 max-w-[340px] items-center gap-2 overflow-hidden rounded-full px-3.5 text-xs font-medium text-[var(--text-primary)]"
      >
        <BorderBeam active={isBusy} borderRadius={999} thickness={1.25} />

        <AnimatePresence mode="wait" initial={false}>
          {stateKey === 'installing' && installProgress && (
            <motion.div
              key="installing"
              initial={{ opacity: 0, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -3 }}
              transition={{ duration: 0.15 }}
              className="relative z-10 flex items-center gap-2"
            >
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--accent)]" />
              <span className="truncate">正在安装 Tectonic {installProgress.percent}%</span>
            </motion.div>
          )}

          {stateKey === 'no-engine' && (
            <motion.div
              key="no-engine"
              initial={{ opacity: 0, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -3 }}
              transition={{ duration: 0.15 }}
              className="relative z-10 flex items-center gap-1.5 text-[var(--warning)]"
            >
              <Download className="h-3.5 w-3.5 shrink-0" />
              <span>未配置引擎</span>
            </motion.div>
          )}

          {stateKey === 'uncompiled' && (
            <motion.div
              key="uncompiled"
              initial={{ opacity: 0, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -3 }}
              transition={{ duration: 0.15 }}
              className="relative z-10 flex items-center gap-1.5 text-[var(--text-secondary)]"
            >
              <CircleDashed className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
              <span>尚未编译</span>
            </motion.div>
          )}

          {stateKey === 'compiling' && (
            <motion.div
              key="compiling"
              initial={{ opacity: 0, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -3 }}
              transition={{ duration: 0.15 }}
              className="relative z-10 flex items-center gap-2"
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
              initial={{ opacity: 0, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -3 }}
              transition={{ duration: 0.15 }}
              className="relative z-10 flex items-center gap-2"
            >
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--accent)]" />
              <span>正在加载 PDF</span>
            </motion.div>
          )}

          {stateKey === 'compile-error' && (
            <motion.div
              key="compile-error"
              initial={{ opacity: 0, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -3 }}
              transition={{ duration: 0.15 }}
              className="relative z-10 flex items-center gap-1.5 text-[var(--danger)]"
            >
              <XCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{errorCount > 0 ? `${errorCount} 个错误` : '编译失败'}</span>
            </motion.div>
          )}

          {stateKey === 'pdf-load-error' && (
            <motion.div
              key="pdf-load-error"
              initial={{ opacity: 0, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -3 }}
              transition={{ duration: 0.15 }}
              className="relative z-10 flex items-center gap-1.5 text-[var(--danger)]"
            >
              <FileWarning className="h-3.5 w-3.5 shrink-0" />
              <span>PDF 加载失败</span>
            </motion.div>
          )}

          {stateKey === 'warning' && (
            <motion.div
              key="warning"
              initial={{ opacity: 0, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -3 }}
              transition={{ duration: 0.15 }}
              className="relative z-10 flex items-center gap-1.5 text-[var(--warning)]"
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
              initial={{ opacity: 0, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -3 }}
              transition={{ duration: 0.15 }}
              className="relative z-10 flex items-center gap-1.5"
            >
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--success)]" />
              <span className="text-[var(--text-primary)]">
                {displayEngine}
                {lastDurationMs !== null ? ` · ${lastDurationMs}ms` : ''}
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </LiquidGlass>
    </motion.button>
  );
}
