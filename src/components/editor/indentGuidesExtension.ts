import { RangeSetBuilder, type Extension } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view';

const indentGuideMark = Decoration.mark({ class: 'cm-indent-guide-stop' });

const INDENT_STEP = 2;

function buildIndentGuides(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const doc = view.state.doc;
  const tabSize = view.state.tabSize;
  let lastLineNo = -1;

  for (const { from, to } of view.visibleRanges) {
    let pos = from;
    while (pos <= to) {
      const line = doc.lineAt(pos);
      if (line.number > lastLineNo) {
        lastLineNo = line.number;
        const text = line.text;

        // Measure strictly leading spaces/tabs only; prose and soft-wrapped segments get ZERO guides
        let wsEnd = 0;
        while (wsEnd < text.length) {
          const code = text.charCodeAt(wsEnd);
          if (code !== 32 && code !== 9) break;
          wsEnd++;
        }

        if (wsEnd > 0) {
          let totalCols = 0;
          for (let i = 0; i < wsEnd; i++) {
            totalCols += text.charCodeAt(i) === 9 ? tabSize - (totalCols % tabSize) : 1;
          }

          if (totalCols >= INDENT_STEP) {
            let col = 0;
            for (let i = 0; i < wsEnd; i++) {
              const code = text.charCodeAt(i);
              if (code === 9) {
                builder.add(line.from + i, line.from + i + 1, indentGuideMark);
                col += tabSize - (col % tabSize);
              } else {
                if (col % INDENT_STEP === 0 && col + INDENT_STEP <= totalCols) {
                  builder.add(line.from + i, line.from + i + 1, indentGuideMark);
                }
                col += 1;
              }
            }
          }
        }
      }

      if (line.to >= to) break;
      pos = line.to + 1;
    }
  }

  return builder.finish();
}

const indentGuidesPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = buildIndentGuides(view);
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged || update.geometryChanged) {
        this.decorations = buildIndentGuides(update.view);
      }
    }
  },
  {
    decorations: (v) => v.decorations,
  }
);

const indentGuidesTheme = EditorView.baseTheme({
  '.cm-indent-guide-stop': {
    position: 'relative',
  },
  '.cm-indent-guide-stop::before': {
    content: '""',
    position: 'absolute',
    left: '0',
    top: 'min(0px, calc(-0.5 * (var(--cm-line-height, 1.65) - 1.32) * 1em))',
    bottom: 'min(0px, calc(-0.5 * (var(--cm-line-height, 1.65) - 1.32) * 1em))',
    width: '1px',
    backgroundColor: 'var(--cm-indent-guide, rgba(148, 163, 184, 0.14))',
    pointerEvents: 'none',
  },
});

export function indentGuidesExtension(enabled: boolean): Extension {
  if (!enabled) return [];
  return [indentGuidesTheme, indentGuidesPlugin];
}
