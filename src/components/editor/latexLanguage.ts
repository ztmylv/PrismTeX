import { StreamLanguage, foldService } from '@codemirror/language';
import type { CompletionContext, CompletionResult, Completion } from '@codemirror/autocomplete';

interface LatexState {
  inMath: number; // 0 = text, 1 = $...$, 2 = $$...$$
  inCommand: boolean;
}

const HEADING_CMDS = /^\\(?:part|chapter|section|subsection|subsubsection|paragraph|subparagraph)\*?$/;
const STRUCT_CMDS = /^\\(?:begin|end|documentclass|usepackage|input|include|bibliography|bibliographystyle|newcommand|renewcommand|newtheorem)$/;

export const latexLanguage = StreamLanguage.define<LatexState>({
  name: 'latex',
  startState: () => ({ inMath: 0, inCommand: false }),
  token(stream, state) {
    // Comments
    if (stream.match(/^%.*/)) {
      return 'comment';
    }

    // Escaped special characters
    if (stream.match(/^\\[\\$%&#_{}~^,;!]/)) {
      return 'escape';
    }

    // Display math $$
    if (stream.match('$$')) {
      state.inMath = state.inMath === 2 ? 0 : 2;
      return 'keyword';
    }

    // Inline math $
    if (stream.match('$')) {
      if (state.inMath === 1) state.inMath = 0;
      else if (state.inMath === 0) state.inMath = 1;
      return 'keyword';
    }

    // \[ and \]
    if (stream.match(/^\\\[/) || stream.match(/^\\\]/)) {
      state.inMath = stream.current() === '\\[' ? 2 : 0;
      return 'keyword';
    }

    // Control sequence \foo
    if (stream.match(/^\\[a-zA-Z@]+\*?/)) {
      const cmd = stream.current();
      if (HEADING_CMDS.test(cmd)) return 'heading';
      if (STRUCT_CMDS.test(cmd)) return 'definitionKeyword';
      if (state.inMath > 0) return 'variableName';
      return 'keyword';
    }

    // Braces & brackets
    if (stream.match(/^[{}[\]()]/)) {
      return 'bracket';
    }

    // Math operators & table separators
    if (stream.match(/^[&^_=+\-*/<>|]/)) {
      return state.inMath > 0 ? 'operator' : 'punctuation';
    }

    // Numbers
    if (stream.match(/^\d+(?:\.\d+)?/)) {
      return 'number';
    }

    stream.next();
    return state.inMath > 0 ? 'string' : null;
  },
  languageData: {
    commentTokens: { line: '%' },
  },
});

const SECTION_LEVELS: Record<string, number> = {
  part: 0,
  chapter: 1,
  section: 2,
  subsection: 3,
  subsubsection: 4,
  paragraph: 5,
};

/**
 * Structural fold service for `\begin{env}...\end{env}` and `\section{...}` headings.
 */
export const latexFoldService = foldService.of((state, lineStart, lineEnd) => {
  const lineText = state.doc.sliceString(lineStart, lineEnd);

  // 1. \begin{env} folding
  const beginMatch = /\\begin\{([^}]+)\}/.exec(lineText);
  if (beginMatch) {
    const env = beginMatch[1];
    const beginRe = new RegExp(`\\\\begin\\{${env.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\}`, 'g');
    const endRe = new RegExp(`\\\\end\\{${env.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\}`, 'g');
    // Skip single-line \begin{x}...\end{x}
    if (endRe.test(lineText)) return null;

    let depth = 1;
    const startLineNo = state.doc.lineAt(lineStart).number;
    for (let ln = startLineNo + 1; ln <= state.doc.lines; ln++) {
      const l = state.doc.line(ln);
      beginRe.lastIndex = 0;
      endRe.lastIndex = 0;
      const begins = l.text.match(beginRe)?.length ?? 0;
      const ends = l.text.match(endRe)?.length ?? 0;
      depth += begins - ends;
      if (depth <= 0) {
        return { from: lineEnd, to: l.to };
      }
    }
    return null;
  }

  // 2. \section / \subsection folding
  const secMatch = /^\\(part|chapter|section|subsection|subsubsection|paragraph)\*?\{/.exec(lineText.trim());
  if (secMatch) {
    const level = SECTION_LEVELS[secMatch[1]];
    const startLineNo = state.doc.lineAt(lineStart).number;
    let lastLineTo = lineEnd;
    for (let ln = startLineNo + 1; ln <= state.doc.lines; ln++) {
      const l = state.doc.line(ln);
      const t = l.text.trim();
      if (t.startsWith('\\end{document}')) {
        return lastLineTo > lineEnd ? { from: lineEnd, to: lastLineTo } : null;
      }
      const nextSec = /^\\(part|chapter|section|subsection|subsubsection|paragraph)\*?\{/.exec(t);
      if (nextSec && SECTION_LEVELS[nextSec[1]] <= level) {
        return lastLineTo > lineEnd ? { from: lineEnd, to: lastLineTo } : null;
      }
      if (t.length > 0) lastLineTo = l.to;
    }
    return lastLineTo > lineEnd ? { from: lineEnd, to: lastLineTo } : null;
  }

  return null;
});

const ENVIRONMENTS = [
  'equation',
  'equation*',
  'align',
  'align*',
  'gather',
  'cases',
  'pmatrix',
  'bmatrix',
  'vmatrix',
  'itemize',
  'enumerate',
  'figure',
  'table',
  'tabular',
  'theorem',
  'lemma',
  'proposition',
  'definition',
  'proof',
  'abstract',
  'quote',
  'verbatim',
  'lstlisting',
  'center',
];

const COMMAND_COMPLETIONS: Completion[] = [
  { label: '\\section', apply: '\\section{}', detail: '一级章节', type: 'keyword' },
  { label: '\\subsection', apply: '\\subsection{}', detail: '二级章节', type: 'keyword' },
  { label: '\\subsubsection', apply: '\\subsubsection{}', detail: '三级章节', type: 'keyword' },
  { label: '\\paragraph', apply: '\\paragraph{}', detail: '段落标题', type: 'keyword' },
  { label: '\\textbf', apply: '\\textbf{}', detail: '粗体', type: 'function' },
  { label: '\\textit', apply: '\\textit{}', detail: '斜体', type: 'function' },
  { label: '\\emph', apply: '\\emph{}', detail: '强调', type: 'function' },
  { label: '\\texttt', apply: '\\texttt{}', detail: '等宽代码', type: 'function' },
  { label: '\\underline', apply: '\\underline{}', detail: '下划线', type: 'function' },
  { label: '\\frac', apply: '\\frac{}{}', detail: '分式', type: 'function' },
  { label: '\\dfrac', apply: '\\dfrac{}{}', detail: '行间分式', type: 'function' },
  { label: '\\sqrt', apply: '\\sqrt{}', detail: '根式', type: 'function' },
  { label: '\\sum', apply: '\\sum_{i=1}^{n}', detail: '求和', type: 'variable' },
  { label: '\\prod', apply: '\\prod_{i=1}^{n}', detail: '连乘', type: 'variable' },
  { label: '\\int', apply: '\\int_{a}^{b}', detail: '积分', type: 'variable' },
  { label: '\\lim', apply: '\\lim_{x \\to \\infty}', detail: '极限', type: 'variable' },
  { label: '\\partial', apply: '\\partial', detail: '偏导符号 ∂', type: 'variable' },
  { label: '\\nabla', apply: '\\nabla', detail: '梯度 ∇', type: 'variable' },
  { label: '\\infty', apply: '\\infty', detail: '无穷大 ∞', type: 'variable' },
  { label: '\\mathbb', apply: '\\mathbb{R}', detail: '黑板粗体', type: 'function' },
  { label: '\\mathcal', apply: '\\mathcal{}', detail: '花体字母', type: 'function' },
  { label: '\\mathbf', apply: '\\mathbf{}', detail: '数学粗体', type: 'function' },
  { label: '\\mathrm', apply: '\\mathrm{}', detail: '正体文字', type: 'function' },
  { label: '\\operatorname', apply: '\\operatorname{}', detail: '自定义算子', type: 'function' },
  { label: '\\left', apply: '\\left(  \\right)', detail: '自适应括号', type: 'keyword' },
  { label: '\\label', apply: '\\label{}', detail: '引用标签', type: 'property' },
  { label: '\\ref', apply: '\\ref{}', detail: '交叉引用', type: 'property' },
  { label: '\\eqref', apply: '\\eqref{}', detail: '公式引用', type: 'property' },
  { label: '\\cite', apply: '\\cite{}', detail: '文献引用', type: 'property' },
  { label: '\\usepackage', apply: '\\usepackage{}', detail: '导入宏包', type: 'keyword' },
  { label: '\\includegraphics', apply: '\\includegraphics[width=0.8\\linewidth]{}', detail: '插入图片', type: 'function' },
  { label: '\\caption', apply: '\\caption{}', detail: '图表标题', type: 'property' },
  { label: '\\item', apply: '\\item ', detail: '列表项', type: 'keyword' },
  { label: '\\alpha', detail: 'α', type: 'constant' },
  { label: '\\beta', detail: 'β', type: 'constant' },
  { label: '\\gamma', detail: 'γ', type: 'constant' },
  { label: '\\delta', detail: 'δ', type: 'constant' },
  { label: '\\epsilon', detail: 'ϵ', type: 'constant' },
  { label: '\\varepsilon', detail: 'ε', type: 'constant' },
  { label: '\\theta', detail: 'θ', type: 'constant' },
  { label: '\\lambda', detail: 'λ', type: 'constant' },
  { label: '\\mu', detail: 'μ', type: 'constant' },
  { label: '\\pi', detail: 'π', type: 'constant' },
  { label: '\\sigma', detail: 'σ', type: 'constant' },
  { label: '\\phi', detail: 'ϕ', type: 'constant' },
  { label: '\\omega', detail: 'ω', type: 'constant' },
  { label: '\\Delta', detail: 'Δ', type: 'constant' },
  { label: '\\Sigma', detail: 'Σ', type: 'constant' },
  { label: '\\Omega', detail: 'Ω', type: 'constant' },
  { label: '\\approx', detail: '≈', type: 'operator' },
  { label: '\\equiv', detail: '≡', type: 'operator' },
  { label: '\\leq', detail: '≤', type: 'operator' },
  { label: '\\geq', detail: '≥', type: 'operator' },
  { label: '\\neq', detail: '≠', type: 'operator' },
  { label: '\\in', detail: '∈', type: 'operator' },
  { label: '\\subset', detail: '⊂', type: 'operator' },
  { label: '\\forall', detail: '∀', type: 'operator' },
  { label: '\\exists', detail: '∃', type: 'operator' },
  { label: '\\rightarrow', detail: '→', type: 'operator' },
  { label: '\\Rightarrow', detail: '⇒', type: 'operator' },
  { label: '\\iff', detail: '⟺', type: 'operator' },
  { label: '\\begin', apply: '\\begin{}\n  \n\\end{}', detail: '开始环境', type: 'keyword' },
];

export function latexCompletions(context: CompletionContext): CompletionResult | null {
  // 1. Inside \begin{...} -> suggest environment and auto-close \end{...}
  const beginCtx = context.matchBefore(/\\begin\{[a-zA-Z*]*/);
  if (beginCtx) {
    const prefix = beginCtx.text.slice('\\begin{'.length);
    const from = beginCtx.from + '\\begin{'.length;
    return {
      from,
      options: ENVIRONMENTS.filter((e) => e.startsWith(prefix)).map((env) => ({
        label: env,
        type: 'class',
        detail: '环境 (自动闭合)',
        apply: (view, _completion, start, end) => {
          const line = view.state.doc.lineAt(start);
          const indent = /^\s*/.exec(line.text)?.[0] ?? '';
          const closeBrace = view.state.doc.sliceString(end, end + 1) === '}' ? end + 1 : end;
          const insert = `${env}}\n${indent}  \n${indent}\\end{${env}}`;
          const cursorOffset = start + `${env}}\n${indent}  `.length;
          view.dispatch({
            changes: { from: start, to: closeBrace, insert },
            selection: { anchor: cursorOffset },
          });
        },
      })),
    };
  }

  // 2. General \command completion
  const cmdCtx = context.matchBefore(/\\[a-zA-Z]*/);
  if (!cmdCtx || (cmdCtx.from === cmdCtx.to && !context.explicit)) return null;

  return {
    from: cmdCtx.from,
    options: COMMAND_COMPLETIONS,
    validFor: /^\\[a-zA-Z]*$/,
  };
}
