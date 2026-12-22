import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { MathfieldElement } from 'mathlive';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Columns2,
  Copy,
  CornerDownLeft,
  Crosshair,
  Eraser,
  Grid3X3,
  History,
  Minus,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Redo2,
  Replace,
  Rows2,
  Search,
  Sigma,
  Star,
  Undo2,
  X,
} from 'lucide-react';
import { MOTION_TOKENS } from '../../styles/tokens';
import { GlassButton } from '../glass/GlassButton';
import { LiquidGlass } from '../glass/LiquidGlass';
import '../../styles/formulaStudio.css';
import {
  BALANCED_INLINE_SHORTCUTS,
  FORMULA_CATEGORIES,
  FORMULA_FORMATS,
  FORMULA_ITEMS_BY_ID,
  MATRIX_ENV_OPTIONS,
  buildMatrixMathLiveSnippet,
  normalizeMathLiveLatex,
  prepareLatexForPreview,
  renderKatexSafe,
  searchFormulaItems,
  toMathLiveSnippet,
  type FormulaCategoryId,
  type FormulaFormat,
  type FormulaItem,
  type MatrixEnv,
} from './formulaCatalog';

const BOUNDS_STORAGE_KEY = 'prismtex.formulaStudio.bounds';
const RECENTS_STORAGE_KEY = 'prismtex.formulaStudio.recents';
const FAVORITES_STORAGE_KEY = 'prismtex.formulaStudio.favorites';

const DEFAULT_WIDTH = 720;
const DEFAULT_HEIGHT = 568;
const MIN_WIDTH = 560;
const MIN_HEIGHT = 440;
const MAX_RECENTS = 12;
const VIEWPORT_MARGIN = 8;

type MathStudioCommand =
  | 'undo'
  | 'redo'
  | 'addRowAfter'
  | 'removeRow'
  | 'addColumnAfter'
  | 'removeColumn';

interface StudioBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ExistingFormulaMatch {
  from: number;
  to: number;
  latex: string;
  format: FormulaFormat;
}

export interface FormulaCommitOptions {
  keepOpen?: boolean;
}

export interface FormulaEditorModalProps {
  open: boolean;
  initialLatex: string;
  initialFormat: FormulaFormat;
  cursorPos: { line: number; col: number };
  existingFormula?: ExistingFormulaMatch | null;
  onInsertAtCursor: (latex: string, format: FormulaFormat, opts?: FormulaCommitOptions) => void;
  onReplaceExisting?: (
    latex: string,
    format: FormulaFormat,
    range: { from: number; to: number },
    opts?: FormulaCommitOptions
  ) => void;
  onStartPickPosition: (latex: string, format: FormulaFormat) => void;
  onClose: () => void;
}

function configureMathLiveGlobals(): void {
  MathfieldElement.fontsDirectory = './mathlive-fonts';
  MathfieldElement.soundsDirectory = null;
}

configureMathLiveGlobals();

function clampBounds(bounds: StudioBounds): StudioBounds {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
  const maxW = Math.max(MIN_WIDTH, Math.floor(vw * 0.92));
  const maxH = Math.max(MIN_HEIGHT, Math.floor(vh * 0.88));
  const width = Math.min(Math.max(MIN_WIDTH, Math.round(bounds.width)), maxW);
  const height = Math.min(Math.max(MIN_HEIGHT, Math.round(bounds.height)), maxH);
  const maxX = Math.max(VIEWPORT_MARGIN, vw - width - VIEWPORT_MARGIN);
  const maxY = Math.max(VIEWPORT_MARGIN, vh - height - VIEWPORT_MARGIN);
  const x = Math.min(Math.max(VIEWPORT_MARGIN, Math.round(bounds.x)), maxX);
  const y = Math.min(Math.max(VIEWPORT_MARGIN, Math.round(bounds.y)), maxY);
  return { x, y, width, height };
}

function loadInitialBounds(): StudioBounds {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
  const fallback: StudioBounds = {
    x: (vw - DEFAULT_WIDTH) / 2,
    y: Math.max(58, (vh - DEFAULT_HEIGHT) / 2 - 8),
    width: DEFAULT_WIDTH,
    height: DEFAULT_HEIGHT,
  };
  try {
    const raw = localStorage.getItem(BOUNDS_STORAGE_KEY);
    if (!raw) return clampBounds(fallback);
    const parsed = JSON.parse(raw) as Partial<StudioBounds>;
    if (
      typeof parsed.x === 'number' &&
      typeof parsed.y === 'number' &&
      typeof parsed.width === 'number' &&
      typeof parsed.height === 'number'
    ) {
      return clampBounds({
        x: parsed.x,
        y: parsed.y,
        width: parsed.width,
        height: parsed.height,
      });
    }
  } catch {
    // ignore storage errors
  }
  return clampBounds(fallback);
}

function saveBounds(bounds: StudioBounds): void {
  try {
    localStorage.setItem(BOUNDS_STORAGE_KEY, JSON.stringify(bounds));
  } catch {
    // ignore storage errors
  }
}

function loadIdList(key: string, maxLen?: number): string[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = parsed.filter((id): id is string => typeof id === 'string' && FORMULA_ITEMS_BY_ID.has(id));
    return typeof maxLen === 'number' ? valid.slice(0, maxLen) : valid;
  } catch {
    return [];
  }
}

function saveIdList(key: string, ids: string[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(ids));
  } catch {
    // ignore storage errors
  }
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
  const [searchQuery, setSearchQuery] = useState('');
  const [matrixRows, setMatrixRows] = useState(2);
  const [matrixCols, setMatrixCols] = useState(2);
  const [matrixEnv, setMatrixEnv] = useState<MatrixEnv>('pmatrix');
  const [sourceExpanded, setSourceExpanded] = useState(true);
  const [pinned, setPinned] = useState(false);
  const [copied, setCopied] = useState(false);
  const [recentIds, setRecentIds] = useState<string[]>(() => loadIdList(RECENTS_STORAGE_KEY, MAX_RECENTS));
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => loadIdList(FAVORITES_STORAGE_KEY));
  const [bounds, setBounds] = useState<StudioBounds>(() => loadInitialBounds());

  const studioRef = useRef<HTMLDivElement | null>(null);
  const mathHostRef = useRef<HTMLDivElement | null>(null);
  const mathfieldRef = useRef<MathfieldElement | null>(null);
  const sourceTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const skipFocusRestoreRef = useRef(false);
  const isSyncingRef = useRef(false);
  const copyTimerRef = useRef<number | null>(null);
  const lastExternalFormulaKeyRef = useRef<string | null>(null);
  const boundsRef = useRef(bounds);
  boundsRef.current = bounds;
  const dragStateRef = useRef<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const resizeStateRef = useRef<{
    startX: number;
    startY: number;
    originW: number;
    originH: number;
  } | null>(null);

  // Focus & bounds clamp when opening/closing
  useEffect(() => {
    if (open) {
      skipFocusRestoreRef.current = false;
      previousFocusRef.current = document.activeElement as HTMLElement | null;
      setBounds((prev) => clampBounds(prev));
      setLatex(initialLatex);
      setFormat(initialFormat);
      setSearchQuery('');
    } else if (previousFocusRef.current) {
      const target = previousFocusRef.current;
      previousFocusRef.current = null;
      if (!skipFocusRestoreRef.current) {
        requestAnimationFrame(() => target.focus());
      }
      skipFocusRestoreRef.current = false;
    }
  }, [open, initialLatex, initialFormat]);

  // Keep studio clamped if viewport shrinks
  useEffect(() => {
    if (!open) return;
    const onResize = () => {
      setBounds((prev) => {
        const next = clampBounds(prev);
        if (
          next.x === prev.x &&
          next.y === prev.y &&
          next.width === prev.width &&
          next.height === prev.height
        ) {
          return prev;
        }
        saveBounds(next);
        return next;
      });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [open]);

  // Clean up copy feedback timer
  useEffect(() => {
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  // Mount MathLive `<math-field>` imperatively inside the studio canvas
  useEffect(() => {
    if (!open) return;
    const host = mathHostRef.current;
    if (!host) return;

    configureMathLiveGlobals();
    const mf = new MathfieldElement();
    mf.className = 'formula-studio-mathfield';
    mf.setAttribute('aria-label', 'WYSIWYG 公式画布');
    mf.setAttribute('math-virtual-keyboard-policy', 'manual');

    // Mount into DOM BEFORE calling setValue/getValue or configuring runtime options
    // (MathLive 0.111 throws "Mathfield not mounted" if setValue runs detached).
    host.innerHTML = '';
    host.appendChild(mf);
    mathfieldRef.current = mf;

    mf.mathVirtualKeyboardPolicy = 'manual';
    mf.smartFence = true;
    mf.smartMode = false;
    mf.smartSuperscript = true;
    mf.removeExtraneousParentheses = false;
    mf.inlineShortcuts = BALANCED_INLINE_SHORTCUTS;
    mf.menuItems = [];

    isSyncingRef.current = true;
    if (initialLatex) {
      mf.setValue(initialLatex, { silenceNotifications: true });
    }
    queueMicrotask(() => {
      isSyncingRef.current = false;
    });

    const handleMathInput = () => {
      if (isSyncingRef.current || !mf.isConnected) return;
      const raw = mf.getValue('latex-without-placeholders');
      const normalized = normalizeMathLiveLatex(raw);
      isSyncingRef.current = true;
      setLatex(normalized);
      queueMicrotask(() => {
        isSyncingRef.current = false;
      });
    };

    mf.addEventListener('input', handleMathInput);

    requestAnimationFrame(() => {
      if (mathfieldRef.current === mf && mf.isConnected) {
        mf.focus();
      }
    });

    return () => {
      mf.removeEventListener('input', handleMathInput);
      if (mathfieldRef.current === mf) {
        mathfieldRef.current = null;
      }
      if (host.contains(mf)) {
        host.removeChild(mf);
      }
    };
    // Only re-create when modal opens/closes; external initialLatex updates handled below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Sync external initialLatex updates while the studio stays open (e.g. double-clicking another formula)
  useEffect(() => {
    if (!open) {
      lastExternalFormulaKeyRef.current = null;
      return;
    }
    const key = existingFormula
      ? `${existingFormula.from}:${existingFormula.to}:${initialLatex}`
      : `new:${initialLatex}`;
    if (lastExternalFormulaKeyRef.current === null) {
      lastExternalFormulaKeyRef.current = key;
      return;
    }
    if (lastExternalFormulaKeyRef.current === key) return;
    lastExternalFormulaKeyRef.current = key;
    // Do not repopulate when existingFormula clears after a pinned commit
    if (!existingFormula && !initialLatex) return;
    if (!existingFormula) return;

    const mf = mathfieldRef.current;
    if (!mf || !mf.isConnected) return;
    isSyncingRef.current = true;
    mf.setValue(initialLatex || '', { silenceNotifications: true });
    setLatex(initialLatex);
    setFormat(initialFormat);
    queueMicrotask(() => {
      isSyncingRef.current = false;
    });
    requestAnimationFrame(() => mf.focus());
  }, [open, initialLatex, initialFormat, existingFormula]);

  const handleSourceChange = useCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const nextVal = e.target.value;
    setLatex(nextVal);
    const mf = mathfieldRef.current;
    if (!mf || !mf.isConnected) return;
    isSyncingRef.current = true;
    try {
      mf.setValue(nextVal, { silenceNotifications: true });
    } catch {
      // Incomplete LaTeX while typing is tolerated gracefully
    }
    queueMicrotask(() => {
      isSyncingRef.current = false;
    });
  }, []);

  const syncFromMathfield = useCallback((mf: MathfieldElement) => {
    const normalized = normalizeMathLiveLatex(mf.getValue('latex-without-placeholders'));
    isSyncingRef.current = true;
    setLatex(normalized);
    queueMicrotask(() => {
      isSyncingRef.current = false;
    });
  }, []);

  const executeMathCommand = useCallback(
    (command: MathStudioCommand) => {
      const mf = mathfieldRef.current;
      if (!mf) return;
      mf.executeCommand(command);
      syncFromMathfield(mf);
      mf.focus();
    },
    [syncFromMathfield]
  );

  const insertMathLiveSnippet = useCallback(
    (snippet: string) => {
      const mf = mathfieldRef.current;
      if (!mf) {
        setLatex((prev) => `${prev}${snippet.replace(/#@|#\?/g, '')}`);
        return;
      }
      mf.focus();
      mf.insert(snippet, {
        format: 'latex',
        mode: 'math',
        focus: true,
        selectionMode: 'placeholder',
      });
      syncFromMathfield(mf);
    },
    [syncFromMathfield]
  );

  const clearCanvas = useCallback(() => {
    const mf = mathfieldRef.current;
    isSyncingRef.current = true;
    setLatex('');
    if (mf) {
      mf.setValue('', { silenceNotifications: true });
      mf.focus();
      requestAnimationFrame(() => mf.focus());
    }
    queueMicrotask(() => {
      isSyncingRef.current = false;
    });
  }, []);

  const handleCopyLatex = useCallback(async () => {
    const trimmed = latex.trim();
    if (!trimmed) return;
    try {
      await navigator.clipboard.writeText(trimmed);
      setCopied(true);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Fallback via hidden selection not needed in Electron Chromium
    }
  }, [latex]);

  const recordRecent = useCallback((itemId: string) => {
    setRecentIds((prev) => {
      const next = [itemId, ...prev.filter((id) => id !== itemId)].slice(0, MAX_RECENTS);
      saveIdList(RECENTS_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const toggleFavorite = useCallback((itemId: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setFavoriteIds((prev) => {
      const next = prev.includes(itemId) ? prev.filter((id) => id !== itemId) : [itemId, ...prev];
      saveIdList(FAVORITES_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const handleItemClick = useCallback(
    (item: FormulaItem) => {
      recordRecent(item.id);
      insertMathLiveSnippet(toMathLiveSnippet(item));
    },
    [insertMathLiveSnippet, recordRecent]
  );

  const handleGenerateMatrix = useCallback(() => {
    const snippet = buildMatrixMathLiveSnippet(matrixRows, matrixCols, matrixEnv);
    insertMathLiveSnippet(snippet);
  }, [insertMathLiveSnippet, matrixCols, matrixEnv, matrixRows]);

  const closeAndRestoreFocus = useCallback(() => {
    onClose();
  }, [onClose]);

  const handleDirectCommit = useCallback(() => {
    const trimmed = latex.trim();
    if (!trimmed) return;
    const opts: FormulaCommitOptions = { keepOpen: pinned };
    if (!pinned) {
      skipFocusRestoreRef.current = true;
    }
    if (existingFormula && onReplaceExisting) {
      onReplaceExisting(
        trimmed,
        format,
        { from: existingFormula.from, to: existingFormula.to },
        opts
      );
    } else {
      onInsertAtCursor(trimmed, format, opts);
    }
    if (pinned) {
      clearCanvas();
    }
  }, [clearCanvas, existingFormula, format, latex, onInsertAtCursor, onReplaceExisting, pinned]);

  const handleInsertDirect = useCallback(() => {
    const trimmed = latex.trim();
    if (!trimmed) return;
    const opts: FormulaCommitOptions = { keepOpen: pinned };
    if (!pinned) {
      skipFocusRestoreRef.current = true;
    }
    onInsertAtCursor(trimmed, format, opts);
    if (pinned) {
      clearCanvas();
    }
  }, [clearCanvas, format, latex, onInsertAtCursor, pinned]);

  const handleReplace = useCallback(() => {
    const trimmed = latex.trim();
    if (!trimmed || !existingFormula || !onReplaceExisting) return;
    const opts: FormulaCommitOptions = { keepOpen: pinned };
    if (!pinned) {
      skipFocusRestoreRef.current = true;
    }
    onReplaceExisting(
      trimmed,
      format,
      { from: existingFormula.from, to: existingFormula.to },
      opts
    );
    if (pinned) {
      clearCanvas();
    }
  }, [clearCanvas, existingFormula, format, latex, onReplaceExisting, pinned]);

  const handlePickPosition = useCallback(() => {
    const trimmed = latex.trim();
    if (!trimmed) return;
    skipFocusRestoreRef.current = true;
    onStartPickPosition(trimmed, format);
  }, [format, latex, onStartPickPosition]);

  // Global keyboard shortcuts while studio is open
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const studio = studioRef.current;
      const path = e.composedPath();
      const insideStudio = studio ? path.includes(studio) : false;

      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        if (!insideStudio) return;
        e.preventDefault();
        e.stopPropagation();
        handleDirectCommit();
        return;
      }

      if (e.key === 'Escape') {
        if (!insideStudio) return;
        // Let MathLive dismiss its own command autocomplete popover before closing the studio
        if (document.querySelector('.ML__popover')) return;
        e.preventDefault();
        e.stopPropagation();
        closeAndRestoreFocus();
      }
    };
    document.addEventListener('keydown', handleKeyDown, true);
    return () => document.removeEventListener('keydown', handleKeyDown, true);
  }, [open, closeAndRestoreFocus, handleDirectCommit]);

  // Drag header bar
  const handleHeaderPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input, textarea, [role="button"]')) return;
    e.preventDefault();
    dragStateRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originX: boundsRef.current.x,
      originY: boundsRef.current.y,
    };

    const onMove = (ev: PointerEvent) => {
      const st = dragStateRef.current;
      if (!st) return;
      const next = clampBounds({
        ...boundsRef.current,
        x: st.originX + (ev.clientX - st.startX),
        y: st.originY + (ev.clientY - st.startY),
      });
      setBounds(next);
    };

    const onUp = () => {
      if (dragStateRef.current) {
        dragStateRef.current = null;
        saveBounds(boundsRef.current);
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }, []);

  // Resize from bottom-right grip
  const handleResizePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    resizeStateRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originW: boundsRef.current.width,
      originH: boundsRef.current.height,
    };

    const onMove = (ev: PointerEvent) => {
      const st = resizeStateRef.current;
      if (!st) return;
      const next = clampBounds({
        ...boundsRef.current,
        width: st.originW + (ev.clientX - st.startX),
        height: st.originH + (ev.clientY - st.startY),
      });
      setBounds(next);
    };

    const onUp = () => {
      if (resizeStateRef.current) {
        resizeStateRef.current = null;
        saveBounds(boundsRef.current);
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }, []);

  const activeCategoryData = useMemo(
    () => FORMULA_CATEGORIES.find((c) => c.id === activeCategory) ?? FORMULA_CATEGORIES[0],
    [activeCategory]
  );

  const searchResults = useMemo(() => searchFormulaItems(searchQuery), [searchQuery]);
  const isSearching = searchQuery.trim().length > 0;

  const favoriteItems = useMemo(
    () => favoriteIds.map((id) => FORMULA_ITEMS_BY_ID.get(id)).filter((x): x is FormulaItem => Boolean(x)),
    [favoriteIds]
  );

  const recentItems = useMemo(
    () =>
      recentIds
        .filter((id) => !favoriteIds.includes(id))
        .map((id) => FORMULA_ITEMS_BY_ID.get(id))
        .filter((x): x is FormulaItem => Boolean(x)),
    [favoriteIds, recentIds]
  );

  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const validationResult = useMemo(() => {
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
          ref={studioRef}
          role="dialog"
          aria-modal="false"
          aria-label="可视化公式工作台"
          initial={{ opacity: 0, scale: 0.96, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0, transition: MOTION_TOKENS.popoverOpen }}
          exit={{ opacity: 0, scale: 0.96, y: 8, transition: MOTION_TOKENS.popoverClose }}
          style={{
            left: `${bounds.x}px`,
            top: `${bounds.y}px`,
            width: `${bounds.width}px`,
            height: `${bounds.height}px`,
          }}
          className="app-no-drag formula-studio-shell liquid-glass-rim fixed z-[85] flex flex-col overflow-hidden rounded-[20px]"
        >
          {/* Draggable Header Bar */}
          <div
            onPointerDown={handleHeaderPointerDown}
            className="formula-studio-header flex shrink-0 items-center justify-between gap-2 border-b border-[var(--divider)] px-4 py-2.5"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--glass-border-strong)] bg-[var(--glass-bg-pill)] text-[var(--accent)]">
                <Sigma className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="truncate text-[13px] font-semibold tracking-tight text-[var(--text-primary)]">
                    可视化公式工作台
                  </span>
                  <span className="font-mono-jb shrink-0 rounded-full border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-[var(--text-secondary)]">
                    {existingFormula ? '编辑已有公式' : `L${cursorPos.line} · C${cursorPos.col}`}
                  </span>
                </div>
                <div className="truncate text-[10.5px] text-[var(--text-muted)]">
                  直接键入 · <span className="font-mono-jb">\</span> 命令补全 · 拖拽标题栏移动
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                aria-pressed={pinned}
                onClick={() => setPinned((v) => !v)}
                title={pinned ? '取消固定（插入后自动关闭）' : '固定窗口 · 连续插入公式'}
                className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-[11px] font-medium transition-colors duration-150 ${
                  pinned
                    ? 'border-[color-mix(in_srgb,var(--accent)_50%,transparent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--glass-border)] bg-[var(--glass-bg-pill)] text-[var(--text-secondary)] hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                {pinned ? <Pin className="h-3 w-3" /> : <PinOff className="h-3 w-3" />}
                <span>{pinned ? '已固定' : '连续插入'}</span>
              </button>

              <button
                type="button"
                onClick={closeAndRestoreFocus}
                aria-label="关闭公式工作台"
                title="关闭 (Esc)"
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Main Workspace Area */}
          <div className="flex min-h-0 flex-1 flex-col gap-2.5 px-4 py-3">
            {/* WYSIWYG MathLive Canvas */}
            <div className="formula-studio-canvas relative shrink-0 overflow-hidden rounded-2xl">
              <div ref={mathHostRef} className="w-full" />

              {!hasContent && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <span className="text-[12px] font-medium text-[var(--text-muted)]">
                    直接输入数学公式，或键入 <span className="font-mono-jb text-[var(--accent)]">\</span> 呼出命令补全（如 <span className="font-mono-jb">\int</span>、<span className="font-mono-jb">\frac</span>、<span className="font-mono-jb">\alpha</span>）
                  </span>
                </div>
              )}

              {/* Subtle Format / Status Corner Badge */}
              <div className="pointer-events-none absolute right-2.5 top-2 flex items-center gap-1.5">
                {validationResult?.hasError ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/12 px-2 py-0.5 text-[10px] font-medium text-[var(--warning)]">
                    <AlertCircle className="h-3 w-3 shrink-0" />
                    <span>语法未闭合或存在未知命令</span>
                  </span>
                ) : hasContent ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                    <CheckCircle2 className="h-3 w-3 shrink-0 text-[var(--success)]" />
                    <span>{currentFormatMeta.shortLabel}</span>
                  </span>
                ) : null}
              </div>
            </div>

            {/* Compact Quick Action Strip: Undo/Redo, Wrap Selection, Matrix Controls, Copy/Clear */}
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-1.5">
              <div className="flex flex-wrap items-center gap-1">
                {/* Undo / Redo */}
                <div className="flex items-center gap-0.5 rounded-lg border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] p-0.5">
                  <button
                    type="button"
                    onClick={() => executeMathCommand('undo')}
                    title="撤销 (Ctrl+Z)"
                    aria-label="撤销"
                    className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-[var(--text-secondary)] transition-colors hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)]"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => executeMathCommand('redo')}
                    title="重做 (Ctrl+Y)"
                    aria-label="重做"
                    className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-[var(--text-secondary)] transition-colors hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)]"
                  >
                    <Redo2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Wrap Selection Helpers */}
                <div className="flex items-center gap-0.5 rounded-lg border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] p-0.5">
                  <button
                    type="button"
                    onClick={() => insertMathLiveSnippet('\\frac{#@}{#?}')}
                    title="用分式包裹选中内容"
                    className="flex h-6 cursor-pointer items-center rounded-md px-1.5 text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)]"
                  >
                    <PaletteGlyph latex="\frac{a}{b}" className="text-[10.5px]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertMathLiveSnippet('\\left( #@ \\right)')}
                    title="用自适应圆括号包裹选中内容"
                    className="font-mono-jb flex h-6 cursor-pointer items-center rounded-md px-1.5 text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)]"
                  >
                    ( )
                  </button>
                  <button
                    type="button"
                    onClick={() => insertMathLiveSnippet('\\sqrt{#@}')}
                    title="用平方根包裹选中内容"
                    className="flex h-6 cursor-pointer items-center rounded-md px-1.5 text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)]"
                  >
                    <PaletteGlyph latex="\sqrt{x}" className="text-[11px]" />
                  </button>
                </div>

                {/* Matrix / Multi-line Quick Row & Column Controls */}
                <div className="flex items-center gap-0.5 rounded-lg border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] p-0.5">
                  <Rows2 className="ml-1 mr-0.5 h-3 w-3 text-[var(--text-muted)]" />
                  <button
                    type="button"
                    onClick={() => executeMathCommand('addRowAfter')}
                    title="在矩阵或对齐环境中增加一行"
                    className="h-6 cursor-pointer rounded-md px-1.5 text-[10.5px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)]"
                  >
                    +行
                  </button>
                  <button
                    type="button"
                    onClick={() => executeMathCommand('removeRow')}
                    title="删除当前行"
                    className="h-6 cursor-pointer rounded-md px-1.5 text-[10.5px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)]"
                  >
                    -行
                  </button>
                  <span className="mx-0.5 h-3.5 w-px bg-[var(--divider)]" />
                  <Columns2 className="mr-0.5 h-3 w-3 text-[var(--text-muted)]" />
                  <button
                    type="button"
                    onClick={() => executeMathCommand('addColumnAfter')}
                    title="在矩阵或对齐环境中增加一列"
                    className="h-6 cursor-pointer rounded-md px-1.5 text-[10.5px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)]"
                  >
                    +列
                  </button>
                  <button
                    type="button"
                    onClick={() => executeMathCommand('removeColumn')}
                    title="删除当前列"
                    className="h-6 cursor-pointer rounded-md px-1.5 text-[10.5px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)]"
                  >
                    -列
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={!hasContent}
                  onClick={handleCopyLatex}
                  title="复制 LaTeX 源码"
                  className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] px-2 text-[10.5px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {copied ? (
                    <>
                      <Check className="h-3 w-3 text-[var(--success)]" />
                      <span className="text-[var(--success)]">已复制</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span>复制</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={!hasContent}
                  onClick={clearCanvas}
                  title="清空画布与源码"
                  className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] px-2 text-[10.5px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Eraser className="h-3 w-3" />
                  <span>清空</span>
                </button>
              </div>
            </div>

            {/* Bidirectional LaTeX Source Bar (expanded by default, collapsible) */}
            <div className="shrink-0 overflow-hidden rounded-xl border border-[var(--glass-border)] bg-[var(--glass-surface-inset)]">
              <button
                type="button"
                onClick={() => setSourceExpanded((v) => !v)}
                className="flex w-full cursor-pointer items-center justify-between px-3 py-1.5 text-[10.5px] font-semibold text-[var(--text-secondary)] transition-colors hover:bg-[var(--glass-bg-pill-hover)]"
              >
                <div className="flex items-center gap-2">
                  <span>LaTeX 源码（双向实时同步）</span>
                  <span
                    className="font-mono-jb text-[9.5px] font-normal text-[var(--text-muted)]"
                    style={{ fontVariantLigatures: 'none' }}
                  >
                    Balanced · &lt;= &gt;= != -&gt; =&gt; +- ~~
                  </span>
                </div>
                {sourceExpanded ? (
                  <ChevronUp className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                )}
              </button>
              {sourceExpanded && (
                <textarea
                  ref={sourceTextareaRef}
                  rows={2}
                  value={latex}
                  onChange={handleSourceChange}
                  placeholder="在此直接编辑 LaTeX，画布将实时同步，例如 \int_0^{\infty} e^{-x^2}\,dx = \frac{\sqrt{\pi}}{2}"
                  spellCheck={false}
                  style={{ fontVariantLigatures: 'none' }}
                  className="font-mono-jb block w-full resize-none select-text border-t border-[var(--divider)] bg-transparent px-3 py-1.5 text-[12px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                />
              )}
            </div>

            {/* Symbol Search + Category Tabs + Palette */}
            <div className="flex min-h-0 flex-1 flex-col gap-1.5">
              {/* Search + Recents/Favorites Strip */}
              <div className="flex shrink-0 items-center gap-2">
                <div className="relative flex w-[210px] shrink-0 items-center">
                  <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[var(--text-muted)]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="搜索符号 / 中文 / \命令"
                    className="h-7 w-full select-text rounded-lg border border-[var(--glass-border)] bg-[var(--glass-surface-inset)] pl-8 pr-6 text-[11px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="清除搜索"
                      className="absolute right-1.5 flex h-4 w-4 cursor-pointer items-center justify-center rounded text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>

                {/* Favorites & Recents Compact Horizontal Strip */}
                <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-0.5">
                  {favoriteItems.length === 0 && recentItems.length === 0 ? (
                    <span className="truncate text-[10.5px] text-[var(--text-muted)]">
                      点击符号自动记入最近使用，悬停符号右上角星标可收藏
                    </span>
                  ) : (
                    <>
                      {favoriteItems.length > 0 && (
                        <Star className="h-3 w-3 shrink-0 fill-amber-400 text-amber-400" />
                      )}
                      {favoriteItems.map((item) => (
                        <button
                          key={`fav-${item.id}`}
                          type="button"
                          onClick={() => handleItemClick(item)}
                          title={`收藏：${item.label} (${item.insertSnippet.replace('#', '')})`}
                          className="formula-studio-tile flex h-6 shrink-0 cursor-pointer items-center justify-center rounded-md px-1.5"
                        >
                          <PaletteGlyph latex={item.previewLatex} className="text-[11px]" />
                        </button>
                      ))}
                      {favoriteItems.length > 0 && recentItems.length > 0 && (
                        <span className="mx-0.5 h-3.5 w-px shrink-0 bg-[var(--divider)]" />
                      )}
                      {recentItems.length > 0 && (
                        <History className="h-3 w-3 shrink-0 text-[var(--text-muted)]" />
                      )}
                      {recentItems.map((item) => (
                        <button
                          key={`rec-${item.id}`}
                          type="button"
                          onClick={() => handleItemClick(item)}
                          title={`最近：${item.label} (${item.insertSnippet.replace('#', '')})`}
                          className="formula-studio-tile flex h-6 shrink-0 cursor-pointer items-center justify-center rounded-md px-1.5"
                        >
                          <PaletteGlyph latex={item.previewLatex} className="text-[11px]" />
                        </button>
                      ))}
                    </>
                  )}
                </div>
              </div>

              {/* Category Tabs (dimmed when searching) */}
              {!isSearching && (
                <div
                  role="tablist"
                  aria-label="公式符号分类"
                  className="grid shrink-0 grid-cols-6 gap-1 rounded-xl border border-[var(--glass-border)] bg-[var(--segmented-track-bg)] p-0.5"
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
                        className={`relative flex h-6 cursor-pointer items-center justify-center rounded-lg px-1 text-[11px] font-medium transition-colors duration-150 ${
                          active
                            ? 'text-[var(--text-primary)]'
                            : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="formula-studio-cat-tab"
                            transition={MOTION_TOKENS.segmented}
                            className="absolute inset-0 rounded-lg border border-[var(--glass-border-strong)] bg-[var(--segmented-thumb-bg)] shadow-[inset_0_1px_0_var(--glass-rim-top)]"
                          />
                        )}
                        <span className="relative z-10 truncate">{cat.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Custom Matrix Generator (visible in Matrices tab when not searching) */}
              {!isSearching && activeCategory === 'matrices' && (
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-surface-inset)] px-2.5 py-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1 text-[11px] font-medium text-[var(--text-secondary)]">
                      <Grid3X3 className="h-3.5 w-3.5 text-[var(--accent)]" />
                      <span>生成矩阵</span>
                    </div>

                    <div className="flex items-center gap-0.5 rounded-lg border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] px-1 py-0.5">
                      <span className="px-0.5 text-[10px] text-[var(--text-muted)]">行</span>
                      <button
                        type="button"
                        onClick={() => setMatrixRows((r) => Math.max(1, r - 1))}
                        disabled={matrixRows <= 1}
                        aria-label="减少行数"
                        className="flex h-4 w-4 cursor-pointer items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--glass-bg-pill-hover)] disabled:opacity-40"
                      >
                        <Minus className="h-2.5 w-2.5" />
                      </button>
                      <span className="font-mono-jb w-3.5 text-center text-[11px] font-semibold tabular-nums text-[var(--text-primary)]">
                        {matrixRows}
                      </span>
                      <button
                        type="button"
                        onClick={() => setMatrixRows((r) => Math.min(6, r + 1))}
                        disabled={matrixRows >= 6}
                        aria-label="增加行数"
                        className="flex h-4 w-4 cursor-pointer items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--glass-bg-pill-hover)] disabled:opacity-40"
                      >
                        <Plus className="h-2.5 w-2.5" />
                      </button>
                    </div>

                    <span className="text-[10.5px] text-[var(--text-muted)]">×</span>

                    <div className="flex items-center gap-0.5 rounded-lg border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] px-1 py-0.5">
                      <span className="px-0.5 text-[10px] text-[var(--text-muted)]">列</span>
                      <button
                        type="button"
                        onClick={() => setMatrixCols((c) => Math.max(1, c - 1))}
                        disabled={matrixCols <= 1}
                        aria-label="减少列数"
                        className="flex h-4 w-4 cursor-pointer items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--glass-bg-pill-hover)] disabled:opacity-40"
                      >
                        <Minus className="h-2.5 w-2.5" />
                      </button>
                      <span className="font-mono-jb w-3.5 text-center text-[11px] font-semibold tabular-nums text-[var(--text-primary)]">
                        {matrixCols}
                      </span>
                      <button
                        type="button"
                        onClick={() => setMatrixCols((c) => Math.min(6, c + 1))}
                        disabled={matrixCols >= 6}
                        aria-label="增加列数"
                        className="flex h-4 w-4 cursor-pointer items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--glass-bg-pill-hover)] disabled:opacity-40"
                      >
                        <Plus className="h-2.5 w-2.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-0.5 rounded-lg border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] p-0.5">
                      {MATRIX_ENV_OPTIONS.map((opt) => {
                        const selected = opt.env === matrixEnv;
                        return (
                          <button
                            key={opt.env}
                            type="button"
                            onClick={() => setMatrixEnv(opt.env)}
                            title={opt.env}
                            className={`font-mono-jb h-5 cursor-pointer rounded px-1.5 text-[10.5px] font-medium transition-colors ${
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
                    <span>插入 {matrixRows}×{matrixCols}</span>
                  </GlassButton>
                </div>
              )}

              {/* Scrollable Palette Grid */}
              <div className="min-h-0 flex-1 overflow-y-auto rounded-xl border border-[var(--glass-border)] bg-[var(--glass-surface-inset)] p-2">
                {isSearching ? (
                  searchResults.length > 0 ? (
                    <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">
                      {searchResults.map((item) => {
                        const isFav = favoriteSet.has(item.id);
                        return (
                          <div key={item.id} className="group relative">
                            <button
                              type="button"
                              onClick={() => handleItemClick(item)}
                              title={`${item.label}  ${item.insertSnippet.replace('#', '')}`}
                              className="formula-studio-tile flex min-h-[50px] w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-xl px-1.5 py-1.5"
                            >
                              <PaletteGlyph latex={item.previewLatex} className="text-[11.5px]" />
                              <span className="max-w-full truncate text-[9.5px] font-medium text-[var(--text-muted)]">
                                {item.label}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => toggleFavorite(item.id, e)}
                              aria-label={isFav ? '取消收藏' : '收藏符号'}
                              className={`absolute right-1 top-1 flex h-4 w-4 cursor-pointer items-center justify-center rounded-full transition-opacity ${
                                isFav
                                  ? 'opacity-100 text-amber-400'
                                  : 'opacity-0 text-[var(--text-muted)] hover:text-amber-400 group-hover:opacity-100'
                              }`}
                            >
                              <Star className={`h-2.5 w-2.5 ${isFav ? 'fill-amber-400' : ''}`} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="flex h-full min-h-[84px] items-center justify-center text-[11.5px] text-[var(--text-muted)]">
                      未找到匹配「{searchQuery}」的符号或模板
                    </div>
                  )
                ) : activeCategory === 'structures' ? (
                  <div className="grid grid-cols-5 gap-1.5">
                    {activeCategoryData.items.map((item) => {
                      const isFav = favoriteSet.has(item.id);
                      return (
                        <div key={item.id} className="group relative">
                          <button
                            type="button"
                            onClick={() => handleItemClick(item)}
                            title={`${item.label}  ${item.insertSnippet.replace('#', '')}`}
                            className="formula-studio-tile flex min-h-[50px] w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-xl px-1.5 py-1.5"
                          >
                            <PaletteGlyph latex={item.previewLatex} className="text-[11.5px]" />
                            <span className="max-w-full truncate text-[9.5px] font-medium text-[var(--text-muted)]">
                              {item.label}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => toggleFavorite(item.id, e)}
                            aria-label={isFav ? '取消收藏' : '收藏符号'}
                            className={`absolute right-1 top-1 flex h-4 w-4 cursor-pointer items-center justify-center rounded-full transition-opacity ${
                              isFav
                                ? 'opacity-100 text-amber-400'
                                : 'opacity-0 text-[var(--text-muted)] hover:text-amber-400 group-hover:opacity-100'
                            }`}
                          >
                            <Star className={`h-2.5 w-2.5 ${isFav ? 'fill-amber-400' : ''}`} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : activeCategory === 'matrices' ? (
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                    {activeCategoryData.items.map((item) => {
                      const isFav = favoriteSet.has(item.id);
                      return (
                        <div key={item.id} className="group relative">
                          <button
                            type="button"
                            onClick={() => handleItemClick(item)}
                            title={item.label}
                            className="formula-studio-tile flex min-h-[62px] w-full cursor-pointer flex-col items-center justify-center gap-1 overflow-hidden rounded-xl px-2 py-2"
                          >
                            <PaletteGlyph latex={item.previewLatex} className="text-[10px]" />
                            <span className="max-w-full truncate text-[9.5px] font-medium text-[var(--text-muted)]">
                              {item.label}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => toggleFavorite(item.id, e)}
                            aria-label={isFav ? '取消收藏' : '收藏'}
                            className={`absolute right-1 top-1 flex h-4 w-4 cursor-pointer items-center justify-center rounded-full transition-opacity ${
                              isFav
                                ? 'opacity-100 text-amber-400'
                                : 'opacity-0 text-[var(--text-muted)] hover:text-amber-400 group-hover:opacity-100'
                            }`}
                          >
                            <Star className={`h-2.5 w-2.5 ${isFav ? 'fill-amber-400' : ''}`} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : activeCategory === 'greek' || activeCategory === 'operators' ? (
                  <div className="grid grid-cols-9 gap-1.5">
                    {activeCategoryData.items.map((item) => {
                      const isFav = favoriteSet.has(item.id);
                      return (
                        <div key={item.id} className="group relative">
                          <button
                            type="button"
                            onClick={() => handleItemClick(item)}
                            title={`${item.label} (${item.insertSnippet})`}
                            className="formula-studio-tile flex h-9 w-full cursor-pointer items-center justify-center rounded-xl"
                          >
                            <PaletteGlyph latex={item.previewLatex} className="text-[13px]" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => toggleFavorite(item.id, e)}
                            aria-label={isFav ? '取消收藏' : '收藏'}
                            className={`absolute right-0.5 top-0.5 flex h-3.5 w-3.5 cursor-pointer items-center justify-center rounded-full transition-opacity ${
                              isFav
                                ? 'opacity-100 text-amber-400'
                                : 'opacity-0 text-[var(--text-muted)] hover:text-amber-400 group-hover:opacity-100'
                            }`}
                          >
                            <Star className={`h-2 w-2 ${isFav ? 'fill-amber-400' : ''}`} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : activeCategory === 'functions' ? (
                  <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-8">
                    {activeCategoryData.items.map((item) => {
                      const isFav = favoriteSet.has(item.id);
                      return (
                        <div key={item.id} className="group relative">
                          <button
                            type="button"
                            onClick={() => handleItemClick(item)}
                            title={`${item.label} (${item.insertSnippet.replace('#', '')})`}
                            className="formula-studio-tile flex h-9 w-full cursor-pointer items-center justify-center rounded-xl px-1"
                          >
                            <PaletteGlyph latex={item.previewLatex} className="text-[12.5px]" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => toggleFavorite(item.id, e)}
                            aria-label={isFav ? '取消收藏' : '收藏'}
                            className={`absolute right-0.5 top-0.5 flex h-3.5 w-3.5 cursor-pointer items-center justify-center rounded-full transition-opacity ${
                              isFav
                                ? 'opacity-100 text-amber-400'
                                : 'opacity-0 text-[var(--text-muted)] hover:text-amber-400 group-hover:opacity-100'
                            }`}
                          >
                            <Star className={`h-2 w-2 ${isFav ? 'fill-amber-400' : ''}`} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {activeCategoryData.items.map((item) => {
                      const isFav = favoriteSet.has(item.id);
                      return (
                        <div key={item.id} className="group relative">
                          <button
                            type="button"
                            onClick={() => handleItemClick(item)}
                            title={item.insertSnippet}
                            className="formula-studio-tile flex min-h-[54px] w-full cursor-pointer flex-col items-start justify-center gap-1 overflow-hidden rounded-xl px-3 py-2 text-left"
                          >
                            <span className="text-[10.5px] font-semibold text-[var(--text-secondary)]">
                              {item.label}
                            </span>
                            <div className="max-w-full overflow-hidden text-ellipsis whitespace-nowrap">
                              <PaletteGlyph latex={item.previewLatex} className="text-[10.5px]" />
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => toggleFavorite(item.id, e)}
                            aria-label={isFav ? '取消收藏' : '收藏'}
                            className={`absolute right-1.5 top-1.5 flex h-4 w-4 cursor-pointer items-center justify-center rounded-full transition-opacity ${
                              isFav
                                ? 'opacity-100 text-amber-400'
                                : 'opacity-0 text-[var(--text-muted)] hover:text-amber-400 group-hover:opacity-100'
                            }`}
                          >
                            <Star className={`h-2.5 w-2.5 ${isFav ? 'fill-amber-400' : ''}`} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Footer Format Selector & Commit Bar */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[var(--divider)] px-4 py-2.5 pr-6">
            <div className="grid grid-cols-4 gap-0.5 rounded-xl border border-[var(--glass-border)] bg-[var(--segmented-track-bg)] p-0.5">
              {FORMULA_FORMATS.map((opt) => {
                const active = opt.id === format;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFormat(opt.id)}
                    className={`relative flex h-6 cursor-pointer items-center justify-center rounded-lg px-2 text-[10.5px] font-medium transition-colors duration-150 ${
                      active
                        ? 'text-[var(--text-primary)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="formula-studio-format-tab"
                        transition={MOTION_TOKENS.segmented}
                        className="absolute inset-0 rounded-lg border border-[var(--glass-border-strong)] bg-[var(--segmented-thumb-bg)] shadow-[inset_0_1px_0_var(--glass-rim-top)]"
                      />
                    )}
                    <span className="relative z-10 whitespace-nowrap">{opt.shortLabel}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5">
              <GlassButton
                variant="subtle"
                size="sm"
                disabled={!hasContent}
                onClick={handlePickPosition}
                title="在代码区点击任意精确位置插入公式"
              >
                <Crosshair className="h-3.5 w-3.5" />
                <span>选定位置插入</span>
              </GlassButton>

              {existingFormula && onReplaceExisting ? (
                <>
                  <GlassButton
                    variant="subtle"
                    size="sm"
                    disabled={!hasContent}
                    onClick={handleInsertDirect}
                    title="在当前光标位置另行插入"
                  >
                    <CornerDownLeft className="h-3.5 w-3.5" />
                    <span>另行插入</span>
                  </GlassButton>
                  <GlassButton
                    variant="primary"
                    size="sm"
                    disabled={!hasContent}
                    onClick={handleReplace}
                    title="用当前公式替换原公式 (Ctrl+Enter)"
                  >
                    <Replace className="h-3.5 w-3.5" />
                    <span>替换当前公式</span>
                  </GlassButton>
                </>
              ) : (
                <GlassButton
                  variant="primary"
                  size="sm"
                  disabled={!hasContent}
                  onClick={handleInsertDirect}
                  title="在当前光标位置插入公式 (Ctrl+Enter)"
                >
                  <CornerDownLeft className="h-3.5 w-3.5" />
                  <span>插入公式</span>
                </GlassButton>
              )}
            </div>
          </div>

          {/* Bottom-Right Resize Grip */}
          <div
            role="presentation"
            title="拖拽调整窗口大小"
            onPointerDown={handleResizePointerDown}
            className="formula-studio-resize-grip"
          />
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
