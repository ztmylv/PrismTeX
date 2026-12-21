import { AnimatePresence, motion } from 'motion/react';
import { Moon, Sparkles, Sun, Type, X, Zap } from 'lucide-react';
import type { AppSettings, DisplayModePreset, EditorThemeId } from '../../../shared/types';
import { EDITOR_THEME_META } from './editorThemes';

interface DisplaySettingsDrawerProps {
  open: boolean;
  settings: AppSettings;
  onUpdate: (patch: Partial<AppSettings>) => void;
  onClose: () => void;
}

const PRESETS: { id: DisplayModePreset; label: string; desc: string }[] = [
  { id: 'standard', label: '标准模式', desc: '完整栏位与高亮' },
  { id: 'focus', label: '聚焦模式', desc: '淡化非当前段落' },
  { id: 'zen', label: '极简沉浸', desc: '隐藏多余边框' },
];

export function DisplaySettingsDrawer({ open, settings, onUpdate, onClose }: DisplaySettingsDrawerProps) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0, y: -10, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8, scale: 0.96 }}
          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
          className="liquid-glass-elevated app-no-drag fixed right-4 top-14 z-[60] w-[352px] max-h-[calc(100vh-80px)] overflow-y-auto rounded-2xl p-4"
        >
          <div className="mb-3.5 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
              <Type className="h-4 w-4 text-[var(--accent)]" />
              <span>代码显示与视觉模式</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[var(--text-muted)] transition hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Global Theme & Aurora */}
          <div className="mb-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                const nextTheme = settings.theme === 'dark' ? 'light' : 'dark';
                const nextEditorTheme: EditorThemeId = nextTheme === 'dark' ? 'obsidian-glass' : 'glacier-light';
                onUpdate({ theme: nextTheme, editorTheme: nextEditorTheme });
              }}
              className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--accent)]"
            >
              {settings.theme === 'dark' ? (
                <>
                  <Moon className="h-3.5 w-3.5 text-[var(--accent)]" />
                  <span>深邃夜空玻璃</span>
                </>
              ) : (
                <>
                  <Sun className="h-3.5 w-3.5 text-[var(--warning)]" />
                  <span>浅色冰川玻璃</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => onUpdate({ quietMode: !settings.quietMode })}
              className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                !settings.quietMode
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--glass-border)] bg-[var(--glass-bg-pill)] text-[var(--text-secondary)]'
              }`}
            >
              {settings.quietMode ? <Zap className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
              <span>{settings.quietMode ? '静谧纯背景' : '流体极光开启'}</span>
            </button>
          </div>

          {/* Display Mode Presets */}
          <div className="mb-4">
            <div className="mb-2 text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
              显示模式预设
            </div>
            <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] p-1">
              {PRESETS.map((p) => {
                const active = settings.displayMode === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onUpdate({ displayMode: p.id })}
                    className={`relative cursor-pointer rounded-lg px-2 py-1.5 text-center transition ${
                      active ? 'text-[var(--accent)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="display-preset-pill"
                        transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                        className="absolute inset-0 rounded-lg border border-[var(--accent)] bg-[var(--accent-soft)]"
                      />
                    )}
                    <div className="relative z-10 text-xs font-medium">{p.label}</div>
                    <div className="relative z-10 mt-0.5 text-[10px] text-[var(--text-muted)]">{p.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Editor Themes */}
          <div className="mb-4">
            <div className="mb-2 text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
              LaTeX 融合配色主题
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(EDITOR_THEME_META) as EditorThemeId[]).map((id) => {
                const meta = EDITOR_THEME_META[id];
                const active = settings.editorTheme === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onUpdate({ editorTheme: id, theme: meta.base })}
                    className={`flex cursor-pointer items-center gap-2.5 rounded-xl border p-2 text-left transition ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                        : 'border-[var(--glass-border)] bg-[var(--glass-bg-pill)] hover:border-[var(--glass-border-strong)]'
                    }`}
                  >
                    <span
                      className="h-7 w-7 shrink-0 rounded-lg border border-white/25 shadow-inner"
                      style={{ background: meta.swatch }}
                    />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-[var(--text-primary)]">{meta.name}</div>
                      <div className="truncate text-[10px] text-[var(--text-muted)]">{meta.desc}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Typography Sliders */}
          <div className="mb-4 space-y-3 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--text-secondary)]">JetBrains Mono 字号</span>
              <span className="font-mono-jb text-[var(--accent)]">{settings.fontSize.toFixed(1)}px</span>
            </div>
            <input
              type="range"
              min={12}
              max={21}
              step={0.5}
              value={settings.fontSize}
              onChange={(e) => onUpdate({ fontSize: Number(e.target.value) })}
              className="h-1.5 w-full cursor-pointer accent-[var(--accent)]"
            />

            <div className="flex items-center justify-between pt-1 text-xs">
              <span className="text-[var(--text-secondary)]">舒适行高</span>
              <span className="font-mono-jb text-[var(--accent)]">{settings.lineHeight.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={1.35}
              max={2.0}
              step={0.05}
              value={settings.lineHeight}
              onChange={(e) => onUpdate({ lineHeight: Number(e.target.value) })}
              className="h-1.5 w-full cursor-pointer accent-[var(--accent)]"
            />

            <div className="flex items-center justify-between pt-1 text-xs">
              <span className="text-[var(--text-secondary)]">代码栏宽</span>
              <span className="font-mono-jb text-[var(--accent)]">
                {settings.maxWidth === 0 ? '自适应全宽' : `${settings.maxWidth} ch`}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {[0, 68, 80, 96].map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => onUpdate({ maxWidth: w })}
                  className={`cursor-pointer rounded-lg py-1 text-[11px] font-medium transition ${
                    settings.maxWidth === w
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent)]'
                      : 'border border-transparent text-[var(--text-secondary)] hover:bg-[var(--glass-bg-pill-hover)]'
                  }`}
                >
                  {w === 0 ? '全宽' : `${w}ch`}
                </button>
              ))}
            </div>
          </div>

          {/* Toggles */}
          <div className="space-y-1.5">
            {(
              [
                ['ligatures', 'JetBrains Mono 编程连字'],
                ['katexPreview', 'KaTeX 行内/悬停公式预览'],
                ['wordWrap', '软换行 (Word Wrap)'],
                ['lineNumbers', '显示行号'],
                ['indentGuides', '缩进参考线'],
                ['codeFolding', '结构折叠 (\\section / \\begin)'],
              ] as [keyof AppSettings, string][]
            ).map(([key, label]) => {
              const on = Boolean(settings[key]);
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onUpdate({ [key]: !on } as Partial<AppSettings>)}
                  className="flex w-full cursor-pointer items-center justify-between rounded-xl px-2.5 py-1.5 text-xs text-[var(--text-secondary)] transition hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)]"
                >
                  <span>{label}</span>
                  <span
                    className={`flex h-5 w-9 items-center rounded-full p-0.5 transition ${
                      on ? 'bg-[var(--accent)]' : 'bg-white/15'
                    }`}
                  >
                    <motion.span
                      layout
                      transition={{ type: 'spring', stiffness: 500, damping: 32 }}
                      className={`h-4 w-4 rounded-full bg-white shadow-sm ${on ? 'ml-auto' : 'mr-auto'}`}
                    />
                  </span>
                </button>
              );
            })}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
