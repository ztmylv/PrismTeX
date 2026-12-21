import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, Cpu, Download, FolderSearch, Loader2, RefreshCw, X } from 'lucide-react';
import type { EngineId, EngineStatus, InstallProgress } from '../../../shared/types';

interface EngineSetupModalProps {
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
  const isInstalling =
    installProgress &&
    ['fetching', 'downloading', 'extracting', 'verifying'].includes(installProgress.stage);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/45 backdrop-blur-md"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="liquid-glass-elevated w-[490px] max-w-[92vw] rounded-3xl p-5"
          >
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                  <Cpu className="h-4.5 w-4.5" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-[var(--text-primary)]">LaTeX 编译引擎管理</div>
                  <div className="text-[11px] text-[var(--text-muted)]">支持 Tectonic / XeLaTeX / pdfLaTeX / LuaLaTeX / latexmk</div>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* One-click Tectonic Installer */}
            <div className="mb-4 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] p-3.5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-[var(--text-primary)]">Tectonic 轻量单文件引擎</div>
                  <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                    自动按需下载宏包 · 原生支持 XeTeX 中文与 SyncTeX 双向定位
                  </div>
                </div>
                <button
                  type="button"
                  disabled={Boolean(isInstalling)}
                  onClick={onInstallTectonic}
                  className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--accent)] bg-[var(--accent-soft)] px-3.5 py-1.5 text-xs font-medium text-[var(--accent)] transition hover:scale-[1.02] disabled:opacity-60"
                >
                  {isInstalling ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  <span>{status?.engines.some((e) => e.id === 'tectonic' && e.source === 'managed') ? '更新重装' : '一键安装'}</span>
                </button>
              </div>
              {installProgress && (
                <div className="mt-3">
                  <div className="mb-1 flex items-center justify-between text-[11px]">
                    <span className="text-[var(--text-secondary)]">{installProgress.message}</span>
                    <span className="font-mono-jb text-[var(--accent)]">{installProgress.percent}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-sky-400 to-violet-400 transition-all duration-300"
                      style={{ width: `${installProgress.percent}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Detected engines */}
            <div className="mb-4">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                  已检测到的引擎
                </span>
                <button
                  type="button"
                  onClick={onRefresh}
                  className="flex cursor-pointer items-center gap-1 text-[11px] text-[var(--accent)] hover:underline"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>重新检测</span>
                </button>
              </div>

              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => onSelectEngine('auto')}
                  className={`flex w-full cursor-pointer items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition ${
                    configuredEngine === 'auto'
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                      : 'border-[var(--glass-border)] bg-[var(--glass-bg-pill)]'
                  }`}
                >
                  <div>
                    <div className="font-medium text-[var(--text-primary)]">自动选择 (推荐)</div>
                    <div className="text-[10px] text-[var(--text-muted)]">
                      当前使用：{status?.activeEngine || '无可用引擎'}
                    </div>
                  </div>
                  {configuredEngine === 'auto' && <CheckCircle2 className="h-4 w-4 text-[var(--accent)]" />}
                </button>

                {status?.engines.map((eng) => {
                  const active = configuredEngine === eng.id;
                  return (
                    <button
                      key={`${eng.id}-${eng.path}`}
                      type="button"
                      onClick={() => onSelectEngine(eng.id)}
                      className={`flex w-full cursor-pointer items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                          : 'border-[var(--glass-border)] bg-[var(--glass-bg-pill)] hover:border-[var(--glass-border-strong)]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-[var(--text-primary)]">
                          {eng.name}{' '}
                          <span className="font-mono-jb text-[10px] text-[var(--text-muted)]">{eng.version}</span>
                        </div>
                        <div className="font-mono-jb truncate text-[10px] text-[var(--text-muted)]">{eng.path}</div>
                      </div>
                      {active && <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--accent)]" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom executable override */}
            <div className="rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] p-3">
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--text-primary)]">自定义引擎路径 (可选)</span>
                {customPath && (
                  <button
                    type="button"
                    onClick={onClearCustomPath}
                    className="cursor-pointer text-[11px] text-[var(--danger)] hover:underline"
                  >
                    清除
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <div className="font-mono-jb flex-1 truncate rounded-lg border border-[var(--glass-border)] bg-black/15 px-2.5 py-1.5 text-[11px] text-[var(--text-secondary)]">
                  {customPath || '未指定自定义路径'}
                </div>
                <button
                  type="button"
                  onClick={onPickCustomPath}
                  className="flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--glass-border)] bg-[var(--glass-bg-elevated)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] hover:border-[var(--accent)]"
                >
                  <FolderSearch className="h-3.5 w-3.5" />
                  <span>浏览</span>
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
