import React, { useEffect, useImperativeHandle, useRef } from 'react';
import { Compartment, EditorState, StateEffect, StateField } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers as cmLineNumbers,
  type DecorationSet,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
} from '@codemirror/autocomplete';
import {
  bracketMatching,
  foldGutter,
  foldKeymap,
  foldedRanges,
  unfoldEffect,
} from '@codemirror/language';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import { setDiagnostics, type Diagnostic } from '@codemirror/lint';
import type {
  AppSettings,
  DiagnosticItem,
  MathPreviewMode,
  SyncBlockKind,
} from '../../../shared/types';
import { latexCompletions, latexFoldService, latexLanguage } from './latexLanguage';
import { katexPreviewExtension } from './katexExtension';
import { focusModeExtension } from './focusModeExtension';
import { indentGuidesExtension } from './indentGuidesExtension';
import { getEditorTheme, setSyncFlashLine, syncFlashField } from './editorThemes';
import { wrapFormulaLatex, type FormulaFormat } from './formulaCatalog';

const setPickHoverLine = StateEffect.define<number | null>();

const pickHoverField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco, tr) {
    let next = deco.map(tr.changes);
    for (const e of tr.effects) {
      if (e.is(setPickHoverLine)) {
        if (e.value === null) {
          next = Decoration.none;
        } else {
          const safeLine = Math.min(Math.max(1, e.value), tr.state.doc.lines);
          const line = tr.state.doc.line(safeLine);
          next = Decoration.set([
            Decoration.line({ class: 'cm-pick-hover-line' }).range(line.from),
          ]);
        }
      }
    }
    return next;
  },
  provide: (f) => EditorView.decorations.from(f),
});

const FORMULA_DETECT_RE = new RegExp(
  [
    `(?<verbatim>\\\\begin\\{(?<venv>verbatim|lstlisting|minted)\\*?\\}[\\s\\S]*?\\\\end\\{\\k<venv>\\*?\\})`,
    `(?<verb>\\\\verb\\*?(?<vdelim>[^a-zA-Z\\s])[^\\n]*?\\k<vdelim>)`,
    `(?<comment>(?<!\\\\)(?:\\\\\\\\)*%[^\\n]*)`,
    `\\$\\$(?<ddollar>[\\s\\S]+?)\\$\\$`,
    `\\\\\\[(?<dbracket>[\\s\\S]+?)\\\\\\]`,
    `\\\\begin\\{(?<env>equation\\*?|align\\*?|displaymath)\\}(?<envbody>[\\s\\S]+?)\\\\end\\{\\k<env>\\}`,
    `\\\\\\((?<iparen>[^\\n]+?)\\\\\\)`,
    `(?<!\\\\|\\$)\\$(?!\\$)(?<idollar>(?:\\\\\\$|[^$\\n])+?)(?<!\\\\)\\$(?!\\$)`,
  ].join('|'),
  'g'
);

function dedentFormulaBody(raw: string): string {
  const lines = raw.replace(/^\r?\n/, '').replace(/\r?\n[ \t]*$/, '').split(/\r?\n/);
  const nonEmpty = lines.filter((l) => l.trim().length > 0);
  if (nonEmpty.length === 0) return '';
  const minIndent = nonEmpty.reduce((min, l) => {
    const m = l.match(/^[ \t]*/);
    return Math.min(min, m ? m[0].length : 0);
  }, Infinity);
  if (!Number.isFinite(minIndent) || minIndent === 0) {
    return lines.join('\n').trim();
  }
  return lines
    .map((l) => (l.length >= minIndent ? l.slice(minIndent) : l.trimStart()))
    .join('\n')
    .trim();
}

function detectFormulaAtOffset(
  text: string,
  offset: number
): { from: number; to: number; latex: string; format: FormulaFormat } | null {
  if (text.length > 200_000) return null;
  FORMULA_DETECT_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = FORMULA_DETECT_RE.exec(text)) !== null) {
    const g = m.groups;
    if (!g || g.verbatim !== undefined || g.verb !== undefined || g.comment !== undefined) {
      continue;
    }
    const from = m.index;
    const to = m.index + m[0].length;
    if (offset < from || offset > to) {
      if (from > offset) break;
      continue;
    }

    if (g.ddollar !== undefined) {
      return { from, to, latex: dedentFormulaBody(g.ddollar), format: 'display' };
    }
    if (g.dbracket !== undefined) {
      return { from, to, latex: dedentFormulaBody(g.dbracket), format: 'display' };
    }
    if (g.env !== undefined && g.envbody !== undefined) {
      const format: FormulaFormat = g.env.startsWith('align')
        ? 'align'
        : g.env.startsWith('equation')
          ? 'equation'
          : 'display';
      return { from, to, latex: dedentFormulaBody(g.envbody), format };
    }
    if (g.iparen !== undefined) {
      return { from, to, latex: g.iparen.trim(), format: 'inline' };
    }
    if (g.idollar !== undefined) {
      return { from, to, latex: g.idollar.trim(), format: 'inline' };
    }
  }
  return null;
}

export interface LatexEditorHandle {
  jumpToLine: (
    line: number,
    column?: number,
    endLine?: number,
    kind?: SyncBlockKind
  ) => { x: number; y: number } | null;
  flashLineRange: (startLine: number, endLine: number, kind?: SyncBlockKind) => void;
  getCursorLineAndCoords: () => { line: number; coords: { x: number; y: number } | null };
  getCursorPosition: () => { offset: number; line: number; col: number };
  getFormulaAtCursor: () => { from: number; to: number; latex: string; format: FormulaFormat } | null;
  insertFormula: (
    rawLatex: string,
    format: FormulaFormat,
    target?: { offset: number } | { replaceFrom: number; replaceTo: number }
  ) => { line: number } | null;
  focus: () => void;
}

interface LatexEditorProps {
  value: string;
  filePath: string;
  settings: AppSettings;
  diagnostics: DiagnosticItem[];
  ignoreWarnings?: boolean;
  onChange: (val: string) => void;
  onSave: () => void;
  onForwardSync: (line: number, coords: { x: number; y: number } | null) => void;
  pickInsertMode?: boolean;
  onPickInsert?: (pos: { offset: number; line: number; col: number }) => void;
  onPickHover?: (pos: { line: number; col: number } | null) => void;
  onOpenFormulaEditor?: () => void;
  onEditExistingFormula?: (match: {
    from: number;
    to: number;
    latex: string;
    format: FormulaFormat;
  }) => void;
}

function resolveMathPreviewMode(settings: AppSettings): MathPreviewMode {
  return settings.mathPreviewMode ?? (settings.katexPreview ? 'live' : 'source');
}

export const LatexEditor = React.forwardRef<LatexEditorHandle, LatexEditorProps>(
  (
    {
      value,
      filePath,
      settings,
      diagnostics,
      ignoreWarnings,
      onChange,
      onSave,
      onForwardSync,
      pickInsertMode = false,
      onPickInsert,
      onPickHover,
      onOpenFormulaEditor,
      onEditExistingFormula,
    },
    ref
  ) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const viewRef = useRef<EditorView | null>(null);
    const flashTokenRef = useRef(0);
    const flashTimerRef = useRef<number | null>(null);
    const skipNextOnChangeRef = useRef(false);
    const lastPickHoverLineRef = useRef<number | null>(null);
    const lastMathWidgetClickAtRef = useRef<number>(0);

    const onChangeRef = useRef(onChange);
    const onSaveRef = useRef(onSave);
    const onForwardSyncRef = useRef(onForwardSync);
    const pickInsertModeRef = useRef(pickInsertMode);
    const onPickInsertRef = useRef(onPickInsert);
    const onPickHoverRef = useRef(onPickHover);
    const onOpenFormulaEditorRef = useRef(onOpenFormulaEditor);
    const onEditExistingFormulaRef = useRef(onEditExistingFormula);
    onChangeRef.current = onChange;
    onSaveRef.current = onSave;
    onForwardSyncRef.current = onForwardSync;
    pickInsertModeRef.current = pickInsertMode;
    onPickInsertRef.current = onPickInsert;
    onPickHoverRef.current = onPickHover;
    onOpenFormulaEditorRef.current = onOpenFormulaEditor;
    onEditExistingFormulaRef.current = onEditExistingFormula;

    const compartmentsRef = useRef({
      theme: new Compartment(),
      typography: new Compartment(),
      wrap: new Compartment(),
      lineNumbers: new Compartment(),
      indentGuides: new Compartment(),
      folding: new Compartment(),
      katex: new Compartment(),
      focus: new Compartment(),
    });

    const buildTypographyExt = (s: AppSettings) =>
      EditorView.theme({
        '&': {
          '--cm-line-height': `${s.lineHeight}`,
        },
        '.cm-scroller': {
          fontSize: `${s.fontSize}px`,
          lineHeight: `${s.lineHeight}`,
          fontVariantLigatures: s.ligatures ? 'contextual common-ligatures' : 'none',
          fontFeatureSettings: s.ligatures ? '"liga" 1, "calt" 1' : '"liga" 0, "calt" 0',
        },
      });

    useImperativeHandle(ref, () => ({
      jumpToLine(line: number, column = 0, endLine?: number, kind?: SyncBlockKind) {
        const view = viewRef.current;
        if (!view) return null;
        const totalLines = view.state.doc.lines;
        const safeStart = Math.min(Math.max(1, line), totalLines);
        const safeEnd =
          endLine !== undefined ? Math.min(Math.max(safeStart, endLine), totalLines) : safeStart;
        const isBlock = safeEnd > safeStart || (kind !== undefined && kind !== 'line');

        const startLineObj = view.state.doc.line(safeStart);
        const endLineObj = view.state.doc.line(safeEnd);
        const pos = isBlock
          ? startLineObj.from
          : Math.min(startLineObj.from + Math.max(0, column), startLineObj.to);

        // Unfold any folded regions overlapping the target line or block
        const unfoldEffects: StateEffect<{ from: number; to: number }>[] = [];
        try {
          const folded = foldedRanges(view.state);
          folded.between(startLineObj.from, endLineObj.to, (from, to) => {
            unfoldEffects.push(unfoldEffect.of({ from, to }));
          });
        } catch {
          // ignore if folding extension is disabled
        }
        if (unfoldEffects.length > 0) {
          view.dispatch({ effects: unfoldEffects });
        }

        const token = ++flashTokenRef.current;
        const startBlock = view.lineBlockAt(startLineObj.from);
        const endBlock = view.lineBlockAt(endLineObj.from);
        const scroller = view.scrollDOM;
        const viewHeight = scroller.clientHeight || 420;
        const maxScrollTop = Math.max(0, scroller.scrollHeight - viewHeight);
        const approxLineH = Math.max(18, view.defaultLineHeight || 22);
        const blockHeight = Math.max(approxLineH, endBlock.bottom - startBlock.top);

        let scrollEffect: StateEffect<unknown>;
        let predictedScrollTop: number;

        if (isBlock && safeEnd > safeStart) {
          if (blockHeight <= viewHeight * 0.78) {
            // Fits comfortably: center the midpoint of the block
            const midLineNo = Math.floor((safeStart + safeEnd) / 2);
            const midPos = view.state.doc.line(midLineNo).from;
            scrollEffect = EditorView.scrollIntoView(midPos, { y: 'center' });
            predictedScrollTop = Math.min(
              maxScrollTop,
              Math.max(0, (startBlock.top + endBlock.bottom) * 0.5 - viewHeight * 0.5)
            );
          } else {
            // Taller than viewport: align startLine near the top with ~2 lines of context
            const topMargin = Math.round(approxLineH * 2);
            scrollEffect = EditorView.scrollIntoView(startLineObj.from, {
              y: 'start',
              yMargin: topMargin,
            });
            predictedScrollTop = Math.min(maxScrollTop, Math.max(0, startBlock.top - topMargin));
          }
        } else {
          scrollEffect = EditorView.scrollIntoView(pos, { y: 'center' });
          predictedScrollTop = Math.min(
            maxScrollTop,
            Math.max(0, (startBlock.top + startBlock.bottom) * 0.5 - viewHeight * 0.5)
          );
        }

        // Selecting `pos` also reveals raw LaTeX if the target line was inside a rendered KaTeX block
        view.dispatch({
          selection: { anchor: pos },
          effects: [
            scrollEffect,
            setSyncFlashLine.of({
              startLine: safeStart,
              endLine: safeEnd,
              token,
              kind: kind ?? (isBlock ? 'block' : 'line'),
            }),
          ],
        });
        view.focus();

        const flashDurationMs = isBlock ? 3300 : 2700;
        if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
        flashTimerRef.current = window.setTimeout(() => {
          viewRef.current?.dispatch({ effects: setSyncFlashLine.of(null) });
        }, flashDurationMs);

        const sRect = scroller.getBoundingClientRect();
        if (isBlock && safeEnd > safeStart) {
          const visTop = Math.max(18, startBlock.top - predictedScrollTop);
          const visBottom = Math.min(viewHeight - 18, endBlock.bottom - predictedScrollTop);
          const centerY =
            visBottom >= visTop ? (visTop + visBottom) * 0.5 : Math.min(viewHeight * 0.45, Math.max(24, visTop));
          const cStart = view.coordsAtPos(pos);
          const x = cStart
            ? Math.min(Math.max(cStart.left + 14, sRect.left + 32), sRect.right - 32)
            : sRect.left + Math.min(120, sRect.width * 0.35);
          return { x, y: sRect.top + centerY };
        }

        const c = view.coordsAtPos(pos);
        if (c && c.top >= sRect.top && c.bottom <= sRect.bottom) {
          return { x: c.left + 12, y: (c.top + c.bottom) / 2 };
        }
        const predictedY = Math.min(
          Math.max((startBlock.top + startBlock.bottom) * 0.5 - predictedScrollTop, 20),
          Math.max(20, viewHeight - 20)
        );
        return {
          x: c
            ? Math.min(Math.max(c.left + 12, sRect.left + 32), sRect.right - 32)
            : sRect.left + Math.min(120, sRect.width * 0.4),
          y: sRect.top + predictedY,
        };
      },
      flashLineRange(startLine: number, endLine: number, kind?: SyncBlockKind) {
        const view = viewRef.current;
        if (!view) return;
        const totalLines = view.state.doc.lines;
        const safeStart = Math.min(Math.max(1, startLine), totalLines);
        const safeEnd = Math.min(Math.max(safeStart, endLine), totalLines);
        const isBlock = safeEnd > safeStart || (kind !== undefined && kind !== 'line');
        const token = ++flashTokenRef.current;

        view.dispatch({
          effects: [
            setSyncFlashLine.of({
              startLine: safeStart,
              endLine: safeEnd,
              token,
              kind: kind ?? (isBlock ? 'block' : 'line'),
            }),
          ],
        });

        const flashDurationMs = isBlock ? 3300 : 2700;
        if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
        flashTimerRef.current = window.setTimeout(() => {
          viewRef.current?.dispatch({ effects: setSyncFlashLine.of(null) });
        }, flashDurationMs);
      },
      getCursorLineAndCoords() {
        const view = viewRef.current;
        if (!view) return { line: 1, coords: null };
        const pos = view.state.selection.main.head;
        const line = view.state.doc.lineAt(pos).number;
        const c = view.coordsAtPos(pos);
        return {
          line,
          coords: c ? { x: c.left + 8, y: (c.top + c.bottom) / 2 } : null,
        };
      },
      getCursorPosition() {
        const view = viewRef.current;
        if (!view) return { offset: 0, line: 1, col: 1 };
        const offset = view.state.selection.main.head;
        const lineObj = view.state.doc.lineAt(offset);
        return {
          offset,
          line: lineObj.number,
          col: offset - lineObj.from + 1,
        };
      },
      getFormulaAtCursor() {
        const view = viewRef.current;
        if (!view) return null;
        const offset = view.state.selection.main.head;
        return detectFormulaAtOffset(view.state.doc.toString(), offset);
      },
      insertFormula(rawLatex, format, target) {
        const view = viewRef.current;
        if (!view) return null;
        const doc = view.state.doc;
        const docLen = doc.length;

        let from: number;
        let to: number;
        if (target && 'replaceFrom' in target) {
          from = Math.min(Math.max(0, target.replaceFrom), docLen);
          to = Math.min(Math.max(from, target.replaceTo), docLen);
        } else if (target && 'offset' in target) {
          from = Math.min(Math.max(0, target.offset), docLen);
          to = from;
        } else {
          from = view.state.selection.main.from;
          to = view.state.selection.main.to;
        }

        const startLineObj = doc.lineAt(from);
        const endLineObj = doc.lineAt(to);
        const baseIndent = (startLineObj.text.match(/^[ \t]*/) ?? [''])[0];
        const wrapped = wrapFormulaLatex(rawLatex, format, baseIndent);
        if (!wrapped) return null;

        let prefix = '';
        let suffix = '';

        if (format !== 'inline') {
          const beforeOnLine = startLineObj.text.slice(0, from - startLineObj.from);
          const afterOnLine = endLineObj.text.slice(to - endLineObj.from);

          if (beforeOnLine.trim().length > 0) {
            prefix = `\n${baseIndent}`;
          } else if (beforeOnLine.length < baseIndent.length) {
            prefix = baseIndent.slice(beforeOnLine.length);
          }

          if (afterOnLine.trim().length > 0) {
            suffix = `\n${baseIndent}`;
          }
        }

        const fullInsert = `${prefix}${wrapped}${suffix}`;
        const formulaStartOffset = from + prefix.length;
        const cursorAfter = formulaStartOffset + wrapped.length;

        const token = ++flashTokenRef.current;
        view.dispatch({
          changes: { from, to, insert: fullInsert },
          selection: { anchor: cursorAfter },
        });

        const insertedLine = view.state.doc.lineAt(
          Math.min(formulaStartOffset, view.state.doc.length)
        ).number;

        view.dispatch({
          effects: [
            EditorView.scrollIntoView(cursorAfter, { y: 'center' }),
            setSyncFlashLine.of({ line: insertedLine, token }),
            setPickHoverLine.of(null),
          ],
        });
        lastPickHoverLineRef.current = null;
        view.focus();

        if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
        flashTimerRef.current = window.setTimeout(() => {
          viewRef.current?.dispatch({ effects: setSyncFlashLine.of(null) });
        }, 2700);

        return { line: insertedLine };
      },
      focus() {
        viewRef.current?.focus();
      },
    }));

    // Mount CodeMirror once
    useEffect(() => {
      if (!containerRef.current) return;
      const comps = compartmentsRef.current;

      const state = EditorState.create({
        doc: value,
        extensions: [
          history(),
          drawSelection(),
          bracketMatching(),
          closeBrackets(),
          highlightActiveLine(),
          highlightActiveLineGutter(),
          highlightSelectionMatches(),
          latexLanguage,
          latexFoldService,
          autocompletion({ override: [latexCompletions], activateOnTyping: true }),
          syncFlashField,
          pickHoverField,
          comps.theme.of(getEditorTheme(settings.editorTheme)),
          comps.typography.of(buildTypographyExt(settings)),
          comps.wrap.of(settings.wordWrap ? EditorView.lineWrapping : []),
          comps.lineNumbers.of(settings.lineNumbers ? cmLineNumbers() : []),
          comps.indentGuides.of(indentGuidesExtension(settings.indentGuides)),
          comps.folding.of(settings.codeFolding ? foldGutter() : []),
          comps.katex.of(katexPreviewExtension(resolveMathPreviewMode(settings))),
          comps.focus.of(
            focusModeExtension(settings.displayMode === 'focus' || settings.displayMode === 'zen')
          ),
          keymap.of([
            {
              key: 'Mod-s',
              run: () => {
                onSaveRef.current();
                return true;
              },
            },
            {
              key: 'Mod-Shift-j',
              run: (v) => {
                const pos = v.state.selection.main.head;
                const line = v.state.doc.lineAt(pos).number;
                const c = v.coordsAtPos(pos);
                onForwardSyncRef.current(
                  line,
                  c ? { x: c.left + 8, y: (c.top + c.bottom) / 2 } : null
                );
                return true;
              },
            },
            {
              key: 'Mod-Shift-m',
              run: () => {
                onOpenFormulaEditorRef.current?.();
                return true;
              },
            },
            indentWithTab,
            ...closeBracketsKeymap,
            ...defaultKeymap,
            ...historyKeymap,
            ...foldKeymap,
            ...searchKeymap,
            ...completionKeymap,
          ]),
          EditorView.domEventHandlers({
            click: (event, view) => {
              if (event.altKey) {
                const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
                if (pos !== null) {
                  const line = view.state.doc.lineAt(pos).number;
                  onForwardSyncRef.current(line, { x: event.clientX, y: event.clientY });
                  return true;
                }
              }
              return false;
            },
          }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged && !skipNextOnChangeRef.current) {
              onChangeRef.current(update.state.doc.toString());
            }
          }),
        ],
      });

      const view = new EditorView({ state, parent: containerRef.current });
      viewRef.current = view;

      return () => {
        if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
        view.destroy();
        viewRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Sync external document updates (file switch / template load)
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      const cur = view.state.doc.toString();
      if (cur !== value) {
        skipNextOnChangeRef.current = true;
        view.dispatch({
          changes: { from: 0, to: cur.length, insert: value },
          selection: { anchor: 0 },
          scrollIntoView: true,
        });
        skipNextOnChangeRef.current = false;
      }
    }, [value, filePath]);

    // Reactively reconfigure only the Compartments whose specific settings actually changed
    const mathPreviewMode = resolveMathPreviewMode(settings);
    const focusEnabled = settings.displayMode === 'focus' || settings.displayMode === 'zen';

    useEffect(() => {
      viewRef.current?.dispatch({
        effects: compartmentsRef.current.theme.reconfigure(getEditorTheme(settings.editorTheme)),
      });
    }, [settings.editorTheme]);

    useEffect(() => {
      viewRef.current?.dispatch({
        effects: compartmentsRef.current.typography.reconfigure(
          buildTypographyExt({
            ...settings,
            fontSize: settings.fontSize,
            lineHeight: settings.lineHeight,
            ligatures: settings.ligatures,
          })
        ),
      });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [settings.fontSize, settings.lineHeight, settings.ligatures]);

    useEffect(() => {
      viewRef.current?.dispatch({
        effects: compartmentsRef.current.wrap.reconfigure(
          settings.wordWrap ? EditorView.lineWrapping : []
        ),
      });
    }, [settings.wordWrap]);

    useEffect(() => {
      viewRef.current?.dispatch({
        effects: compartmentsRef.current.lineNumbers.reconfigure(
          settings.lineNumbers ? cmLineNumbers() : []
        ),
      });
    }, [settings.lineNumbers]);

    useEffect(() => {
      viewRef.current?.dispatch({
        effects: compartmentsRef.current.indentGuides.reconfigure(
          indentGuidesExtension(settings.indentGuides)
        ),
      });
    }, [settings.indentGuides]);

    useEffect(() => {
      viewRef.current?.dispatch({
        effects: compartmentsRef.current.folding.reconfigure(
          settings.codeFolding ? foldGutter() : []
        ),
      });
    }, [settings.codeFolding]);

    useEffect(() => {
      viewRef.current?.dispatch({
        effects: compartmentsRef.current.katex.reconfigure(katexPreviewExtension(mathPreviewMode)),
      });
    }, [mathPreviewMode]);

    useEffect(() => {
      viewRef.current?.dispatch({
        effects: compartmentsRef.current.focus.reconfigure(focusModeExtension(focusEnabled)),
      });
    }, [focusEnabled]);

    // Push compiler diagnostics inline (hide yellow warnings when ignoreWarnings is active)
    const effectiveIgnoreWarnings = ignoreWarnings ?? settings.ignoreWarnings;
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      const normalizedTarget = filePath.replace(/\\/g, '/').toLowerCase();
      const cmDiags: Diagnostic[] = [];
      for (const d of diagnostics) {
        if (effectiveIgnoreWarnings && d.severity === 'warning') continue;
        const df = d.file.replace(/\\/g, '/').toLowerCase();
        if (df !== normalizedTarget) continue;
        const safeLine = Math.min(Math.max(1, d.line), view.state.doc.lines);
        const line = view.state.doc.line(safeLine);
        cmDiags.push({
          from: line.from,
          to: Math.max(line.from, line.to),
          severity: d.severity,
          message: d.message,
        });
      }
      view.dispatch(setDiagnostics(view.state, cmDiags));
    }, [diagnostics, filePath, effectiveIgnoreWarnings]);

    // Double-click any rendered KaTeX inline/display widget to open it in Formula Studio.
    // Click 1 unfolds the widget immediately (zero delay) while recording timestamp;
    // Click 2 (detail === 2) intercepts before word selection and opens the studio with that formula.
    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;

      const handleMouseDownCapture = (e: MouseEvent) => {
        if (pickInsertModeRef.current || e.button !== 0 || e.altKey) return;
        const target = e.target as HTMLElement | null;
        const hitMathWidget = Boolean(
          target?.closest('.prism-math-inline, .prism-math-display')
        );

        const now = performance.now();
        if (e.detail === 1) {
          lastMathWidgetClickAtRef.current = hitMathWidget ? now : 0;
          return;
        }

        if (e.detail >= 2) {
          const fromWidgetSequence =
            hitMathWidget || now - lastMathWidgetClickAtRef.current < 500;
          if (!fromWidgetSequence) return;
          lastMathWidgetClickAtRef.current = 0;

          const view = viewRef.current;
          if (!view) return;
          const docText = view.state.doc.toString();
          const coordsOffset = view.posAtCoords({ x: e.clientX, y: e.clientY });
          const cursorOffset = view.state.selection.main.head;
          const found =
            detectFormulaAtOffset(docText, cursorOffset) ??
            (coordsOffset !== null ? detectFormulaAtOffset(docText, coordsOffset) : null);

          if (found) {
            e.preventDefault();
            e.stopPropagation();
            if (onEditExistingFormulaRef.current) {
              onEditExistingFormulaRef.current(found);
            } else {
              onOpenFormulaEditorRef.current?.();
            }
          }
        }
      };

      container.addEventListener('mousedown', handleMouseDownCapture, true);
      return () => {
        container.removeEventListener('mousedown', handleMouseDownCapture, true);
      };
    }, []);

    // Interactive pick-insert capture handlers (preempts KaTeX widget mousedown & text selection)
    useEffect(() => {
      const container = containerRef.current;
      if (!pickInsertMode || !container) {
        if (lastPickHoverLineRef.current !== null) {
          lastPickHoverLineRef.current = null;
          viewRef.current?.dispatch({ effects: setPickHoverLine.of(null) });
        }
        return;
      }

      const resolveOffsetFromEvent = (e: MouseEvent, view: EditorView): number | null => {
        const scroller = view.scrollDOM;
        const rect = scroller.getBoundingClientRect();
        // Allow user to drag scrollbars while picking an insertion location
        if (
          (scroller.scrollHeight > scroller.clientHeight && e.clientX > rect.right - 12) ||
          (scroller.scrollWidth > scroller.clientWidth && e.clientY > rect.bottom - 12)
        ) {
          return null;
        }
        const exact = view.posAtCoords({ x: e.clientX, y: e.clientY }, false);
        if (exact !== null) return exact;
        if (
          e.clientX >= rect.left &&
          e.clientX <= rect.right &&
          e.clientY >= rect.top &&
          e.clientY <= rect.bottom
        ) {
          return view.state.doc.length;
        }
        return null;
      };

      const handleMouseMove = (e: MouseEvent) => {
        const view = viewRef.current;
        if (!view || !pickInsertModeRef.current) return;
        const offset = resolveOffsetFromEvent(e, view);
        if (offset === null) {
          if (lastPickHoverLineRef.current !== null) {
            lastPickHoverLineRef.current = null;
            view.dispatch({ effects: setPickHoverLine.of(null) });
            onPickHoverRef.current?.(null);
          }
          return;
        }
        const lineObj = view.state.doc.lineAt(offset);
        const col = offset - lineObj.from + 1;
        if (lastPickHoverLineRef.current !== lineObj.number) {
          lastPickHoverLineRef.current = lineObj.number;
          view.dispatch({ effects: setPickHoverLine.of(lineObj.number) });
        }
        onPickHoverRef.current?.({ line: lineObj.number, col });
      };

      const handleMouseLeave = () => {
        const view = viewRef.current;
        if (lastPickHoverLineRef.current !== null) {
          lastPickHoverLineRef.current = null;
          view?.dispatch({ effects: setPickHoverLine.of(null) });
        }
        onPickHoverRef.current?.(null);
      };

      const handleMouseDown = (e: MouseEvent) => {
        if (!pickInsertModeRef.current || e.button !== 0) return;
        const view = viewRef.current;
        if (!view) return;
        const offset = resolveOffsetFromEvent(e, view);
        if (offset === null) return;
        e.preventDefault();
        e.stopPropagation();
        const lineObj = view.state.doc.lineAt(offset);
        const col = offset - lineObj.from + 1;
        onPickInsertRef.current?.({ offset, line: lineObj.number, col });
      };

      container.addEventListener('mousemove', handleMouseMove, true);
      container.addEventListener('mouseleave', handleMouseLeave);
      container.addEventListener('mousedown', handleMouseDown, true);

      return () => {
        container.removeEventListener('mousemove', handleMouseMove, true);
        container.removeEventListener('mouseleave', handleMouseLeave);
        container.removeEventListener('mousedown', handleMouseDown, true);
      };
    }, [pickInsertMode]);

    const measureCls = settings.maxWidth > 0 ? 'cm-editor-measured' : '';
    const pickCls = pickInsertMode ? 'cm-pick-insert-mode' : '';

    return (
      <div
        ref={containerRef}
        className={`h-full w-full overflow-hidden select-text ${measureCls} ${pickCls}`.trim()}
        style={
          settings.maxWidth > 0
            ? ({ '--cm-measure': `${settings.maxWidth}ch` } as React.CSSProperties)
            : undefined
        }
      />
    );
  }
);

LatexEditor.displayName = 'LatexEditor';
