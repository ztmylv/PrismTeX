import katex from 'katex';
import { RangeSetBuilder, StateField, type Extension } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, hoverTooltip, type DecorationSet } from '@codemirror/view';

interface MathBlock {
  from: number;
  to: number;
  latex: string;
  display: boolean;
}

const DISPLAY_MATH_REGEX =
  /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\begin\{(equation\*?|align\*?|gather\*?|multline\*?)\}([\s\S]+?)\\end\{\3\}/g;

const INLINE_MATH_REGEX = /(?<!\\)\$([^$\n]+?)(?<!\\)\$/g;

function cleanForKatex(latex: string, env?: string): string {
  const trimmed = latex.trim();
  if (!env) return trimmed;
  if (env.startsWith('align') || env.startsWith('gather') || env.startsWith('multline')) {
    return `\\begin{aligned}\n${trimmed.replace(/\\label\{[^}]*\}/g, '')}\n\\end{aligned}`;
  }
  return trimmed.replace(/\\label\{[^}]*\}/g, '');
}

function findDisplayMathBlocks(docText: string): MathBlock[] {
  const blocks: MathBlock[] = [];
  DISPLAY_MATH_REGEX.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = DISPLAY_MATH_REGEX.exec(docText)) !== null) {
    const raw = m[1] ?? m[2] ?? m[4] ?? '';
    const env = m[3];
    if (!raw.trim()) continue;
    blocks.push({
      from: m.index,
      to: m.index + m[0].length,
      latex: cleanForKatex(raw, env),
      display: true,
    });
  }
  return blocks;
}

class KatexBlockWidget extends WidgetType {
  constructor(
    readonly latex: string,
    readonly from: number,
    readonly to: number
  ) {
    super();
  }

  eq(other: KatexBlockWidget) {
    return other.latex === this.latex && other.from === this.from && other.to === this.to;
  }

  toDOM(view: EditorView) {
    const wrapper = document.createElement('div');
    wrapper.className = 'prism-katex-widget';
    wrapper.title = '点击编辑 LaTeX 源码';
    try {
      wrapper.innerHTML = katex.renderToString(this.latex, {
        displayMode: true,
        throwOnError: false,
        strict: false,
        trust: false,
      });
    } catch {
      wrapper.textContent = this.latex;
    }
    wrapper.addEventListener('mousedown', (e) => {
      e.preventDefault();
      view.dispatch({
        selection: { anchor: Math.min(this.from + 2, this.to) },
        scrollIntoView: true,
      });
      view.focus();
    });
    return wrapper;
  }

  ignoreEvent() {
    return false;
  }
}

function buildKatexDecorations(state: { doc: { toString: () => string }; selection: { main: { from: number; to: number } } }): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const text = state.doc.toString();
  // Limit scanning on very huge files for 60fps typing
  if (text.length > 180_000) return builder.finish();

  const blocks = findDisplayMathBlocks(text);
  const sel = state.selection.main;

  for (const b of blocks) {
    // Only render widget when cursor is NOT inside this math block
    const overlapsCursor = sel.from <= b.to && sel.to >= b.from;
    if (overlapsCursor) continue;

    // Place a floating rendered preview widget right after the closing line (keeps line numbers exact!)
    builder.add(
      b.to,
      b.to,
      Decoration.widget({
        widget: new KatexBlockWidget(b.latex, b.from, b.to),
        side: 1,
        block: true,
      })
    );
  }
  return builder.finish();
}

const katexField = StateField.define<DecorationSet>({
  create(state) {
    return buildKatexDecorations(state);
  },
  update(deco, tr) {
    if (tr.docChanged || tr.selection) {
      return buildKatexDecorations(tr.state);
    }
    return deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});

const katexHoverTooltip = hoverTooltip((view, pos) => {
  const line = view.state.doc.lineAt(pos);
  const text = line.text;
  const relPos = pos - line.from;

  // Check inline $...$ on hovered line
  INLINE_MATH_REGEX.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = INLINE_MATH_REGEX.exec(text)) !== null) {
    const start = m.index;
    const end = m.index + m[0].length;
    if (relPos >= start && relPos <= end) {
      const expr = m[1].trim();
      if (!expr) return null;
      return {
        pos: line.from + start,
        end: line.from + end,
        above: true,
        create() {
          const dom = document.createElement('div');
          dom.className = 'prism-katex-tooltip';
          try {
            dom.innerHTML = katex.renderToString(expr, {
              displayMode: false,
              throwOnError: false,
              strict: false,
              trust: false,
            });
          } catch {
            dom.textContent = expr;
          }
          return { dom };
        },
      };
    }
  }
  return null;
});

export function katexPreviewExtension(enabled: boolean): Extension {
  if (!enabled) return [];
  return [katexField, katexHoverTooltip];
}
