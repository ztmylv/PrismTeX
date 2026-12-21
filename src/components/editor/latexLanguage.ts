import { StreamLanguage, foldService } from '@codemirror/language';
import type { CompletionContext, CompletionResult, Completion } from '@codemirror/autocomplete';

type BraceContext = 'normal' | 'env-begin' | 'env-end' | 'heading' | 'link' | 'arg';
type ExpectArgKind = null | 'env-begin' | 'env-end' | 'heading' | 'link' | 'arg' | 'cmd';

interface LatexState {
  /** 0 = text, 1 = inline $...$ or \(...\), 2 = display $$...$$ or \[...\] */
  inMath: number;
  /** Nesting depth inside math environments such as equation / align / gather */
  mathEnvDepth: number;
  /** Immediate argument expectation right after a LaTeX command */
  expectArg: ExpectArgKind;
  /** Inside optional [...] bracket argument of a command */
  inOptBracket: number;
  /** Stack of open {...} contexts */
  braceStack: BraceContext[];
}

const HEADING_CMDS =
  /^\\(?:part|chapter|section|subsection|subsubsection|paragraph|subparagraph|title)\*?$/;

const STRUCT_CMDS =
  /^\\(?:begin|end|documentclass|usepackage|RequirePackage|input|include|bibliography|bibliographystyle|newcommand|renewcommand|providecommand|newtheorem|DeclareMathOperator|setmainfont|setsansfont|setmonofont|setCJKmainfont|setCJKsansfont|setCJKmonofont|geometry|hypersetup|definecolor)\*?$/;

const REF_CITE_CMDS =
  /^\\(?:cite|citep|citet|citeauthor|citeyear|citealt|citealp|autocite|textcite|parencite|footcite|nocite|ref|eqref|pageref|autoref|nameref|cref|Cref|vref|label|href|url)\*?$/;

const ARG_CMDS =
  /^\\(?:documentclass|usepackage|RequirePackage|input|include|includegraphics|bibliography|bibliographystyle|setmainfont|setsansfont|setmonofont|setCJKmainfont|setCJKsansfont|setCJKmonofont|geometry|hypersetup|color|textcolor|definecolor|pagestyle|thispagestyle|bibliographystyle|texttt|textbf|textit|emph|underline)\*?$/;

const MATH_ENVS = new Set([
  'equation',
  'equation*',
  'align',
  'align*',
  'gather',
  'gather*',
  'multline',
  'multline*',
  'flalign',
  'flalign*',
  'alignat',
  'alignat*',
  'eqnarray',
  'eqnarray*',
  'math',
  'displaymath',
  'split',
  'cases',
  'dcases',
  'rcases',
  'matrix',
  'pmatrix',
  'bmatrix',
  'Bmatrix',
  'vmatrix',
  'Vmatrix',
  'smallmatrix',
]);

function isMathActive(state: LatexState): boolean {
  return state.inMath > 0 || state.mathEnvDepth > 0;
}

export const latexLanguage = StreamLanguage.define<LatexState>({
  name: 'latex',
  startState: (): LatexState => ({
    inMath: 0,
    mathEnvDepth: 0,
    expectArg: null,
    inOptBracket: 0,
    braceStack: [],
  }),
  copyState: (state): LatexState => ({
    inMath: state.inMath,
    mathEnvDepth: state.mathEnvDepth,
    expectArg: state.expectArg,
    inOptBracket: state.inOptBracket,
    braceStack: state.braceStack.slice(),
  }),
  blankLine(state) {
    // Recover cleanly if the user is mid-edit on an unclosed inline $
    if (state.inMath === 1) state.inMath = 0;
    state.expectArg = null;
    state.inOptBracket = 0;
  },
  token(stream, state) {
    // 1. Comments (% ...)
    if (stream.match(/^%.*/)) {
      return 'comment';
    }

    // Preserve whitespace without resetting expectArg (handles \usepackage [opt] {pkg})
    if (stream.eatSpace()) {
      return null;
    }

    // 2. Display math delimiters $$ and \[ \]
    if (stream.match('$$')) {
      state.inMath = state.inMath === 2 ? 0 : 2;
      state.expectArg = null;
      return 'meta';
    }
    if (stream.match(/^\\\[/)) {
      state.inMath = 2;
      state.expectArg = null;
      return 'meta';
    }
    if (stream.match(/^\\\]/)) {
      if (state.inMath === 2) state.inMath = 0;
      state.expectArg = null;
      return 'meta';
    }

    // Inline math delimiters \( \) and $
    if (stream.match(/^\\\(/)) {
      state.inMath = 1;
      state.expectArg = null;
      return 'meta';
    }
    if (stream.match(/^\\\)/)) {
      if (state.inMath === 1) state.inMath = 0;
      state.expectArg = null;
      return 'meta';
    }
    if (stream.match('$')) {
      if (state.inMath === 1) state.inMath = 0;
      else if (state.inMath === 0) state.inMath = 1;
      state.expectArg = null;
      return 'meta';
    }

    // 3. Escaped special characters
    if (stream.match(/^\\[\\$%&#_{}~^,;!| ]/)) {
      state.expectArg = null;
      return 'escape';
    }

    // 4. Optional command arguments [...] (outside math)
    if (stream.peek() === '[' && !isMathActive(state) && (state.expectArg !== null || state.inOptBracket > 0)) {
      stream.next();
      state.inOptBracket++;
      return 'bracket';
    }
    if (stream.peek() === ']' && state.inOptBracket > 0) {
      stream.next();
      state.inOptBracket--;
      return 'bracket';
    }
    if (state.inOptBracket > 0) {
      if (stream.match(/^\\[a-zA-Z@]+\*?/)) {
        return 'keyword';
      }
      if (stream.match(/^[^\\[\]%{}]+/)) {
        return 'attributeValue';
      }
    }

    // 5. Opening & closing braces with semantic argument context
    if (stream.peek() === '{') {
      stream.next();
      let ctx: BraceContext = 'normal';
      if (state.expectArg === 'env-begin') ctx = 'env-begin';
      else if (state.expectArg === 'env-end') ctx = 'env-end';
      else if (state.expectArg === 'heading') ctx = 'heading';
      else if (state.expectArg === 'link') ctx = 'link';
      else if (state.expectArg === 'arg') ctx = 'arg';
      state.expectArg = null;
      state.braceStack.push(ctx);
      return 'bracket';
    }

    if (stream.peek() === '}') {
      stream.next();
      state.braceStack.pop();
      state.expectArg = null;
      return 'bracket';
    }

    const currentBrace = state.braceStack[state.braceStack.length - 1] ?? 'normal';

    // Inside \begin{envName} or \end{envName}
    if (currentBrace === 'env-begin' || currentBrace === 'env-end') {
      if (stream.match(/^[a-zA-Z0-9*._-]+/)) {
        const envName = stream.current();
        if (MATH_ENVS.has(envName)) {
          if (currentBrace === 'env-begin') state.mathEnvDepth++;
          else if (state.mathEnvDepth > 0) state.mathEnvDepth--;
        }
        return 'typeName';
      }
    }

    // Inside \cite{...} / \ref{...} / \eqref{...} / \label{...} / \url{...}
    if (currentBrace === 'link') {
      if (stream.match(/^[^}%\\]+/)) {
        return 'link';
      }
    }

    // 6. Control sequences \command
    if (stream.match(/^\\[a-zA-Z@]+\*?/)) {
      const cmd = stream.current();

      if (cmd === '\\begin') {
        state.expectArg = 'env-begin';
        return 'definitionKeyword';
      }
      if (cmd === '\\end') {
        state.expectArg = 'env-end';
        return 'definitionKeyword';
      }
      if (HEADING_CMDS.test(cmd)) {
        state.expectArg = 'heading';
        return 'heading';
      }
      if (REF_CITE_CMDS.test(cmd)) {
        state.expectArg = 'link';
        return 'link';
      }
      if (STRUCT_CMDS.test(cmd)) {
        state.expectArg = ARG_CMDS.test(cmd) ? 'arg' : 'cmd';
        return 'definitionKeyword';
      }
      if (isMathActive(state)) {
        state.expectArg = null;
        return 'variableName';
      }
      state.expectArg = ARG_CMDS.test(cmd) ? 'arg' : 'cmd';
      return 'keyword';
    }

    // Any other non-bracket token clears immediate expectArg
    state.expectArg = null;

    // Inside \section{...} heading title (non-math text)
    if (currentBrace === 'heading' && !isMathActive(state)) {
      if (stream.match(/^[^\\{}$%]+/)) {
        return 'heading';
      }
    }

    // Inside package / path / style argument {...} (non-math)
    if (currentBrace === 'arg' && !isMathActive(state)) {
      if (stream.match(/^[^\\{}$%]+/)) {
        return 'attributeValue';
      }
    }

    // 7. Brackets & parentheses
    if (stream.match(/^[[\]()]/)) {
      return 'bracket';
    }

    // 8. Math operators & alignment separators
    if (stream.match(/^[&^_=+\-*/<>|]/)) {
      return isMathActive(state) ? 'operator' : 'punctuation';
    }

    // Numbers
    if (stream.match(/^\d+(?:\.\d+)?/)) {
      return 'number';
    }

    // Math body vs plain prose text
    if (isMathActive(state)) {
      if (stream.match(/^[a-zA-Z]+/)) {
        return 'string';
      }
      stream.next();
      return 'string';
    }

    // Consume plain prose chunks cleanly (supports Chinese & English text efficiently)
    if (stream.match(/^[^\\{}$%[\]()&^_=+\-*/<>|0-9\s]+/)) {
      return null;
    }

    stream.next();
    return null;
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
    const escaped = env.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const beginRe = new RegExp(`\\\\begin\\{${escaped}\\}`, 'g');
    const endRe = new RegExp(`\\\\end\\{${escaped}\\}`, 'g');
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
  const secMatch = /^\\(part|chapter|section|subsection|subsubsection|paragraph)\*?\{/.exec(
    lineText.trim()
  );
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
  'gather*',
  'multline',
  'multline*',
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
  {
    label: '\\includegraphics',
    apply: '\\includegraphics[width=0.8\\linewidth]{}',
    detail: '插入图片',
    type: 'function',
  },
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
