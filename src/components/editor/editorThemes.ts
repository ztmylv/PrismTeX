import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { StateEffect, StateField, type Extension } from '@codemirror/state';
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';
import type { EditorThemeId, SyncBlockKind } from '../../../shared/types';

export const EDITOR_FONT_STACK =
  '"JetBrains Mono", "PingFang SC", "Microsoft YaHei UI", "Noto Sans SC", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

export const EDITOR_THEME_META: Record<
  EditorThemeId,
  { name: string; base: 'dark' | 'light'; swatch: string; desc: string }
> = {
  'obsidian-glass': {
    name: 'Obsidian Glass',
    base: 'dark',
    swatch: 'linear-gradient(135deg, #0d1322, #3b6ea5 55%, #6d6ab5)',
    desc: '深灰蓝曜石 · 冷静清晰',
  },
  'aurora-dusk': {
    name: 'Aurora Dusk',
    base: 'dark',
    swatch: 'linear-gradient(135deg, #171422, #a86c8e 55%, #4d9a92)',
    desc: '暮光灰紫 · 温润舒缓',
  },
  'glacier-light': {
    name: 'Glacier Light',
    base: 'light',
    swatch: 'linear-gradient(135deg, #f4f7fb, #2c6ea0 55%, #5b58a8)',
    desc: '冰川浅纸 · 清晰墨色',
  },
  'nordic-mist': {
    name: 'Nordic Mist',
    base: 'light',
    swatch: 'linear-gradient(135deg, #eef2f3, #35756e 55%, #655591)',
    desc: '北欧薄雾 · 低饱和护眼',
  },
};

interface ThemePalette {
  dark: boolean;
  fg: string;
  caret: string;
  selection: string;
  selectionMatch: string;
  activeLine: string;
  gutterFg: string;
  gutterActive: string;
  indentGuide: string;
  mathHover: string;
  matchBracketBg: string;
  matchBracketBorder: string;
  foldBg: string;
  foldBorder: string;
  heading: string;
  defKw: string;
  envName: string;
  keyword: string;
  mathDelim: string;
  mathContent: string;
  mathCmd: string;
  arg: string;
  link: string;
  comment: string;
  bracket: string;
  operator: string;
  number: string;
  escape: string;
}

function makeThemeExtension(opts: ThemePalette): Extension {
  const uiTheme = EditorView.theme(
    {
      '&': {
        color: opts.fg,
        backgroundColor: 'transparent',
        height: '100%',
        '--cm-indent-guide': opts.indentGuide,
        '--prism-math-hover': opts.mathHover,
      },
      '.cm-scroller': {
        fontFamily: EDITOR_FONT_STACK,
        overflow: 'auto',
        letterSpacing: '0.008em',
        fontOpticalSizing: 'auto',
        textRendering: 'optimizeLegibility',
        WebkitFontSmoothing: 'antialiased',
      },
      '.cm-content': {
        caretColor: opts.caret,
        padding: '18px 22px 120px 12px',
      },
      '.cm-line': {
        paddingLeft: '4px',
        paddingRight: '4px',
      },
      '.cm-cursor, .cm-dropCursor': {
        borderLeftColor: opts.caret,
        borderLeftWidth: '1.8px',
      },
      '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
        backgroundColor: opts.selection,
      },
      '.cm-selectionMatch': {
        backgroundColor: opts.selectionMatch,
        borderRadius: '3px',
      },
      '&.cm-focused .cm-matchingBracket': {
        backgroundColor: opts.matchBracketBg,
        outline: `1px solid ${opts.matchBracketBorder}`,
        borderRadius: '2px',
      },
      '.cm-activeLine': {
        backgroundColor: opts.activeLine,
        borderRadius: '5px',
      },
      '.cm-gutters': {
        backgroundColor: 'transparent',
        border: 'none',
        color: opts.gutterFg,
        paddingLeft: '10px',
        paddingRight: '8px',
        userSelect: 'none',
      },
      '.cm-lineNumbers .cm-gutterElement': {
        fontVariantNumeric: 'tabular-nums',
        minWidth: '2.5em',
        paddingRight: '6px',
        fontSize: '0.88em',
        letterSpacing: '0',
      },
      '.cm-foldGutter .cm-gutterElement': {
        width: '14px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        opacity: '0.55',
        transition: 'opacity 140ms ease, color 140ms ease',
      },
      '.cm-foldGutter .cm-gutterElement:hover': {
        opacity: '1',
        color: opts.gutterActive,
      },
      '.cm-activeLineGutter': {
        backgroundColor: 'transparent',
        color: opts.gutterActive,
        fontWeight: '500',
      },
      '.cm-foldPlaceholder': {
        backgroundColor: opts.foldBg,
        border: `1px solid ${opts.foldBorder}`,
        color: opts.heading,
        borderRadius: '5px',
        padding: '0 6px',
        margin: '0 4px',
        fontSize: '0.85em',
      },
      '.cm-tooltip': {
        borderRadius: '10px',
        border: '1px solid var(--glass-border-strong)',
        backgroundColor: 'var(--glass-bg-elevated)',
        backdropFilter: 'blur(20px) saturate(160%)',
        boxShadow: 'var(--glass-shadow)',
        color: opts.fg,
        overflow: 'hidden',
      },
      '.cm-tooltip-autocomplete > ul': {
        fontFamily: EDITOR_FONT_STACK,
        fontSize: '12.5px',
        padding: '4px',
      },
      '.cm-tooltip-autocomplete ul li': {
        padding: '4px 8px',
        borderRadius: '6px',
      },
      '.cm-tooltip-autocomplete ul li[aria-selected]': {
        backgroundColor: 'var(--accent-soft)',
        color: 'var(--accent)',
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
    { tag: t.heading, color: opts.heading, fontWeight: '600' },
    { tag: t.definitionKeyword, color: opts.defKw, fontWeight: '600' },
    { tag: t.typeName, color: opts.envName, fontWeight: '600' },
    { tag: t.keyword, color: opts.keyword },
    { tag: t.meta, color: opts.mathDelim, fontWeight: '500' },
    { tag: t.string, color: opts.mathContent },
    { tag: t.variableName, color: opts.mathCmd },
    { tag: t.attributeValue, color: opts.arg },
    { tag: t.link, color: opts.link },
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
        fg: '#e6e2ee',
        caret: '#d896b8',
        selection: 'rgba(216, 150, 184, 0.2)',
        selectionMatch: 'rgba(216, 150, 184, 0.12)',
        activeLine: 'rgba(214, 200, 232, 0.055)',
        gutterFg: 'rgba(176, 168, 196, 0.36)',
        gutterActive: '#e2a8c6',
        indentGuide: 'rgba(186, 178, 212, 0.14)',
        mathHover: 'rgba(216, 150, 184, 0.09)',
        matchBracketBg: 'rgba(216, 150, 184, 0.16)',
        matchBracketBorder: 'rgba(216, 150, 184, 0.42)',
        foldBg: 'rgba(180, 166, 230, 0.14)',
        foldBorder: 'rgba(180, 166, 230, 0.32)',
        heading: '#dfa4c4',
        defKw: '#b4a6e6',
        envName: '#7bc7bc',
        keyword: '#8fbbe2',
        mathDelim: '#deb385',
        mathContent: '#ddd09c',
        mathCmd: '#a6c0e8',
        arg: '#d9b596',
        link: '#cfa3dc',
        comment: 'rgba(167, 160, 190, 0.56)',
        bracket: 'rgba(206, 198, 224, 0.56)',
        operator: '#dca582',
        number: '#e0a5bc',
        escape: '#88c8ce',
      });
    case 'glacier-light':
      return makeThemeExtension({
        dark: false,
        fg: '#1b2434',
        caret: '#0284c7',
        selection: 'rgba(2, 132, 199, 0.14)',
        selectionMatch: 'rgba(2, 132, 199, 0.09)',
        activeLine: 'rgba(15, 23, 42, 0.036)',
        gutterFg: 'rgba(100, 116, 139, 0.48)',
        gutterActive: '#0369a1',
        indentGuide: 'rgba(100, 116, 139, 0.17)',
        mathHover: 'rgba(2, 132, 199, 0.075)',
        matchBracketBg: 'rgba(2, 132, 199, 0.12)',
        matchBracketBorder: 'rgba(2, 132, 199, 0.38)',
        foldBg: 'rgba(67, 56, 168, 0.08)',
        foldBorder: 'rgba(67, 56, 168, 0.24)',
        heading: '#4338a8',
        defKw: '#5b46b8',
        envName: '#0f766e',
        keyword: '#1e5e96',
        mathDelim: '#9a5b1e',
        mathContent: '#1f6e58',
        mathCmd: '#25667b',
        arg: '#8a5a2b',
        link: '#7a3e8c',
        comment: 'rgba(100, 116, 139, 0.72)',
        bracket: 'rgba(71, 85, 105, 0.6)',
        operator: '#9a5b1e',
        number: '#9f3255',
        escape: '#0e7490',
      });
    case 'nordic-mist':
      return makeThemeExtension({
        dark: false,
        fg: '#253040',
        caret: '#2b6f6a',
        selection: 'rgba(43, 111, 106, 0.14)',
        selectionMatch: 'rgba(43, 111, 106, 0.09)',
        activeLine: 'rgba(30, 41, 59, 0.034)',
        gutterFg: 'rgba(100, 116, 139, 0.45)',
        gutterActive: '#2b6f6a',
        indentGuide: 'rgba(100, 116, 139, 0.16)',
        mathHover: 'rgba(43, 111, 106, 0.075)',
        matchBracketBg: 'rgba(43, 111, 106, 0.12)',
        matchBracketBorder: 'rgba(43, 111, 106, 0.36)',
        foldBg: 'rgba(86, 66, 142, 0.08)',
        foldBorder: 'rgba(86, 66, 142, 0.24)',
        heading: '#56428e',
        defKw: '#335c8a',
        envName: '#276d66',
        keyword: '#2d647c',
        mathDelim: '#8c5e34',
        mathContent: '#2c6b58',
        mathCmd: '#3d5a96',
        arg: '#7d5a38',
        link: '#6e477c',
        comment: 'rgba(100, 116, 139, 0.68)',
        bracket: 'rgba(71, 85, 105, 0.56)',
        operator: '#8c5e34',
        number: '#913e5d',
        escape: '#287278',
      });
    case 'obsidian-glass':
    default:
      return makeThemeExtension({
        dark: true,
        fg: '#dce4f2',
        caret: '#60a5fa',
        selection: 'rgba(96, 165, 250, 0.2)',
        selectionMatch: 'rgba(96, 165, 250, 0.12)',
        activeLine: 'rgba(148, 163, 184, 0.06)',
        gutterFg: 'rgba(148, 163, 184, 0.36)',
        gutterActive: '#93c5fd',
        indentGuide: 'rgba(148, 163, 184, 0.14)',
        mathHover: 'rgba(148, 163, 184, 0.1)',
        matchBracketBg: 'rgba(96, 165, 250, 0.16)',
        matchBracketBorder: 'rgba(96, 165, 250, 0.42)',
        foldBg: 'rgba(139, 164, 249, 0.14)',
        foldBorder: 'rgba(139, 164, 249, 0.32)',
        heading: '#b4a7f5',
        defKw: '#8ba4f9',
        envName: '#67c7c4',
        keyword: '#79b8e6',
        mathDelim: '#d4a373',
        mathContent: '#8fd1b5',
        mathCmd: '#98c1e8',
        arg: '#d6b88e',
        link: '#c9a0dc',
        comment: 'rgba(148, 163, 184, 0.56)',
        bracket: 'rgba(186, 198, 218, 0.58)',
        operator: '#cfa679',
        number: '#e0a3b5',
        escape: '#7cc6d6',
      });
  }
}

// SyncTeX line & whole-block flash effect
export type SyncFlashPayload =
  | {
      startLine: number;
      endLine?: number;
      token: number;
      kind?: SyncBlockKind;
    }
  | {
      line: number;
      endLine?: number;
      token: number;
      kind?: SyncBlockKind;
    };

export const setSyncFlashLine = StateEffect.define<SyncFlashPayload | null>();

export const syncFlashField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco, tr) {
    let next = deco.map(tr.changes);
    for (const e of tr.effects) {
      if (e.is(setSyncFlashLine)) {
        const val = e.value;
        if (!val) {
          next = Decoration.none;
        } else {
          const totalLines = tr.state.doc.lines;
          const rawStart = 'startLine' in val ? val.startLine : val.line;
          const rawEnd = val.endLine ?? rawStart;
          const startLine = Math.min(Math.max(1, rawStart), totalLines);
          const endLine = Math.min(Math.max(startLine, rawEnd), totalLines);
          const altClass = val.token % 2 === 1 ? ' cm-synctex-alt' : '';
          const isBlock =
            endLine > startLine || (val.kind !== undefined && val.kind !== 'line');

          if (!isBlock) {
            const line = tr.state.doc.line(startLine);
            next = Decoration.set([
              Decoration.line({
                class: `cm-synctex-flash${altClass}`,
                attributes: { 'data-sync-token': String(val.token) },
              }).range(line.from),
            ]);
          } else {
            const syncKind = val.kind && val.kind !== 'line' ? val.kind : 'block';
            const decos = [];
            for (let ln = startLine; ln <= endLine; ln++) {
              const line = tr.state.doc.line(ln);
              const classes = ['cm-synctex-block-line'];
              if (ln === startLine) classes.push('cm-synctex-block-start');
              if (ln === endLine) classes.push('cm-synctex-block-end');
              if (altClass) classes.push('cm-synctex-alt');
              decos.push(
                Decoration.line({
                  class: classes.join(' '),
                  attributes: {
                    'data-sync-token': String(val.token),
                    'data-sync-kind': syncKind,
                  },
                }).range(line.from)
              );
            }
            next = Decoration.set(decos);
          }
        }
      }
    }
    return next;
  },
  provide: (f) => EditorView.decorations.from(f),
});
