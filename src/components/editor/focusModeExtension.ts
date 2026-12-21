import { RangeSetBuilder, type Extension } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view';

const dimmedLineDeco = Decoration.line({ class: 'cm-focus-dimmed' });

function isParagraphBoundary(lineText: string): boolean {
  const t = lineText.trim();
  if (t.length === 0) return true;
  if (/^\\(?:section|subsection|subsubsection|chapter|part)\*?\{/.test(t)) return true;
  return false;
}

function buildFocusDecorations(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const doc = view.state.doc;
  const cursorLineNo = doc.lineAt(view.state.selection.main.head).number;

  // Expand upwards to find active paragraph start
  let startLine = cursorLineNo;
  while (startLine > 1) {
    const cur = doc.line(startLine);
    if (isParagraphBoundary(cur.text) && startLine !== cursorLineNo) {
      startLine += 1;
      break;
    }
    const prev = doc.line(startLine - 1);
    if (prev.text.trim().length === 0) break;
    startLine -= 1;
  }

  // Expand downwards to find active paragraph end
  let endLine = cursorLineNo;
  while (endLine < doc.lines) {
    const next = doc.line(endLine + 1);
    if (isParagraphBoundary(next.text)) break;
    endLine += 1;
  }

  // Keep a small comfortable range around visible viewport only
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
