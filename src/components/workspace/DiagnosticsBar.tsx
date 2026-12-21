import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, Terminal, X, XCircle } from 'lucide-react';
import type { DiagnosticItem } from '../../../shared/types';

interface DiagnosticsBarProps {
  open: boolean;
  diagnostics: DiagnosticItem[];
  log: string;
  onJumpToDiagnostic: (d: DiagnosticItem) => void;
  onClose: () => void;
}

export function DiagnosticsBar({ open, diagnostics, log, onJumpToDiagnostic, onClose }: DiagnosticsBarProps) {
  const [tab, setTab] = useState<'issues' | 'log'>('issues');

  const errorCount = diagnostics.filter((d) => d.severity === 'error').length;
  const warningCount = diagnostics.filter((d) => d.severity === 'warning').length;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ height: 0, opacity: 0, y: 12 }}
          animate={{ height: 196, opacity: 1, y: 0 }}
          exit={{ height: 0, opacity: 0, y: 12 }}
          transition={{ type: 'spring', stiffness: 400, damping: 36 }}
          className="liquid-glass-elevated mt-2.5 flex shrink-0 flex-col overflow-hidden rounded-[18px]"
        >
          <div className="flex h-9 shrink-0 items-center justify-between border-b border-[var(--divider)] px-3">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setTab('issues')}
                className={`flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition ${
                  tab === 'issues'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--glass-bg-pill-hover)]'
                }`}
              >
                <XCircle className="h-3.5 w-3.5 text-[var(--danger)]" />
                <span>问题 ({errorCount} 错误 · {warningCount} 警告)</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('log')}
                className={`flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition ${
                  tab === 'log'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--glass-bg-pill-hover)]'
                }`}
              >
                <Terminal className="h-3.5 w-3.5" />
                <span>编译日志</span>
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[var(--text-muted)] transition hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-2">
            {tab === 'issues' ? (
              diagnostics.length === 0 ? (
                <div className="flex h-full items-center justify-center text-xs text-[var(--text-muted)]">
                  没有错误或警告，排版一切顺利 ✨
                </div>
              ) : (
                <div className="space-y-1">
                  {diagnostics.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => onJumpToDiagnostic(d)}
                      className="flex w-full cursor-pointer items-start gap-2.5 rounded-xl border border-transparent px-2.5 py-1.5 text-left text-xs transition hover:border-[var(--glass-border)] hover:bg-[var(--glass-bg-pill-hover)]"
                    >
                      {d.severity === 'error' ? (
                        <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--danger)]" />
                      ) : (
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--warning)]" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-[var(--text-primary)]">{d.message}</div>
                      </div>
                      <span className="font-mono-jb shrink-0 rounded-full bg-[var(--glass-bg-pill)] px-2 py-0.5 text-[10px] text-[var(--text-muted)]">
                        L{d.line}
                      </span>
                    </button>
                  ))}
                </div>
              )
            ) : (
              <pre className="font-mono-jb select-text whitespace-pre-wrap break-all px-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                {log || '暂无编译输出日志'}
              </pre>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
