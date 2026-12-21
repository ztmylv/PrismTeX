import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { StateEffect, StateField, type Extension } from '@codemirror/state';
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';
import type { EditorThemeId } from '../../../shared/types';

export const EDITOR_THEME_META: Record<
  EditorThemeId,
  { name: string; base: 'dark' | 'light'; swatch: string; desc: string }
> = {
  'obsidian-glass': {
    name: 'Obsidian Glass',
    base: 'dark',
    swatch: 'linear-gradient(135deg, #0b1224, #38bdf8 55%, #a78bfa)',
    desc: '深邃蓝紫玻璃 · 高对比清晰',
  },
  'aurora-dusk': {
    name: 'Aurora Dusk',
    base: 'dark',
    swatch: 'linear-gradient(135deg, #161124, #f472b6 55%, #2dd4bf)',
    desc: '暮光极光 · 温润青粉层次',
  },
  'glacier-light': {
    name: 'Glacier Light',
    base: 'light',
    swatch: 'linear-gradient(135deg, #f8fafc, #0284c7 55%, #6366f1)',
    desc: '纯净冰川浅色 · 钴蓝高亮',
  },
  'nordic-mist': {
    name: 'Nordic Mist',
    base: 'light',
    swatch: 'linear-gradient(135deg, #f1f5f9, #0f766e 55%, #7c3aed)',
    desc: '北欧薄雾 · 柔和护眼低对比',
  },
};

function makeThemeExtension(opts: {
  dark: boolean;
  fg: string;
  caret: string;
  selection: string;
  activeLine: string;
  gutterFg: string;
  gutterActive: string;
  heading: string;
  keyword: string;
  defKw: string;
  math: string;
  varName: string;
  comment: string;
  bracket: string;
  operator: string;
  number: string;
  escape: string;
}): Extension {
  const uiTheme = EditorView.theme(
    {
      '&': {
        color: opts.fg,
        backgroundColor: 'transparent',
        height: '100%',
      },
      '.cm-scroller': {
        fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        overflow: 'auto',
      },
      '.cm-content': {
        caretColor: opts.caret,
        padding: '18px 20px 120px 14px',
      },
      '.cm-cursor, .cm-dropCursor': {
        borderLeftColor: opts.caret,
        borderLeftWidth: '2px',
      },
      '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
        backgroundColor: opts.selection,
      },
      '.cm-activeLine': {
        backgroundColor: opts.activeLine,
        borderRadius: '6px',
      },
      '.cm-gutters': {
        backgroundColor: 'transparent',
        border: 'none',
        color: opts.gutterFg,
        paddingLeft: '8px',
        paddingRight: '8px',
      },
      '.cm-activeLineGutter': {
        backgroundColor: 'transparent',
        color: opts.gutterActive,
        fontWeight: '600',
      },
      '.cm-foldPlaceholder': {
        backgroundColor: opts.selection,
        border: '1px solid rgba(56,189,248,0.35)',
        color: opts.heading,
        borderRadius: '6px',
        padding: '0 6px',
        margin: '0 4px',
      },
      '.cm-tooltip': {
        borderRadius: '12px',
        border: '1px solid var(--glass-border-strong)',
        backgroundColor: 'var(--glass-bg-elevated)',
        backdropFilter: 'blur(22px) saturate(180%)',
        boxShadow: 'var(--glass-shadow)',
        color: opts.fg,
      },
      '.cm-tooltip-autocomplete ul li[aria-selected]': {
        backgroundColor: 'var(--accent-soft)',
        color: 'var(--accent)',
        borderRadius: '6px',
      },
      '.cm-panels': {
        backgroundColor: 'var(--glass-bg-elevated)',
        color: opts.fg,
        borderColor: 'var(--glass-border)',
      },
    },
    { dark: opts.dark }
  );

  const highlight = HighlightStyle.define([
    { tag: t.heading, color: opts.heading, fontWeight: '700' },
    { tag: t.definitionKeyword, color: opts.defKw, fontWeight: '600' },
    { tag: t.keyword, color: opts.keyword },
    { tag: t.variableName, color: opts.varName },
    { tag: t.string, color: opts.math },
    { tag: t.comment, color: opts.comment, fontStyle: 'italic' },
    { tag: t.bracket, color: opts.bracket },
    { tag: t.operator, color: opts.operator },
    { tag: t.number, color: opts.number },
    { tag: t.escape, color: opts.escape },
  ]);

  return [uiTheme, syntaxHighlighting(highlight)];
}

export function getEditorTheme(id: EditorThemeId): Extension {
  switch (id) {
    case 'aurora-dusk':
      return makeThemeExtension({
        dark: true,
        fg: '#f3efff',
        caret: '#f472b6',
        selection: 'rgba(244, 114, 182, 0.24)',
        activeLine: 'rgba(255, 255, 255, 0.045)',
        gutterFg: 'rgba(186, 178, 212, 0.38)',
        gutterActive: '#f9a8d4',
        heading: '#f9a8d4',
        keyword: '#5eead4',
        defKw: '#c4b5fd',
        math: '#fde68a',
        varName: '#93c5fd',
        comment: 'rgba(167, 160, 195, 0.56)',
        bracket: 'rgba(226, 218, 245, 0.65)',
        operator: '#fb923c',
        number: '#f9a8d4',
        escape: '#67e8f9',
      });
    case 'glacier-light':
      return makeThemeExtension({
        dark: false,
        fg: '#0f172a',
        caret: '#0284c7',
        selection: 'rgba(2, 132, 199, 0.18)',
        activeLine: 'rgba(2, 132, 199, 0.055)',
        gutterFg: 'rgba(100, 116, 139, 0.48)',
        gutterActive: '#0284c7',
        heading: '#4338ca',
        keyword: '#0369a1',
        defKw: '#7c3aed',
        math: '#047857',
        varName: '#0f766e',
        comment: 'rgba(100, 116, 139, 0.72)',
        bracket: 'rgba(51, 65, 85, 0.65)',
        operator: '#b45309',
        number: '#be123c',
        escape: '#0284c7',
      });
    case 'nordic-mist':
      return makeThemeExtension({
        dark: false,
        fg: '#1e293b',
        caret: '#0f766e',
        selection: 'rgba(15, 118, 110, 0.15)',
        activeLine: 'rgba(15, 23, 42, 0.04)',
        gutterFg: 'rgba(100, 116, 139, 0.44)',
        gutterActive: '#0f766e',
        heading: '#6d28d9',
        keyword: '#0f766e',
        defKw: '#1d4ed8',
        math: '#0369a1',
        varName: '#4338ca',
        comment: 'rgba(100, 116, 139, 0.68)',
        bracket: 'rgba(71, 85, 105, 0.6)',
        operator: '#b45309',
        number: '#be185d',
        escape: '#0d9488',
      });
    case 'obsidian-glass':
    default:
      return makeThemeExtension({
        dark: true,
        fg: '#e8eefc',
        caret: '#38bdf8',
        selection: 'rgba(56, 189, 248, 0.24)',
        activeLine: 'rgba(255, 255, 255, 0.045)',
        gutterFg: 'rgba(148, 163, 184, 0.36)',
        gutterActive: '#7dd3fc',
        heading: '#c4b5fd',
        keyword: '#38bdf8',
        defKw: '#818cf8',
        math: '#6ee7b7',
        varName: '#93c5fd',
        comment: 'rgba(148, 163, 184, 0.56)',
        bracket: 'rgba(203, 213, 225, 0.62)',
        operator: '#fbbf24',
        number: '#f9a8d4',
        escape: '#67e8f9',
      });
  }
}

// SyncTeX line flash effect
export const setSyncFlashLine = StateEffect.define<{ line: number; token: number } | null>();

export const syncFlashField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco, tr) {
    let next = deco.map(tr.changes);
    for (const e of tr.effects) {
      if (e.is(setSyncFlashLine)) {
        if (!e.value) {
          next = Decoration.none;
        } else {
          const lineNo = Math.min(Math.max(1, e.value.line), tr.state.doc.lines);
          const line = tr.state.doc.line(lineNo);
          next = Decoration.set([
            Decoration.line({
              class: 'cm-synctex-flash',
              attributes: { 'data-sync-token': String(e.value.token) },
            }).range(line.from),
          ]);
        }
      }
    }
    return next;
  },
  provide: (f) => EditorView.decorations.from(f),
});
