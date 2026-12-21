import { useCallback, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, Cpu, Download, FolderSearch, Loader2, RefreshCw, X } from 'lucide-react';
import type { EngineId, EngineStatus, InstallProgress } from '../../../shared/types';
import { MOTION_TOKENS } from '../../styles/tokens';
import { GlassButton } from '../glass/GlassButton';
import { LiquidGlass } from '../glass/LiquidGlass';

export interface EngineSetupModalProps {
  open: boolean;
  status: EngineStatus | null;
  configuredEngine: EngineId;
  customPath: string;
  installProgress: InstallProgress | null;
  onRefresh: () => void;
  onSelectEngine: (engine: EngineId) => void;
  onPickCustomPath: () => void;
  onClearCustomPath: () => void;
  onInstallTectonic: () => void;
  onClose: () => void;
}

export function EngineSetupModal({
  open,
  status,
  configuredEngine,
  customPath,
  installProgress,
  onRefresh,
  onSelectEngine,
  onPickCustomPath,
  onClearCustomPath,
  onInstallTectonic,
  onClose,
}: EngineSetupModalProps) {
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const isInstalling =
    installProgress !== null &&
    (installProgress.stage === 'fetching' ||
      installProgress.stage === 'downloading' ||
      installProgress.stage === 'extracting' ||
      installProgress.stage === 'verifying');

  const closeAndRestoreFocus = useCallback(() => {
    onClose();
    requestAnimationFrame(() => {
      previousFocusRef.current?.focus();
    });
  }, [onClose]);

  useEffect(() => {
    if (open) {
      previousFocusRef.current = document.activeElement as HTMLElement | null;
    } else if (previousFocusRef.current) {
      const target = previousFocusRef.current;
      previousFocusRef.current = null;
      requestAnimationFrame(() => target.focus());
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeAndRestoreFocus();
      }
    };
    document.addEventListener('keydown', handleKeyDown, true);
    return () => document.removeEventListener('keydown', handleKeyDown, true);
  }, [open, closeAndRestoreFocus]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: 0.18 } }}
          exit={{ opacity: 0, transition: { duration: 0.14 } }}
          className="app-no-drag modal-backdrop-scrim fixed inset-0 z-[90] flex items-center justify-center p-4"
          onClick={closeAndRestoreFocus}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="编译引擎设置"
            initial={{ opacity: 0, scale: 0.97, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0, transition: MOTION_TOKENS.popoverOpen }}
            exit={{ opacity: 0, scale: 0.97, y: 4, transition: MOTION_TOKENS.popoverClose }}
            onClick={(e) => e.stopPropagation()}
            className="w-[480px] max-w-[94vw] max-h-[calc(100vh-32px)]"
          >
            <LiquidGlass
              variant="elevated"
              refractive
              radius={20}
              className="flex max-h-[calc(100vh-32px)] flex-col overflow-hidden rounded-[20px] p-5"
            >
              {/* Header */}
              <div className="mb-4 flex shrink-0 items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--glass-border-strong)] bg-[var(--glass-bg-pill)] text-[var(--accent)]">
                    <Cpu className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-[13.5px] font-semibold tracking-tight text-[var(--text-primary)]">
                      编译引擎
                    </div>
                    <div className="text-[11px] font-medium text-[var(--text-secondary)]">
                      Tectonic / XeLaTeX / pdfLaTeX / LuaLaTeX / latexmk
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeAndRestoreFocus}
                  aria-label="关闭编译引擎设置"
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-0.5">
                {/* Managed Tectonic Installer */}
                <div className="rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] p-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--text-primary)]">
                        Tectonic 内置引擎
                      </div>
                      <div className="mt-0.5 text-[11px] leading-snug text-[var(--text-secondary)]">
                        按需自动下载宏包，原生支持 XeTeX 与 SyncTeX 双向定位
                      </div>
                    </div>
                    <GlassButton
                      variant="primary"
                      size="sm"
                      disabled={isInstalling}
                      onClick={onInstallTectonic}
                      className="shrink-0"
                    >
                      {isInstalling ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {status?.engines.some((e) => e.id === 'tectonic' && e.source === 'managed')
                          ? '重新安装'
                          : '安装 Tectonic'}
                      </span>
                    </GlassButton>
                  </div>

                  {installProgress && (
                    <div className="mt-3">
                      <div className="mb-1.5 flex items-center justify-between text-[11px]">
                        <span className="truncate text-[var(--text-secondary)]">
                          {installProgress.message}
                        </span>
                        <span className="font-mono-jb ml-2 shrink-0 tabular-nums text-[var(--accent)]">
                          {installProgress.percent}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--glass-border)]">
                        <div
                          className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-300"
                          style={{ width: `${installProgress.percent}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Detected Engines */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                      可用引擎
                    </span>
                    <button
                      type="button"
                      onClick={onRefresh}
                      className="flex cursor-pointer items-center gap-1 text-[11px] font-medium text-[var(--accent)] transition-opacity hover:opacity-80"
                    >
                      <RefreshCw className="h-3 w-3" />
                      <span>重新检测</span>
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <button
                      type="button"
                      onClick={() => onSelectEngine('auto')}
                      className={`flex w-full cursor-pointer items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition-colors duration-150 ${
                        configuredEngine === 'auto'
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] shadow-[inset_0_0_0_1px_var(--accent-glow)]'
                          : 'border-[var(--glass-border)] bg-[var(--glass-bg-pill)] hover:border-[var(--glass-border-strong)]'
                      }`}
                    >
                      <div>
                        <div className="font-semibold text-[var(--text-primary)]">自动选择</div>
                        <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                          当前：
                          <span className="font-mono-jb font-medium text-[var(--text-primary)]">
                            {status?.activeEngine || '未检测到可用引擎'}
                          </span>
                        </div>
                      </div>
                      {configuredEngine === 'auto' && (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                      )}
                    </button>

                    {status?.engines.map((eng) => {
                      const active = configuredEngine === eng.id;
                      return (
                        <button
                          key={`${eng.id}-${eng.path}`}
                          type="button"
                          onClick={() => onSelectEngine(eng.id)}
                          className={`flex w-full cursor-pointer items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition-colors duration-150 ${
                            active
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] shadow-[inset_0_0_0_1px_var(--accent-glow)]'
                              : 'border-[var(--glass-border)] bg-[var(--glass-bg-pill)] hover:border-[var(--glass-border-strong)]'
                          }`}
                        >
                          <div className="min-w-0 pr-2">
                            <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                              <span>{eng.name}</span>
                              {eng.version && (
                                <span className="font-mono-jb rounded-md border border-[var(--glass-border)] bg-[var(--glass-surface-inset)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                                  {eng.version}
                                </span>
                              )}
                            </div>
                            <div className="font-mono-jb mt-0.5 truncate text-[10.5px] text-[var(--text-secondary)]">
                              {eng.path}
                            </div>
                          </div>
                          {active && (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Custom Executable Override */}
                <div className="rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] p-3">
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="font-semibold text-[var(--text-primary)]">自定义可执行文件</span>
                    {customPath && (
                      <button
                        type="button"
                        onClick={onClearCustomPath}
                        className="cursor-pointer text-[11px] font-medium text-[var(--danger)] transition-opacity hover:opacity-80"
                      >
                        清除
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <div
                      className={`font-mono-jb flex-1 truncate rounded-lg border border-[var(--glass-border)] bg-[var(--glass-surface-inset)] px-2.5 py-1.5 text-[11px] ${
                        customPath
                          ? 'font-medium text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {customPath || '未指定路径'}
                    </div>
                    <GlassButton variant="subtle" size="sm" onClick={onPickCustomPath}>
                      <FolderSearch className="h-3.5 w-3.5" />
                      <span>浏览</span>
                    </GlassButton>
                  </div>
                </div>
              </div>
            </LiquidGlass>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
