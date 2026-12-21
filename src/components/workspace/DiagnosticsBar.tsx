import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, Terminal, X, XCircle } from 'lucide-react';
import type { DiagnosticItem } from '../../../shared/types';
import { MOTION_TOKENS } from '../../styles/tokens';

export interface DiagnosticsBarProps {
  open: boolean;
  diagnostics: DiagnosticItem[];
  log: string;
  onJumpToDiagnostic: (d: DiagnosticItem) => void;
  onClose: () => void;
}

function shortFileName(p: string): string {
  const parts = p.split(/[\\/]/);
  return parts[parts.length - 1] || p;
}

export function DiagnosticsBar({
  open,
  diagnostics,
  log,
  onJumpToDiagnostic,
  onClose,
}: DiagnosticsBarProps) {
  const [tab, setTab] = useState<'issues' | 'log'>('issues');

  const errorCount = diagnostics.filter((d) => d.severity === 'error').length;
  const warningCount = diagnostics.filter((d) => d.severity === 'warning').length;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ height: 0, opacity: 0, y: 8 }}
          animate={{ height: 192, opacity: 1, y: 0 }}
          exit={{ height: 0, opacity: 0, y: 8 }}
          transition={MOTION_TOKENS.layout}
          className="glass-content-pane mt-2.5 flex shrink-0 flex-col overflow-hidden rounded-[16px]"
        >
          <div className="flex h-9 shrink-0 items-center justify-between border-b border-[var(--divider)] px-3">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setTab('issues')}
                className={`relative flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors duration-150 ${
                  tab === 'issues'
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                }`}
              >
                {tab === 'issues' && (
                  <motion.span
                    layoutId="diag-tab-pill"
                    transition={MOTION_TOKENS.segmented}
                    className="absolute inset-0 rounded-full border border-[var(--glass-border)] bg-[var(--glass-bg-active)]"
                  />
                )}
                <XCircle className="relative z-10 h-3.5 w-3.5 text-[var(--danger)]" />
                <span className="relative z-10">
                  问题 ({errorCount} 错误 · {warningCount} 警告)
                </span>
              </button>

              <button
                type="button"
                onClick={() => setTab('log')}
                className={`relative flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors duration-150 ${
                  tab === 'log'
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                }`}
              >
                {tab === 'log' && (
                  <motion.span
                    layoutId="diag-tab-pill"
                    transition={MOTION_TOKENS.segmented}
                    className="absolute inset-0 rounded-full border border-[var(--glass-border)] bg-[var(--glass-bg-active)]"
                  />
                )}
                <Terminal className="relative z-10 h-3.5 w-3.5" />
                <span className="relative z-10">编译日志</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="关闭诊断面板"
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-2">
            {tab === 'issues' ? (
              diagnostics.length === 0 ? (
                <div className="flex h-full items-center justify-center text-xs text-[var(--text-muted)]">
                  无错误或警告
                </div>
              ) : (
                <div className="space-y-0.5">
                  {diagnostics.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => onJumpToDiagnostic(d)}
                      className="flex w-full cursor-pointer items-start gap-2.5 rounded-xl px-2.5 py-1.5 text-left text-xs transition-colors duration-150 hover:bg-[var(--glass-bg-pill-hover)]"
                    >
                      {d.severity === 'error' ? (
                        <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--danger)]" />
                      ) : (
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--warning)]" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-[var(--text-primary)]">{d.message}</div>
                      </div>
                      <span className="font-mono-jb shrink-0 rounded-md bg-[var(--glass-bg-pill)] px-2 py-0.5 text-[10px] text-[var(--text-muted)]">
                        {d.file ? `${shortFileName(d.file)}:` : ''}L{d.line}
                      </span>
                    </button>
                  ))}
                </div>
              )
            ) : (
              <pre className="font-mono-jb select-text whitespace-pre-wrap break-all px-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                {log || '暂无编译日志'}
              </pre>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
