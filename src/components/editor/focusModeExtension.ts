import { RangeSetBuilder, type Extension } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view';

const dimmedLineDeco = Decoration.line({ class: 'cm-focus-dimmed' });

const HEADING_RE = /^\\(?:section|subsection|subsubsection|chapter|part)\*?\{/;
const ENV_BEGIN_RE = /^\\begin\{([^}]+)\}/;
const ENV_END_RE = /^\\end\{([^}]+)\}/;

function isParagraphBoundary(lineText: string): boolean {
  const t = lineText.trim();
  if (t.length === 0) return true;
  if (HEADING_RE.test(t)) return true;
  return false;
}

function buildFocusDecorations(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const doc = view.state.doc;
  const cursorLineNo = doc.lineAt(view.state.selection.main.head).number;

  // Expand upwards to find active paragraph / environment start
  let startLine = cursorLineNo;
  let envDepthUp = 0;
  while (startLine > 1) {
    const curTrim = doc.line(startLine).text.trim();
    if (ENV_END_RE.test(curTrim) && startLine !== cursorLineNo) envDepthUp++;
    if (ENV_BEGIN_RE.test(curTrim) && envDepthUp > 0) envDepthUp--;

    if (envDepthUp === 0) {
      if (isParagraphBoundary(curTrim) && startLine !== cursorLineNo) {
        startLine += 1;
        break;
      }
      const prevTrim = doc.line(startLine - 1).text.trim();
      if (prevTrim.length === 0) break;
    }
    startLine -= 1;
  }

  // Expand downwards to find active paragraph / environment end
  let endLine = cursorLineNo;
  let envDepthDown = 0;
  const startCurTrim = doc.line(cursorLineNo).text.trim();
  if (ENV_BEGIN_RE.test(startCurTrim) && !ENV_END_RE.test(startCurTrim)) {
    envDepthDown = 1;
  }
  while (endLine < doc.lines) {
    const nextTrim = doc.line(endLine + 1).text.trim();
    if (envDepthDown === 0 && isParagraphBoundary(nextTrim)) break;
    if (ENV_BEGIN_RE.test(nextTrim)) envDepthDown++;
    if (ENV_END_RE.test(nextTrim) && envDepthDown > 0) envDepthDown--;
    endLine += 1;
  }

  // Only decorate lines inside visible viewport for 60fps
  const { from, to } = view.viewport;
  const firstVisible = doc.lineAt(from).number;
  const lastVisible = doc.lineAt(to).number;

  for (let ln = firstVisible; ln <= lastVisible; ln++) {
    if (ln < startLine || ln > endLine) {
      const line = doc.line(ln);
      builder.add(line.from, line.from, dimmedLineDeco);
    }
  }

  return builder.finish();
}

const focusPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = buildFocusDecorations(view);
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.selectionSet || update.viewportChanged) {
        this.decorations = buildFocusDecorations(update.view);
      }
    }
  },
  {
    decorations: (v) => v.decorations,
  }
);

export function focusModeExtension(enabled: boolean): Extension {
  return enabled ? focusPlugin : [];
}
