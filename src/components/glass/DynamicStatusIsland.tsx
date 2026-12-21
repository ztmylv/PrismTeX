import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, CheckCircle2, Download, Loader2, Sparkles, XCircle } from 'lucide-react';
import type { ConcreteEngineId, InstallProgress } from '../../../shared/types';
import { BorderBeam } from './BorderBeam';

interface DynamicStatusIslandProps {
  hasEngine: boolean;
  engineId: ConcreteEngineId | null;
  isCompiling: boolean;
  compileMessage: string;
  lastDurationMs: number | null;
  errorCount: number;
  warningCount: number;
  installProgress: InstallProgress | null;
  onClickErrors: () => void;
  onClickInstall: () => void;
}

export function DynamicStatusIsland({
  hasEngine,
  engineId,
  isCompiling,
  compileMessage,
  lastDurationMs,
  errorCount,
  warningCount,
  installProgress,
  onClickErrors,
  onClickInstall,
}: DynamicStatusIslandProps) {
  const isInstalling =
    installProgress &&
    (installProgress.stage === 'fetching' ||
      installProgress.stage === 'downloading' ||
      installProgress.stage === 'extracting' ||
      installProgress.stage === 'verifying');

  let stateKey = 'ready';
  if (isInstalling) stateKey = 'installing';
  else if (!hasEngine) stateKey = 'no-engine';
  else if (isCompiling) stateKey = 'compiling';
  else if (errorCount > 0) stateKey = 'error';
  else if (warningCount > 0) stateKey = 'warning';

  const handleClick = () => {
    if (!hasEngine && !isInstalling) onClickInstall();
    else if (errorCount > 0 || warningCount > 0) onClickErrors();
  };

  return (
    <motion.button
      layout
      type="button"
      onClick={handleClick}
      transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.7 }}
      className="app-no-drag liquid-glass-pill liquid-glass-refractive relative flex h-8 max-w-[340px] cursor-pointer items-center gap-2 overflow-hidden rounded-full px-3.5 text-xs font-medium text-[var(--text-primary)]"
    >
      <BorderBeam active={Boolean(isCompiling || isInstalling)} borderRadius={999} thickness={1.5} />

      <AnimatePresence mode="wait" initial={false}>
        {stateKey === 'installing' && installProgress && (
          <motion.div
            key="installing"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18 }}
            className="relative z-10 flex items-center gap-2"
          >
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
            <span className="max-w-[200px] truncate">{installProgress.message}</span>
            <span className="font-mono-jb text-[11px] text-[var(--accent)]">{installProgress.percent}%</span>
          </motion.div>
        )}

        {stateKey === 'no-engine' && (
          <motion.div
            key="no-engine"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18 }}
            className="relative z-10 flex items-center gap-1.5 text-[var(--warning)]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>未检测到引擎 · 一键安装 Tectonic</span>
          </motion.div>
        )}

        {stateKey === 'compiling' && (
          <motion.div
            key="compiling"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18 }}
            className="relative z-10 flex items-center gap-2"
          >
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
            <span className="max-w-[210px] truncate text-[var(--text-primary)]">
              {compileMessage || '实时编译中…'}
            </span>
          </motion.div>
        )}

        {stateKey === 'error' && (
          <motion.div
            key="error"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18 }}
            className="relative z-10 flex items-center gap-1.5 text-[var(--danger)]"
          >
            <XCircle className="h-3.5 w-3.5" />
            <span>{errorCount} 个错误</span>
            {warningCount > 0 && <span className="text-[var(--warning)]">· {warningCount} 警告</span>}
          </motion.div>
        )}

        {stateKey === 'warning' && (
          <motion.div
            key="warning"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18 }}
            className="relative z-10 flex items-center gap-1.5 text-[var(--warning)]"
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>已就绪 · {warningCount} 条警告</span>
            {lastDurationMs !== null && (
              <span className="font-mono-jb text-[11px] text-[var(--text-muted)]">{lastDurationMs}ms</span>
            )}
          </motion.div>
        )}

        {stateKey === 'ready' && (
          <motion.div
            key="ready"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18 }}
            className="relative z-10 flex items-center gap-1.5"
          >
            {lastDurationMs !== null ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-[var(--success)]" />
            ) : (
              <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
            )}
            <span className="capitalize text-[var(--text-secondary)]">{engineId || 'PrismTeX'}</span>
            {lastDurationMs !== null && (
              <>
                <span className="text-[var(--text-muted)]">·</span>
                <span className="font-mono-jb text-[11px] text-[var(--text-muted)]">{lastDurationMs}ms</span>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.button>
  );
}
