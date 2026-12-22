import katex from 'katex';
import {
  RangeSetBuilder,
  StateField,
  type EditorState,
  type Extension,
  type Text,
} from '@codemirror/state';
import {
  Decoration,
  EditorView,
  WidgetType,
  hoverTooltip,
  type DecorationSet,
} from '@codemirror/view';
import type { MathPreviewMode } from '../../../shared/types';

interface MathBlock {
  /** Exact start of the math expression in the document */
  from: number;
  /** Exact end of the math expression in the document */
  to: number;
  /** Start of replacement range (expanded to line start for full-line display blocks) */
  replaceFrom: number;
  /** End of replacement range (expanded to line end for full-line display blocks) */
  replaceTo: number;
  /** Offset from replaceFrom to the first char inside the math formula for click-to-edit */
  innerOffset: number;
  /** Cleaned LaTeX string ready for KaTeX */
  latex: string;
  /** True for display math ($$, \[\], equation/align/etc.), false for inline ($...$, \(\)) */
  display: boolean;
  /** True if replaceFrom..replaceTo spans whole line(s) and should use block: true */
  isBlock: boolean;
}

interface KatexRenderResult {
  html: string;
  hasError: boolean;
}

const MAX_SCAN_LENGTH = 200_000;
const MAX_CACHE_ENTRIES = 256;
const katexCache = new Map<string, KatexRenderResult>();

function renderKatexCached(latex: string, displayMode: boolean): KatexRenderResult {
  const key = `${displayMode ? 'D' : 'I'}:${latex}`;
  const cached = katexCache.get(key);
  if (cached) {
    katexCache.delete(key);
    katexCache.set(key, cached);
    return cached;
  }

  let html = '';
  let hasError = false;
  try {
    html = katex.renderToString(latex, {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
    });
    hasError = html.includes('katex-error');
  } catch {
    html = '';
    hasError = true;
  }

  const res: KatexRenderResult = { html, hasError };
  if (katexCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = katexCache.keys().next().value;
    if (oldest !== undefined) katexCache.delete(oldest);
  }
  katexCache.set(key, res);
  return res;
}

const ALIGNED_ENVS = new Set([
  'align',
  'align*',
  'flalign',
  'flalign*',
  'alignat',
  'alignat*',
  'multline',
  'multline*',
  'eqnarray',
  'eqnarray*',
]);

const GATHERED_ENVS = new Set(['gather', 'gather*']);

const DIRECT_DISPLAY_ENVS = new Set(['equation', 'equation*', 'displaymath']);

const PASSTHROUGH_ENVS = new Set([
  'pmatrix',
  'bmatrix',
  'Bmatrix',
  'vmatrix',
  'Vmatrix',
  'matrix',
  'cases',
  'dcases',
  'rcases',
  'split',
  'aligned',
  'gathered',
]);

const DISPLAY_ENV_PATTERN = [
  ...DIRECT_DISPLAY_ENVS,
  ...ALIGNED_ENVS,
  ...GATHERED_ENVS,
  ...PASSTHROUGH_ENVS,
]
  .map((e) => e.replace(/\*/g, '\\*'))
  .join('|');

function cleanForKatex(raw: string, env?: string): string {
  const stripped = raw
    .replace(/\\label\{[^}]*\}/g, '')
    .replace(/\\nonumber\b/g, '')
    .trim();

  if (!env) return stripped;
  if (DIRECT_DISPLAY_ENVS.has(env)) return stripped;
  if (ALIGNED_ENVS.has(env)) {
    return `\\begin{aligned}\n${stripped}\n\\end{aligned}`;
  }
  if (GATHERED_ENVS.has(env)) {
    return `\\begin{gathered}\n${stripped}\n\\end{gathered}`;
  }
  if (PASSTHROUGH_ENVS.has(env)) {
    return `\\begin{${env}}\n${stripped}\n\\end{${env}}`;
  }
  return stripped;
}

/**
 * Combined scanner using named capture groups:
 * skips verbatim blocks, \verb|...| spans, and % comments, and matches outer display
 * blocks before inline delimiters so nested environments (e.g. pmatrix inside equation)
 * are never double-matched.
 */
const COMBINED_MATH_RE = new RegExp(
  [
    `(?<verbatim>\\\\begin\\{(?<venv>verbatim|lstlisting|minted)\\*?\\}[\\s\\S]*?\\\\end\\{\\k<venv>\\*?\\})`,
    `(?<verb>\\\\verb\\*?(?<vdelim>[^a-zA-Z\\s])[^\\n]*?\\k<vdelim>)`,
    `(?<comment>(?<!\\\\)(?:\\\\\\\\)*%[^\\n]*)`,
    `\\$\\$(?<ddollar>[\\s\\S]+?)\\$\\$`,
    `\\\\\\[(?<dbracket>[\\s\\S]+?)\\\\\\]`,
    `\\\\begin\\{(?<env>${DISPLAY_ENV_PATTERN})\\}(?<envbody>[\\s\\S]+?)\\\\end\\{\\k<env>\\}`,
    `\\\\\\((?<iparen>[^\\n]+?)\\\\\\)`,
    `(?<!\\\\|\\$)\\$(?!\\$)(?<idollar>(?:\\\\\\$|[^$\\n])+?)(?<!\\\\)\\$(?!\\$)`,
  ].join('|'),
  'g'
);

function parseMathBlocks(doc: Text): MathBlock[] {
  const text = doc.toString();
  if (text.length > MAX_SCAN_LENGTH) return [];

  const blocks: MathBlock[] = [];
  COMBINED_MATH_RE.lastIndex = 0;

  let m: RegExpExecArray | null;
  while ((m = COMBINED_MATH_RE.exec(text)) !== null) {
    const g = m.groups;
    if (!g) continue;

    // Skip verbatim environments, \verb spans, and comments
    if (g.verbatim !== undefined || g.verb !== undefined || g.comment !== undefined) {
      continue;
    }

    const from = m.index;
    const to = m.index + m[0].length;

    let display = false;
    let latex = '';
    let delimLen = 1;

    if (g.ddollar !== undefined) {
      display = true;
      latex = cleanForKatex(g.ddollar);
      delimLen = 2;
    } else if (g.dbracket !== undefined) {
      display = true;
      latex = cleanForKatex(g.dbracket);
      delimLen = 2;
    } else if (g.env !== undefined && g.envbody !== undefined) {
      display = true;
      latex = cleanForKatex(g.envbody, g.env);
      delimLen = `\\begin{${g.env}}`.length;
    } else if (g.iparen !== undefined) {
      display = false;
      latex = g.iparen.trim();
      delimLen = 2;
    } else if (g.idollar !== undefined) {
      display = false;
      latex = g.idollar.trim();
      delimLen = 1;
    } else {
      continue;
    }

    if (!latex) continue;

    let replaceFrom = from;
    let replaceTo = to;
    let isBlock = false;

    if (display) {
      const startLine = doc.lineAt(from);
      const endLine = doc.lineAt(to);
      const beforeText = text.slice(startLine.from, from);
      const afterText = text.slice(to, endLine.to);

      // Use clean block replacement when the display math occupies its own line(s)
      if (/^[ \t]*$/.test(beforeText) && /^[ \t]*$/.test(afterText)) {
        replaceFrom = startLine.from;
        replaceTo = endLine.to;
        isBlock = true;
      }
    }

    const innerOffset = Math.min(
      from - replaceFrom + delimLen,
      Math.max(0, replaceTo - replaceFrom)
    );

    blocks.push({
      from,
      to,
      replaceFrom,
      replaceTo,
      innerOffset,
      latex,
      display,
      isBlock,
    });
  }

  return blocks;
}

class KatexInlineWidget extends WidgetType {
  constructor(
    readonly latex: string,
    readonly html: string,
    readonly innerOffset: number
  ) {
    super();
  }

  eq(other: KatexInlineWidget): boolean {
    return other.latex === this.latex && other.innerOffset === this.innerOffset;
  }

  toDOM(view: EditorView): HTMLElement {
    const span = document.createElement('span');
    span.className = 'prism-math-inline';
    span.dataset.prismMath = 'inline';
    span.title = '单击编辑源码 · 双击在公式工作台打开';
    span.innerHTML = this.html;

    span.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || e.altKey) return;
      e.preventDefault();
      e.stopPropagation();
      try {
        const pos = view.posAtDOM(span);
        const target = Math.min(pos + this.innerOffset, view.state.doc.length);
        view.dispatch({
          selection: { anchor: target },
          scrollIntoView: true,
        });
        view.focus();
      } catch {
        // Ignore if DOM already detached
      }
    });

    return span;
  }

  ignoreEvent(event: Event): boolean {
    if (event.type === 'mousedown') {
      const me = event as MouseEvent;
      return me.button === 0 && !me.altKey;
    }
    return false;
  }
}

class KatexDisplayWidget extends WidgetType {
  constructor(
    readonly latex: string,
    readonly html: string,
    readonly innerOffset: number
  ) {
    super();
  }

  eq(other: KatexDisplayWidget): boolean {
    return other.latex === this.latex && other.innerOffset === this.innerOffset;
  }

  toDOM(view: EditorView): HTMLElement {
    const container = document.createElement('div');
    container.className = 'prism-math-display';
    container.dataset.prismMath = 'display';
    container.title = '单击编辑源码 · 双击在公式工作台打开';

    const inner = document.createElement('div');
    inner.className = 'prism-math-display-inner';
    inner.innerHTML = this.html;
    container.appendChild(inner);

    container.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || e.altKey) return;
      // Let the user drag a horizontal scrollbar on wide matrices without collapsing
      if (container.scrollWidth > container.clientWidth) {
        const rect = container.getBoundingClientRect();
        if (e.clientY > rect.bottom - 10) return;
      }
      e.preventDefault();
      e.stopPropagation();
      try {
        const pos = view.posAtDOM(container);
        const target = Math.min(pos + this.innerOffset, view.state.doc.length);
        view.dispatch({
          selection: { anchor: target },
          scrollIntoView: true,
        });
        view.focus();
      } catch {
        // Ignore if DOM already detached
      }
    });

    return container;
  }

  ignoreEvent(event: Event): boolean {
    if (event.type === 'mousedown') {
      const me = event as MouseEvent;
      return me.button === 0 && !me.altKey;
    }
    return event.type === 'wheel' || event.type === 'scroll';
  }
}

function selectionIntersects(state: EditorState, from: number, to: number): boolean {
  for (const range of state.selection.ranges) {
    if (range.from <= to && range.to >= from) {
      return true;
    }
  }
  return false;
}

function computeActiveMask(
  state: EditorState,
  blocks: MathBlock[],
  mode: MathPreviewMode
): string {
  const showInline = mode === 'inline' || mode === 'live';
  const showDisplay = mode === 'display' || mode === 'live';
  if (!showInline && !showDisplay) return '';

  let key = '';
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.display ? !showDisplay : !showInline) continue;
    if (selectionIntersects(state, b.replaceFrom, b.replaceTo)) {
      key += `${i},`;
    }
  }
  return key;
}

function buildKatexDecorations(
  state: EditorState,
  blocks: MathBlock[],
  mode: MathPreviewMode
): DecorationSet {
  const showInline = mode === 'inline' || mode === 'live';
  const showDisplay = mode === 'display' || mode === 'live';
  const builder = new RangeSetBuilder<Decoration>();

  if (!showInline && !showDisplay) {
    return builder.finish();
  }

  for (const b of blocks) {
    if (b.display ? !showDisplay : !showInline) continue;

    // Reveal raw LaTeX source whenever cursor or selection intersects this math block
    if (selectionIntersects(state, b.replaceFrom, b.replaceTo)) continue;

    // Skip malformed / incomplete formulas while typing so raw source stays clean without flicker
    const renderAsDisplay = b.display && b.isBlock;
    const rendered = renderKatexCached(b.latex, renderAsDisplay);
    if (rendered.hasError || !rendered.html) continue;

    if (renderAsDisplay) {
      builder.add(
        b.replaceFrom,
        b.replaceTo,
        Decoration.replace({
          widget: new KatexDisplayWidget(b.latex, rendered.html, b.innerOffset),
          block: true,
        })
      );
    } else {
      builder.add(
        b.replaceFrom,
        b.replaceTo,
        Decoration.replace({
          widget: new KatexInlineWidget(b.latex, rendered.html, b.innerOffset),
        })
      );
    }
  }

  return builder.finish();
}

interface KatexFieldState {
  blocks: MathBlock[];
  activeMask: string;
  decos: DecorationSet;
}

function createKatexStateField(mode: MathPreviewMode): StateField<KatexFieldState> {
  return StateField.define<KatexFieldState>({
    create(state) {
      const blocks = parseMathBlocks(state.doc);
      const activeMask = computeActiveMask(state, blocks, mode);
      const decos = buildKatexDecorations(state, blocks, mode);
      return { blocks, activeMask, decos };
    },
    update(value, tr) {
      if (tr.docChanged) {
        const blocks = parseMathBlocks(tr.state.doc);
        const activeMask = computeActiveMask(tr.state, blocks, mode);
        const decos = buildKatexDecorations(tr.state, blocks, mode);
        return { blocks, activeMask, decos };
      }
      if (tr.selection) {
        const nextMask = computeActiveMask(tr.state, value.blocks, mode);
        if (nextMask === value.activeMask) {
          return value;
        }
        const decos = buildKatexDecorations(tr.state, value.blocks, mode);
        return { blocks: value.blocks, activeMask: nextMask, decos };
      }
      return value;
    },
    provide: (f) => EditorView.decorations.from(f, (v) => v.decos),
  });
}

function createKatexHoverTooltip(field: StateField<KatexFieldState>): Extension {
  return hoverTooltip(
    (view, pos) => {
      const fieldState = view.state.field(field, false);
      const blocks = fieldState ? fieldState.blocks : parseMathBlocks(view.state.doc);

      for (const b of blocks) {
        if (pos >= b.from && pos <= b.to) {
          const rendered = renderKatexCached(b.latex, b.display);
          if (!rendered.html) return null;
          return {
            pos: b.from,
            end: b.to,
            above: true,
            create() {
              const dom = document.createElement('div');
              dom.className = 'prism-katex-tooltip';
              dom.innerHTML = rendered.html;
              return { dom };
            },
          };
        }
      }

      return null;
    },
    { hoverTime: 220 }
  );
}

const katexBaseTheme = EditorView.baseTheme({
  '@keyframes prism-math-fade-in': {
    from: { opacity: 0 },
    to: { opacity: 1 },
  },
  '.prism-math-inline': {
    display: 'inline',
    verticalAlign: 'baseline',
    padding: '0 2px',
    borderRadius: '4px',
    cursor: 'text',
    backgroundColor: 'transparent',
    border: 'none',
    boxShadow: 'none',
    transition: 'background-color 140ms ease',
    animation: 'prism-math-fade-in 160ms ease-out',
  },
  '.prism-math-inline:hover': {
    backgroundColor: 'var(--prism-math-hover, rgba(148, 163, 184, 0.1))',
  },
  '.prism-math-inline .katex': {
    fontSize: '1.04em',
  },
  '.prism-math-display': {
    display: 'block',
    width: '100%',
    padding: '10px 8px',
    margin: '2px 0',
    overflowX: 'auto',
    overflowY: 'hidden',
    textAlign: 'center',
    cursor: 'text',
    borderRadius: '6px',
    backgroundColor: 'transparent',
    border: 'none',
    boxShadow: 'none',
    transition: 'background-color 140ms ease',
    animation: 'prism-math-fade-in 160ms ease-out',
  },
  '.prism-math-display:hover': {
    backgroundColor: 'var(--prism-math-hover, rgba(148, 163, 184, 0.08))',
  },
  '.prism-math-display-inner': {
    display: 'inline-block',
    minWidth: 'max-content',
    margin: '0 auto',
  },
  '.prism-math-display .katex-display': {
    margin: '0 !important',
  },
  '.prism-math-display .katex': {
    fontSize: '1.12em',
  },
});

export function katexPreviewExtension(mode: MathPreviewMode): Extension {
  if (mode === 'source') return [];
  const field = createKatexStateField(mode);
  return [katexBaseTheme, field, createKatexHoverTooltip(field)];
}
