import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  CornerDownLeft,
  Crosshair,
  Eraser,
  Grid3X3,
  Minus,
  Pencil,
  Plus,
  Replace,
  Sigma,
  X,
} from 'lucide-react';
import { MOTION_TOKENS } from '../../styles/tokens';
import { GlassButton } from '../glass/GlassButton';
import { LiquidGlass } from '../glass/LiquidGlass';
import {
  FORMULA_CATEGORIES,
  FORMULA_FORMATS,
  MATRIX_ENV_OPTIONS,
  buildMatrixLatex,
  prepareLatexForPreview,
  renderKatexSafe,
  type FormulaCategoryId,
  type FormulaFormat,
  type FormulaItem,
  type MatrixEnv,
} from './formulaCatalog';

export interface ExistingFormulaMatch {
  from: number;
  to: number;
  latex: string;
  format: FormulaFormat;
}

export interface FormulaEditorModalProps {
  open: boolean;
  initialLatex: string;
  initialFormat: FormulaFormat;
  cursorPos: { line: number; col: number };
  existingFormula?: ExistingFormulaMatch | null;
  onInsertAtCursor: (latex: string, format: FormulaFormat) => void;
  onReplaceExisting?: (latex: string, format: FormulaFormat, range: { from: number; to: number }) => void;
  onStartPickPosition: (latex: string, format: FormulaFormat) => void;
  onClose: () => void;
}

const PaletteGlyph = React.memo(function PaletteGlyph({
  latex,
  className = '',
}: {
  latex: string;
  className?: string;
}) {
  const rendered = useMemo(() => renderKatexSafe(latex, false), [latex]);
  return (
    <span
      className={`pointer-events-none leading-none ${className}`}
      dangerouslySetInnerHTML={{ __html: rendered.html }}
    />
  );
});

export function FormulaEditorModal({
  open,
  initialLatex,
  initialFormat,
  cursorPos,
  existingFormula,
  onInsertAtCursor,
  onReplaceExisting,
  onStartPickPosition,
  onClose,
}: FormulaEditorModalProps) {
  const [latex, setLatex] = useState(initialLatex);
  const [format, setFormat] = useState<FormulaFormat>(initialFormat);
  const [activeCategory, setActiveCategory] = useState<FormulaCategoryId>('structures');
  const [matrixRows, setMatrixRows] = useState(2);
  const [matrixCols, setMatrixCols] = useState(2);
  const [matrixEnv, setMatrixEnv] = useState<MatrixEnv>('pmatrix');

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const skipFocusRestoreRef = useRef(false);

  // Sync draft when modal opens
  useEffect(() => {
    if (open) {
      skipFocusRestoreRef.current = false;
      previousFocusRef.current = document.activeElement as HTMLElement | null;
      setLatex(initialLatex);
      setFormat(initialFormat);
      requestAnimationFrame(() => {
        const el = textareaRef.current;
        if (el) {
          el.focus();
          const len = el.value.length;
          el.setSelectionRange(len, len);
        }
      });
    } else if (previousFocusRef.current) {
      const target = previousFocusRef.current;
      previousFocusRef.current = null;
      if (!skipFocusRestoreRef.current) {
        requestAnimationFrame(() => target.focus());
      }
      skipFocusRestoreRef.current = false;
    }
  }, [open, initialLatex, initialFormat]);

  const closeAndRestoreFocus = useCallback(() => {
    onClose();
  }, [onClose]);

  const handleDirectCommit = useCallback(() => {
    const trimmed = latex.trim();
    if (!trimmed) return;
    skipFocusRestoreRef.current = true;
    if (existingFormula && onReplaceExisting) {
      onReplaceExisting(trimmed, format, { from: existingFormula.from, to: existingFormula.to });
    } else {
      onInsertAtCursor(trimmed, format);
    }
  }, [existingFormula, format, latex, onInsertAtCursor, onReplaceExisting]);

  const handleInsertDirect = useCallback(() => {
    const trimmed = latex.trim();
    if (!trimmed) return;
    skipFocusRestoreRef.current = true;
    onInsertAtCursor(trimmed, format);
  }, [format, latex, onInsertAtCursor]);

  const handleReplace = useCallback(() => {
    const trimmed = latex.trim();
    if (!trimmed || !existingFormula || !onReplaceExisting) return;
    skipFocusRestoreRef.current = true;
    onReplaceExisting(trimmed, format, { from: existingFormula.from, to: existingFormula.to });
  }, [existingFormula, format, latex, onReplaceExisting]);

  const handlePickPosition = useCallback(() => {
    const trimmed = latex.trim();
    if (!trimmed) return;
    skipFocusRestoreRef.current = true;
    onStartPickPosition(trimmed, format);
  }, [format, latex, onStartPickPosition]);

  // Escape & Ctrl+Enter shortcuts while modal is open
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeAndRestoreFocus();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        handleDirectCommit();
      }
    };
    document.addEventListener('keydown', handleKeyDown, true);
    return () => document.removeEventListener('keydown', handleKeyDown, true);
  }, [open, closeAndRestoreFocus, handleDirectCommit]);

  const insertSnippetAtCursor = useCallback(
    (snippet: string, cursorBackOffset?: number) => {
      const el = textareaRef.current;
      const current = latex;
      const start = el ? el.selectionStart : current.length;
      const end = el ? el.selectionEnd : current.length;
      const selected = current.slice(start, end);

      let inserted = snippet;
      let nextCaretOffset = snippet.length - (cursorBackOffset ?? 0);

      const placeholderIdx = snippet.indexOf('#');
      if (placeholderIdx !== -1) {
        inserted = snippet.slice(0, placeholderIdx) + selected + snippet.slice(placeholderIdx + 1);
        nextCaretOffset = placeholderIdx + selected.length;
      }

      const nextValue = current.slice(0, start) + inserted + current.slice(end);
      const nextCaret = Math.max(0, Math.min(nextValue.length, start + nextCaretOffset));

      setLatex(nextValue);
      requestAnimationFrame(() => {
        const target = textareaRef.current;
        if (!target) return;
        target.focus();
        target.setSelectionRange(nextCaret, nextCaret);
      });
    },
    [latex]
  );

  const handleItemClick = useCallback(
    (item: FormulaItem) => {
      insertSnippetAtCursor(item.insertSnippet, item.cursorBackOffset);
    },
    [insertSnippetAtCursor]
  );

  const handleGenerateMatrix = useCallback(() => {
    const snippet = buildMatrixLatex(matrixRows, matrixCols, matrixEnv);
    insertSnippetAtCursor(snippet);
  }, [insertSnippetAtCursor, matrixCols, matrixEnv, matrixRows]);

  const activeCategoryData = useMemo(
    () => FORMULA_CATEGORIES.find((c) => c.id === activeCategory) ?? FORMULA_CATEGORIES[0],
    [activeCategory]
  );

  const previewResult = useMemo(() => {
    const prepared = prepareLatexForPreview(latex, format);
    if (!prepared) return null;
    return renderKatexSafe(prepared, format !== 'inline');
  }, [latex, format]);

  const hasContent = latex.trim().length > 0;
  const currentFormatMeta =
    FORMULA_FORMATS.find((f) => f.id === format) ?? FORMULA_FORMATS[0];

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
            aria-label="可视化公式编辑器"
            initial={{ opacity: 0, scale: 0.97, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0, transition: MOTION_TOKENS.popoverOpen }}
            exit={{ opacity: 0, scale: 0.97, y: 4, transition: MOTION_TOKENS.popoverClose }}
            onClick={(e) => e.stopPropagation()}
            className="w-[680px] max-w-[94vw] max-h-[86vh]"
          >
            <LiquidGlass
              variant="elevated"
              refractive
              radius={20}
              className="flex max-h-[86vh] flex-col overflow-hidden rounded-[20px] p-5"
            >
              {/* Header */}
              <div className="mb-3.5 flex shrink-0 items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--glass-border-strong)] bg-[var(--glass-bg-pill)] text-[var(--accent)]">
                    <Sigma className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-[13.5px] font-semibold tracking-tight text-[var(--text-primary)]">
                      可视化公式编辑器
                    </div>
                    <div className="text-[11px] font-medium text-[var(--text-secondary)]">
                      实时 KaTeX 渲染 · 点击符号构建 · 支持选定任意代码位置插入
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeAndRestoreFocus}
                  aria-label="关闭公式编辑器"
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Scrollable Middle Content */}
              <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-0.5">
                {/* Top Live Preview Stage */}
                <div className="relative flex min-h-[96px] max-h-[146px] shrink-0 items-center justify-center overflow-x-auto overflow-y-auto rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-surface-inset)] px-5 py-3.5">
                  {previewResult ? (
                    <div
                      className="max-w-full text-[var(--text-primary)] [&_.katex-display]:my-0 [&_.katex]:text-[1.18em]"
                      dangerouslySetInnerHTML={{ __html: previewResult.html }}
                    />
                  ) : (
                    <span className="text-xs font-medium text-[var(--text-muted)]">
                      点击下方符号或输入 LaTeX 源码以实时预览公式
                    </span>
                  )}

                  {/* Corner status / syntax hint */}
                  <div className="pointer-events-none absolute right-2.5 top-2 flex items-center gap-1.5">
                    {previewResult?.hasError ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/12 px-2 py-0.5 text-[10.5px] font-medium text-[var(--warning)]">
                        <AlertCircle className="h-3 w-3 shrink-0" />
                        <span>语法未闭合或存在未知命令</span>
                      </span>
                    ) : hasContent ? (
                      <span className="rounded-full border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
                        {currentFormatMeta.shortLabel}
                      </span>
                    ) : null}
                  </div>
                </div>

                {/* Category Palette Tabs */}
                <div className="flex shrink-0 flex-col gap-2">
                  <div
                    role="tablist"
                    aria-label="公式符号分类"
                    className="grid grid-cols-6 gap-1 rounded-xl border border-[var(--glass-border)] bg-[var(--segmented-track-bg)] p-1"
                  >
                    {FORMULA_CATEGORIES.map((cat) => {
                      const active = cat.id === activeCategory;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setActiveCategory(cat.id)}
                          className={`relative flex h-7 cursor-pointer items-center justify-center rounded-lg px-1.5 text-[11.5px] font-medium transition-colors duration-150 ${
                            active
                              ? 'text-[var(--text-primary)]'
                              : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="formula-cat-tab"
                              transition={MOTION_TOKENS.segmented}
                              className="absolute inset-0 rounded-lg border border-[var(--glass-border-strong)] bg-[var(--segmented-thumb-bg)] shadow-[inset_0_1px_0_var(--glass-rim-top)]"
                            />
                          )}
                          <span className="relative z-10 truncate">{cat.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Interactive Custom Matrix Builder inside Matrices Tab */}
                  {activeCategory === 'matrices' && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-surface-inset)] px-3 py-2">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--text-secondary)]">
                          <Grid3X3 className="h-3.5 w-3.5 text-[var(--accent)]" />
                          <span>自定义矩阵</span>
                        </div>

                        {/* Rows Stepper */}
                        <div className="flex items-center gap-1 rounded-lg border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] px-1 py-0.5">
                          <span className="px-1 text-[10.5px] text-[var(--text-muted)]">行</span>
                          <button
                            type="button"
                            onClick={() => setMatrixRows((r) => Math.max(1, r - 1))}
                            disabled={matrixRows <= 1}
                            aria-label="减少行数"
                            className="flex h-5 w-5 cursor-pointer items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="font-mono-jb w-4 text-center text-[11.5px] font-semibold tabular-nums text-[var(--text-primary)]">
                            {matrixRows}
                          </span>
                          <button
                            type="button"
                            onClick={() => setMatrixRows((r) => Math.min(6, r + 1))}
                            disabled={matrixRows >= 6}
                            aria-label="增加行数"
                            className="flex h-5 w-5 cursor-pointer items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>

                        <span className="text-[11px] text-[var(--text-muted)]">×</span>

                        {/* Cols Stepper */}
                        <div className="flex items-center gap-1 rounded-lg border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] px-1 py-0.5">
                          <span className="px-1 text-[10.5px] text-[var(--text-muted)]">列</span>
                          <button
                            type="button"
                            onClick={() => setMatrixCols((c) => Math.max(1, c - 1))}
                            disabled={matrixCols <= 1}
                            aria-label="减少列数"
                            className="flex h-5 w-5 cursor-pointer items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="font-mono-jb w-4 text-center text-[11.5px] font-semibold tabular-nums text-[var(--text-primary)]">
                            {matrixCols}
                          </span>
                          <button
                            type="button"
                            onClick={() => setMatrixCols((c) => Math.min(6, c + 1))}
                            disabled={matrixCols >= 6}
                            aria-label="增加列数"
                            className="flex h-5 w-5 cursor-pointer items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>

                        {/* Bracket Style Selector */}
                        <div className="flex items-center gap-0.5 rounded-lg border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] p-0.5">
                          {MATRIX_ENV_OPTIONS.map((opt) => {
                            const selected = opt.env === matrixEnv;
                            return (
                              <button
                                key={opt.env}
                                type="button"
                                onClick={() => setMatrixEnv(opt.env)}
                                title={opt.env}
                                className={`font-mono-jb h-5 cursor-pointer rounded px-1.5 text-[11px] font-medium transition-colors ${
                                  selected
                                    ? 'bg-[var(--glass-bg-active)] text-[var(--accent)]'
                                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <GlassButton
                        variant="subtle"
                        size="xs"
                        onClick={handleGenerateMatrix}
                        className="shrink-0 text-[var(--accent)]"
                      >
                        <span>生成矩阵</span>
                      </GlassButton>
                    </div>
                  )}

                  {/* Symbol / Template Grid */}
                  <div className="max-h-[178px] overflow-y-auto rounded-xl border border-[var(--glass-border)] bg-[var(--glass-surface-inset)] p-2">
                    {activeCategory === 'structures' && (
                      <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-5">
                        {activeCategoryData.items.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleItemClick(item)}
                            title={`${item.label}  ${item.insertSnippet.replace('#', '')}`}
                            className="flex min-h-[54px] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] px-1.5 py-1.5 text-[var(--text-primary)] transition-colors duration-150 hover:border-[var(--glass-border-strong)] hover:bg-[var(--glass-bg-pill-hover)]"
                          >
                            <PaletteGlyph latex={item.previewLatex} className="text-[12px]" />
                            <span className="max-w-full truncate text-[10px] font-medium text-[var(--text-muted)]">
                              {item.label}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    {activeCategory === 'matrices' && (
                      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                        {activeCategoryData.items.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleItemClick(item)}
                            title={item.label}
                            className="flex min-h-[68px] cursor-pointer flex-col items-center justify-center gap-1.5 overflow-hidden rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] px-2 py-2 text-[var(--text-primary)] transition-colors duration-150 hover:border-[var(--glass-border-strong)] hover:bg-[var(--glass-bg-pill-hover)]"
                          >
                            <PaletteGlyph latex={item.previewLatex} className="text-[10.5px]" />
                            <span className="max-w-full truncate text-[10px] font-medium text-[var(--text-muted)]">
                              {item.label}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    {(activeCategory === 'greek' || activeCategory === 'operators') && (
                      <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-9">
                        {activeCategoryData.items.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleItemClick(item)}
                            title={`${item.label} (${item.insertSnippet})`}
                            className="flex h-9 cursor-pointer items-center justify-center rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] text-[var(--text-primary)] transition-colors duration-150 hover:border-[var(--glass-border-strong)] hover:bg-[var(--glass-bg-pill-hover)]"
                          >
                            <PaletteGlyph latex={item.previewLatex} className="text-[13.5px]" />
                          </button>
                        ))}
                      </div>
                    )}

                    {activeCategory === 'functions' && (
                      <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-8">
                        {activeCategoryData.items.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleItemClick(item)}
                            title={`${item.label} (${item.insertSnippet.replace('#', '')})`}
                            className="flex h-10 cursor-pointer items-center justify-center rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] px-1 text-[var(--text-primary)] transition-colors duration-150 hover:border-[var(--glass-border-strong)] hover:bg-[var(--glass-bg-pill-hover)]"
                          >
                            <PaletteGlyph latex={item.previewLatex} className="text-[13px]" />
                          </button>
                        ))}
                      </div>
                    )}

                    {activeCategory === 'templates' && (
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        {activeCategoryData.items.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleItemClick(item)}
                            title={item.insertSnippet}
                            className="flex min-h-[58px] cursor-pointer flex-col items-start justify-center gap-1 overflow-hidden rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] px-3 py-2 text-left text-[var(--text-primary)] transition-colors duration-150 hover:border-[var(--glass-border-strong)] hover:bg-[var(--glass-bg-pill-hover)]"
                          >
                            <span className="text-[10.5px] font-semibold text-[var(--text-secondary)]">
                              {item.label}
                            </span>
                            <div className="max-w-full overflow-hidden text-ellipsis whitespace-nowrap">
                              <PaletteGlyph latex={item.previewLatex} className="text-[11px]" />
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* LaTeX Source Textarea */}
                <div className="flex shrink-0 flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="prismtex-formula-source"
                      className="text-[11px] font-semibold text-[var(--text-secondary)]"
                    >
                      LaTeX 源码
                    </label>
                    <button
                      type="button"
                      disabled={!hasContent}
                      onClick={() => {
                        setLatex('');
                        textareaRef.current?.focus();
                      }}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Eraser className="h-3 w-3" />
                      <span>清空</span>
                    </button>
                  </div>
                  <textarea
                    id="prismtex-formula-source"
                    ref={textareaRef}
                    rows={3}
                    value={latex}
                    onChange={(e) => setLatex(e.target.value)}
                    placeholder="输入或通过上方符号面板组合 LaTeX 公式，例如 \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}"
                    spellCheck={false}
                    className="font-mono-jb w-full resize-none select-text rounded-xl border border-[var(--glass-border)] bg-[var(--glass-surface-inset)] px-3 py-2 text-[12.5px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>

                {/* Format Selector */}
                <div className="flex shrink-0 items-center justify-between gap-2">
                  <span className="shrink-0 text-[11px] font-semibold text-[var(--text-secondary)]">
                    插入格式
                  </span>
                  <div className="grid flex-1 grid-cols-4 gap-1 rounded-xl border border-[var(--glass-border)] bg-[var(--segmented-track-bg)] p-1">
                    {FORMULA_FORMATS.map((opt) => {
                      const active = opt.id === format;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setFormat(opt.id)}
                          className={`relative flex h-6 cursor-pointer items-center justify-center rounded-lg px-2 text-[11px] font-medium transition-colors duration-150 ${
                            active
                              ? 'text-[var(--text-primary)]'
                              : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="formula-format-tab"
                              transition={MOTION_TOKENS.segmented}
                              className="absolute inset-0 rounded-lg border border-[var(--glass-border-strong)] bg-[var(--segmented-thumb-bg)] shadow-[inset_0_1px_0_var(--glass-rim-top)]"
                            />
                          )}
                          <span className="relative z-10 truncate">{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Footer Actions */}
              <div className="mt-3.5 flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[var(--divider)] pt-3">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
                  {existingFormula ? (
                    <>
                      <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                      <span>检测到光标处已有公式</span>
                    </>
                  ) : (
                    <span className="font-mono-jb tabular-nums">
                      当前光标：第 {cursorPos.line} 行，第 {cursorPos.col} 列
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {existingFormula && onReplaceExisting && (
                    <GlassButton
                      variant="subtle"
                      size="sm"
                      disabled={!hasContent}
                      onClick={handleReplace}
                      title="用当前公式替换光标所在原公式 (Ctrl+Enter)"
                    >
                      <Replace className="h-3.5 w-3.5 text-[var(--accent)]" />
                      <span>替换当前公式</span>
                    </GlassButton>
                  )}

                  <GlassButton
                    variant="subtle"
                    size="sm"
                    disabled={!hasContent}
                    onClick={handleInsertDirect}
                    title="在当前光标位置直接插入 (Ctrl+Enter)"
                  >
                    <CornerDownLeft className="h-3.5 w-3.5" />
                    <span>直接插入</span>
                  </GlassButton>

                  <GlassButton
                    variant="primary"
                    size="sm"
                    disabled={!hasContent}
                    onClick={handlePickPosition}
                    title="在代码区点击任意精确位置插入公式"
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                    <span>选定位置插入</span>
                  </GlassButton>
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

export interface FormulaPickBannerProps {
  visible: boolean;
  latex: string;
  format: FormulaFormat;
  hoverPos: { line: number; col: number } | null;
  onBackToEdit: () => void;
  onCancel: () => void;
}

export function FormulaPickBanner({
  visible,
  latex,
  format,
  hoverPos,
  onBackToEdit,
  onCancel,
}: FormulaPickBannerProps) {
  const preview = useMemo(() => {
    const prepared = prepareLatexForPreview(latex, format);
    if (!prepared) return null;
    return renderKatexSafe(prepared, false);
  }, [latex, format]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0, y: -12, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1, transition: MOTION_TOKENS.popoverOpen }}
          exit={{ opacity: 0, y: -8, scale: 0.97, transition: MOTION_TOKENS.popoverClose }}
          className="app-no-drag pointer-events-auto fixed left-1/2 top-14 z-[85] max-w-[92vw] -translate-x-1/2"
        >
          <LiquidGlass
            variant="elevated"
            refractive
            radius={999}
            className="flex items-center gap-2.5 rounded-full px-3.5 py-1.5"
          >
            <div className="flex shrink-0 items-center gap-1.5 text-[12px] font-medium text-[var(--text-primary)]">
              <Crosshair className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>在代码区点击目标位置即可插入公式</span>
            </div>

            {preview && (
              <div
                className="hidden max-w-[180px] shrink-0 overflow-hidden text-ellipsis whitespace-nowrap rounded-full border border-[var(--glass-border)] bg-[var(--glass-surface-inset)] px-2.5 py-0.5 text-[11px] text-[var(--text-primary)] md:block"
                dangerouslySetInnerHTML={{ __html: preview.html }}
              />
            )}

            <span className="font-mono-jb shrink-0 rounded-full border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] px-2 py-0.5 text-[11px] font-medium tabular-nums text-[var(--accent)]">
              {hoverPos ? `第 ${hoverPos.line} 行 · 第 ${hoverPos.col} 列` : '移动鼠标定位'}
            </span>

            <div className="h-3.5 w-px shrink-0 bg-[var(--divider)]" />

            <GlassButton variant="subtle" size="xs" onClick={onBackToEdit} className="shrink-0">
              <Pencil className="h-3 w-3" />
              <span>返回编辑</span>
            </GlassButton>

            <GlassButton variant="ghost" size="xs" onClick={onCancel} className="shrink-0">
              <X className="h-3 w-3" />
              <span>取消 (Esc)</span>
            </GlassButton>
          </LiquidGlass>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
