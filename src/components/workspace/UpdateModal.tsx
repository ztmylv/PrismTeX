import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowDownToLine,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RefreshCw,
  RotateCcw,
  X,
} from 'lucide-react';
import type { UpdateState } from '../../../shared/types';
import { MOTION_TOKENS } from '../../styles/tokens';
import { GlassButton } from '../glass/GlassButton';
import { LiquidGlass } from '../glass/LiquidGlass';

export interface UpdateModalProps {
  open: boolean;
  state: UpdateState | null;
  savedToken: string;
  onCheckForUpdates: () => void;
  onDownloadUpdate: () => void;
  onInstallUpdate: () => void;
  onOpenReleasePage: () => void;
  onSaveGithubToken: (token: string, recheck?: boolean) => Promise<void>;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatSpeed(bps: number): string {
  if (!Number.isFinite(bps) || bps <= 0) return '';
  if (bps < 1024 * 1024) return `${(bps / 1024).toFixed(0)} KB/s`;
  return `${(bps / (1024 * 1024)).toFixed(2)} MB/s`;
}

export function UpdateModal({
  open,
  state,
  savedToken,
  onCheckForUpdates,
  onDownloadUpdate,
  onInstallUpdate,
  onOpenReleasePage,
  onSaveGithubToken,
  onClose,
}: UpdateModalProps) {
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const [tokenOpen, setTokenOpen] = useState(false);
  const [tokenInput, setTokenInput] = useState(savedToken);
  const [showToken, setShowToken] = useState(false);
  const [savingToken, setSavingToken] = useState(false);

  const status = state?.status ?? 'idle';
  const currentVersion = state?.currentVersion || '1.0.0';
  const latestVersion = state?.latestVersion ?? null;
  const isBusy = status === 'checking' || status === 'downloading';

  useEffect(() => {
    if (open) {
      setTokenInput(savedToken);
      if (state?.needsAuth) {
        setTokenOpen(true);
      }
    }
  }, [open, savedToken, state?.needsAuth]);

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

  const handleSaveToken = async (recheck: boolean) => {
    setSavingToken(true);
    try {
      await onSaveGithubToken(tokenInput.trim(), recheck);
    } finally {
      setSavingToken(false);
    }
  };

  const handleClearToken = async () => {
    setSavingToken(true);
    try {
      setTokenInput('');
      await onSaveGithubToken('', false);
    } finally {
      setSavingToken(false);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: 0.18 } }}
          exit={{ opacity: 0, transition: { duration: 0.14 } }}
          className="modal-backdrop-scrim app-no-drag fixed inset-0 z-[90] flex items-center justify-center p-4"
          onClick={closeAndRestoreFocus}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="软件更新"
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
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] text-[var(--accent)]">
                    <ArrowDownToLine className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-[13.5px] font-semibold tracking-tight text-[var(--text-primary)]">
                      软件更新
                    </div>
                    <div className="font-mono-jb text-[11px] text-[var(--text-secondary)]">
                      v{currentVersion} · ztmylv/PrismTeX
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeAndRestoreFocus}
                  aria-label="关闭软件更新"
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto pr-0.5">
                {/* Live Status Card */}
                <div className="rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] p-3.5">
                  <div className="flex items-start gap-2.5">
                    <div className="mt-0.5 shrink-0">
                      {status === 'checking' || status === 'downloading' ? (
                        <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
                      ) : status === 'not-available' || status === 'downloaded' ? (
                        <CheckCircle2 className="h-4 w-4 text-[var(--success)]" />
                      ) : status === 'available' ? (
                        <ArrowDownToLine className="h-4 w-4 text-[var(--accent)]" />
                      ) : status === 'error' ? (
                        <AlertCircle className="h-4 w-4 text-[var(--danger)]" />
                      ) : (
                        <RefreshCw className="h-4 w-4 text-[var(--text-secondary)]" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                        {status === 'idle' && '准备检查 GitHub Releases 更新'}
                        {status === 'checking' && '正在检查最新版本...'}
                        {status === 'not-available' && `当前已是最新版本 (v${currentVersion})`}
                        {status === 'available' &&
                          `发现新版本 v${latestVersion || ''}${
                            state?.releaseName && !state.releaseName.includes(latestVersion || '')
                              ? ` · ${state.releaseName}`
                              : ''
                          }`}
                        {status === 'downloading' && `正在下载 v${latestVersion || ''}...`}
                        {status === 'downloaded' &&
                          `更新已就绪 (v${latestVersion || currentVersion})`}
                        {status === 'error' && '检查或下载更新失败'}
                      </div>

                      <div className="mt-1 text-[11.5px] leading-relaxed text-[var(--text-secondary)]">
                        {status === 'idle' &&
                          'PrismTeX 将连接 GitHub Releases (ztmylv/PrismTeX) 检查新版本与安装包。'}
                        {status === 'checking' && '正在查询 GitHub Releases 最新版本信息，请稍候。'}
                        {status === 'not-available' &&
                          '您的 PrismTeX 已处于最新稳定版本，无需更新。'}
                        {status === 'available' &&
                          (state?.isPackaged
                            ? '点击“下载更新”将直接下载新版本并在重启后自动完成升级。'
                            : '点击“下载更新”将把 Windows 安装程序下载到本地“下载”文件夹。')}
                        {status === 'downloading' && (
                          <span className="font-mono-jb tabular-nums">
                            {state?.total
                              ? `${formatBytes(state.transferred)} / ${formatBytes(state.total)}`
                              : formatBytes(state?.transferred ?? 0)}
                            {state?.bytesPerSecond ? ` · ${formatSpeed(state.bytesPerSecond)}` : ''}
                          </span>
                        )}
                        {status === 'downloaded' &&
                          (state?.downloadedFilePath
                            ? `安装包已保存至：${state.downloadedFilePath}`
                            : '新版本已下载完成，点击“重启并安装”立即应用更新。')}
                        {status === 'error' && (state?.error || '发生未知错误，请稍后重试。')}
                      </div>

                      {!state?.isPackaged && (
                        <div className="mt-2 inline-flex items-center rounded-md border border-[var(--glass-border)] bg-[var(--glass-surface-inset)] px-2 py-0.5 text-[10.5px] text-[var(--text-secondary)]">
                          当前为开发/未打包模式：通过 GitHub Releases API 检查与下载安装包
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Download Progress Bar */}
                  {(status === 'downloading' || status === 'downloaded') && (
                    <div className="mt-3">
                      <div className="mb-1 flex items-center justify-between text-[11px]">
                        <span className="text-[var(--text-secondary)]">
                          {status === 'downloaded' ? '下载完成' : '下载进度'}
                        </span>
                        <span className="font-mono-jb tabular-nums text-[var(--accent)]">
                          {state?.progressPercent ?? 0}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--glass-border-strong)]">
                        <div
                          className={`h-full rounded-full transition-[width] duration-200 ${
                            status === 'downloaded' ? 'bg-[var(--success)]' : 'bg-[var(--accent)]'
                          }`}
                          style={{ width: `${Math.min(100, Math.max(0, state?.progressPercent ?? 0))}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Release Notes */}
                {state?.releaseNotes && (
                  <div className="rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] p-3">
                    <div className="mb-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
                      更新日志 {latestVersion ? `(v${latestVersion})` : ''}
                    </div>
                    <div className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-xl border border-[var(--glass-border)] bg-[var(--glass-surface-inset)] p-2.5 text-[11.5px] leading-relaxed text-[var(--text-primary)] select-text">
                      {state.releaseNotes}
                    </div>
                  </div>
                )}

                {/* Primary Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <div className="flex items-center gap-2">
                    {status === 'available' && (
                      <GlassButton variant="primary" size="sm" onClick={onDownloadUpdate}>
                        <ArrowDownToLine className="h-3.5 w-3.5" />
                        <span>下载更新</span>
                      </GlassButton>
                    )}

                    {status === 'downloaded' && (
                      <GlassButton variant="primary" size="sm" onClick={onInstallUpdate}>
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>{state?.downloadedFilePath ? '运行安装程序' : '重启并安装'}</span>
                      </GlassButton>
                    )}

                    {(status === 'idle' || status === 'not-available' || status === 'error') && (
                      <GlassButton
                        variant="primary"
                        size="sm"
                        disabled={isBusy}
                        onClick={onCheckForUpdates}
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>检查更新</span>
                      </GlassButton>
                    )}

                    {status === 'checking' && (
                      <GlassButton variant="primary" size="sm" disabled>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>检查中...</span>
                      </GlassButton>
                    )}

                    {status === 'downloading' && (
                      <GlassButton variant="primary" size="sm" disabled>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>正在下载 {state?.progressPercent ?? 0}%</span>
                      </GlassButton>
                    )}

                    {(status === 'available' || status === 'downloaded') && (
                      <GlassButton variant="subtle" size="sm" onClick={onCheckForUpdates}>
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>重新检查</span>
                      </GlassButton>
                    )}
                  </div>

                  <GlassButton variant="subtle" size="sm" onClick={onOpenReleasePage}>
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>前往 GitHub Release</span>
                  </GlassButton>
                </div>

                {/* Collapsible Private Repository Token */}
                <div className="rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] px-3 py-2.5">
                  <button
                    type="button"
                    onClick={() => setTokenOpen((v) => !v)}
                    className="flex w-full cursor-pointer items-center justify-between text-left text-[11.5px] font-medium text-[var(--text-primary)]"
                  >
                    <span className="flex items-center gap-1.5">
                      <KeyRound className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                      <span>私有仓库访问令牌 (可选)</span>
                      {savedToken && (
                        <span className="rounded-full border border-[var(--glass-border)] bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent)]">
                          已配置
                        </span>
                      )}
                    </span>
                    {tokenOpen ? (
                      <ChevronDown className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                    )}
                  </button>

                  {tokenOpen && (
                    <div className="mt-2.5 space-y-2 border-t border-[var(--divider)] pt-2.5">
                      <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                        公开仓库无需配置令牌。若 <span className="font-mono-jb">ztmylv/PrismTeX</span>{' '}
                        为私有仓库，请填写具备 <span className="font-mono-jb">repo</span> 读取权限的
                        GitHub Personal Access Token（仅保存于本地配置）。
                      </p>

                      <div className="flex items-center gap-1.5">
                        <div className="relative flex-1">
                          <input
                            type={showToken ? 'text' : 'password'}
                            value={tokenInput}
                            onChange={(e) => setTokenInput(e.target.value)}
                            placeholder="ghp_... 或 github_pat_..."
                            autoComplete="off"
                            spellCheck={false}
                            className="font-mono-jb w-full rounded-lg border border-[var(--glass-border-strong)] bg-[var(--glass-surface-inset)] py-1.5 pl-2.5 pr-8 text-[11.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none select-text"
                          />
                          <button
                            type="button"
                            onClick={() => setShowToken((v) => !v)}
                            aria-label={showToken ? '隐藏令牌' : '显示令牌'}
                            className="absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer rounded p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                          >
                            {showToken ? (
                              <EyeOff className="h-3.5 w-3.5" />
                            ) : (
                              <Eye className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>

                        <GlassButton
                          variant="primary"
                          size="sm"
                          disabled={savingToken}
                          onClick={() => handleSaveToken(true)}
                          className="shrink-0"
                        >
                          {savingToken ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <span>保存并检查</span>
                          )}
                        </GlassButton>

                        {savedToken && (
                          <button
                            type="button"
                            disabled={savingToken}
                            onClick={handleClearToken}
                            className="shrink-0 cursor-pointer px-1.5 text-[11px] text-[var(--danger)] transition-opacity hover:opacity-80"
                          >
                            清除
                          </button>
                        )}
                      </div>
                    </div>
                  )}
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
