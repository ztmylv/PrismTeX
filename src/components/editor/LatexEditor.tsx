import React, { useEffect, useImperativeHandle, useRef } from 'react';
import { Compartment, EditorState } from '@codemirror/state';
import {
  EditorView,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers as cmLineNumbers,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
} from '@codemirror/autocomplete';
import { bracketMatching, foldGutter, foldKeymap } from '@codemirror/language';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import { setDiagnostics, type Diagnostic } from '@codemirror/lint';
import type { AppSettings, DiagnosticItem, MathPreviewMode } from '../../../shared/types';
import { latexCompletions, latexFoldService, latexLanguage } from './latexLanguage';
import { katexPreviewExtension } from './katexExtension';
import { focusModeExtension } from './focusModeExtension';
import { indentGuidesExtension } from './indentGuidesExtension';
import { getEditorTheme, setSyncFlashLine, syncFlashField } from './editorThemes';

export interface LatexEditorHandle {
  jumpToLine: (line: number, column?: number) => { x: number; y: number } | null;
  getCursorLineAndCoords: () => { line: number; coords: { x: number; y: number } | null };
  focus: () => void;
}

interface LatexEditorProps {
  value: string;
  filePath: string;
  settings: AppSettings;
  diagnostics: DiagnosticItem[];
  onChange: (val: string) => void;
  onSave: () => void;
  onForwardSync: (line: number, coords: { x: number; y: number } | null) => void;
}

function resolveMathPreviewMode(settings: AppSettings): MathPreviewMode {
  return settings.mathPreviewMode ?? (settings.katexPreview ? 'live' : 'source');
}

export const LatexEditor = React.forwardRef<LatexEditorHandle, LatexEditorProps>(
  ({ value, filePath, settings, diagnostics, onChange, onSave, onForwardSync }, ref) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const viewRef = useRef<EditorView | null>(null);
    const flashTokenRef = useRef(0);
    const flashTimerRef = useRef<number | null>(null);
    const skipNextOnChangeRef = useRef(false);

    const onChangeRef = useRef(onChange);
    const onSaveRef = useRef(onSave);
    const onForwardSyncRef = useRef(onForwardSync);
    onChangeRef.current = onChange;
    onSaveRef.current = onSave;
    onForwardSyncRef.current = onForwardSync;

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
      jumpToLine(line: number, column = 0) {
        const view = viewRef.current;
        if (!view) return null;
        const safeLine = Math.min(Math.max(1, line), view.state.doc.lines);
        const lineObj = view.state.doc.line(safeLine);
        const pos = Math.min(lineObj.from + Math.max(0, column), lineObj.to);

        const token = ++flashTokenRef.current;
        // Selecting `pos` immediately reveals raw LaTeX if the target line was inside a rendered KaTeX block
        view.dispatch({
          selection: { anchor: pos },
          effects: [
            EditorView.scrollIntoView(pos, { y: 'center' }),
            setSyncFlashLine.of({ line: safeLine, token }),
          ],
        });
        view.focus();

        if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
        flashTimerRef.current = window.setTimeout(() => {
          viewRef.current?.dispatch({ effects: setSyncFlashLine.of(null) });
        }, 1900);

        const c = view.coordsAtPos(pos);
        if (!c) {
          const r = view.dom.getBoundingClientRect();
          return { x: r.left + r.width * 0.45, y: r.top + r.height * 0.5 };
        }
        return { x: c.left + 12, y: (c.top + c.bottom) / 2 };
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

    // Push compiler diagnostics inline
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      const normalizedTarget = filePath.replace(/\\/g, '/').toLowerCase();
      const cmDiags: Diagnostic[] = [];
      for (const d of diagnostics) {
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
    }, [diagnostics, filePath]);

    const measureCls = settings.maxWidth > 0 ? 'cm-editor-measured' : '';

    return (
      <div
        ref={containerRef}
        className={`h-full w-full overflow-hidden select-text ${measureCls}`}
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
