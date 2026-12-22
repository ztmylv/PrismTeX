import katex from 'katex';

export type FormulaFormat = 'inline' | 'display' | 'equation' | 'align';

export type FormulaCategoryId =
  | 'structures'
  | 'matrices'
  | 'greek'
  | 'operators'
  | 'functions'
  | 'templates';

export type MatrixEnv = 'pmatrix' | 'bmatrix' | 'vmatrix' | 'Bmatrix';

export interface FormulaItem {
  id: string;
  label: string;
  previewLatex: string;
  /** `#` marks where selected text (or cursor) is placed in plain LaTeX insertion */
  insertSnippet: string;
  /** Optional MathLive insertion snippet using `#@` (selection/cursor) and `#?` (placeholder) */
  mathliveSnippet?: string;
  /** Rich Chinese + English + LaTeX search keywords */
  keywords: string[];
  cursorBackOffset?: number;
  displayPreview?: boolean;
}

export interface FormulaCategory {
  id: FormulaCategoryId;
  label: string;
  items: FormulaItem[];
}

export interface KatexRenderResult {
  html: string;
  hasError: boolean;
}

const MAX_CACHE_ENTRIES = 512;
const katexCache = new Map<string, KatexRenderResult>();

export function renderKatexSafe(latex: string, displayMode: boolean): KatexRenderResult {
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

  const result: KatexRenderResult = { html, hasError };
  if (katexCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = katexCache.keys().next().value;
    if (oldest !== undefined) katexCache.delete(oldest);
  }
  katexCache.set(key, result);
  return result;
}

/**
 * Normalizes MathLive-specific output macros into standard LaTeX compatible with
 * both KaTeX and pdflatex/xelatex/tectonic.
 */
export function normalizeMathLiveLatex(raw: string): string {
  return raw
    .replace(/\\placeholder\{([^}]*)\}/g, '$1')
    .replace(/\\exponentialE\b/g, 'e')
    .replace(/\\imaginaryI\b/g, 'i')
    .replace(/\\imaginaryJ\b/g, 'j')
    .replace(/\\differentialD\b/g, '\\mathrm{d}')
    .replace(/\\doubleprime\b/g, '\\prime\\prime')
    .trim();
}

/**
 * Normalizes raw user LaTeX for KaTeX preview (e.g. wrapping bare `align` body
 * containing `&` / `\\` inside `aligned` so KaTeX renders it cleanly).
 */
export function prepareLatexForPreview(rawLatex: string, format: FormulaFormat): string {
  const stripped = rawLatex
    .replace(/\\label\{[^}]*\}/g, '')
    .replace(/\\nonumber\b/g, '')
    .trim();

  if (!stripped) return '';

  if (format === 'align' && !/\\begin\{(?:aligned|align\*?|gather|gathered|cases)\}/.test(stripped)) {
    return `\\begin{aligned}\n${stripped}\n\\end{aligned}`;
  }

  if (/^\\begin\{align\*?\}([\s\S]*)\\end\{align\*?\}$/.test(stripped)) {
    return stripped.replace(
      /^\\begin\{align\*?\}([\s\S]*)\\end\{align\*?\}$/,
      '\\begin{aligned}$1\\end{aligned}'
    );
  }

  return stripped;
}

export function buildMatrixLatex(rows: number, cols: number, env: MatrixEnv): string {
  const safeRows = Math.min(6, Math.max(1, Math.round(rows)));
  const safeCols = Math.min(6, Math.max(1, Math.round(cols)));

  const bodyLines: string[] = [];
  for (let r = 1; r <= safeRows; r++) {
    const cells: string[] = [];
    for (let c = 1; c <= safeCols; c++) {
      const cell = safeRows === 1 && safeCols === 1 ? 'a' : `a_{${r}${c}}`;
      cells.push(r === 1 && c === 1 ? `#${cell}` : cell);
    }
    const suffix = r < safeRows ? ' \\\\' : '';
    bodyLines.push(`  ${cells.join(' & ')}${suffix}`);
  }

  return `\\begin{${env}}\n${bodyLines.join('\n')}\n\\end{${env}}`;
}

/**
 * Builds a MathLive-native matrix snippet with `#@` at cell (1,1) and `#?` placeholders
 * for remaining cells so Tab jumps smoothly cell-by-cell.
 */
export function buildMatrixMathLiveSnippet(rows: number, cols: number, env: MatrixEnv): string {
  const safeRows = Math.min(6, Math.max(1, Math.round(rows)));
  const safeCols = Math.min(6, Math.max(1, Math.round(cols)));

  const bodyLines: string[] = [];
  for (let r = 1; r <= safeRows; r++) {
    const cells: string[] = [];
    for (let c = 1; c <= safeCols; c++) {
      cells.push(r === 1 && c === 1 ? '#@' : '#?');
    }
    bodyLines.push(cells.join(' & '));
  }

  return `\\begin{${env}} ${bodyLines.join(' \\\\ ')} \\end{${env}}`;
}

export function toMathLiveSnippet(item: FormulaItem): string {
  if (item.mathliveSnippet) return item.mathliveSnippet;
  if (item.insertSnippet.includes('#')) {
    return item.insertSnippet
      .replace('#', '#@')
      .replace(/\{\}/g, '{#?}')
      .replace(/_\{\}/g, '_{#?}');
  }
  return item.insertSnippet;
}

export function wrapFormulaLatex(
  rawLatex: string,
  format: FormulaFormat,
  baseIndent: string
): string {
  const trimmed = rawLatex.trim();
  if (!trimmed) return '';

  if (format === 'inline') {
    const singleLine = trimmed.replace(/\s*\r?\n\s*/g, ' ');
    return `$${singleLine}$`;
  }

  const lines = trimmed.split(/\r?\n/);
  const indentedBody = lines
    .map((line, index) => {
      if (index === 0) return line;
      return line.trim().length === 0 ? '' : `${baseIndent}  ${line}`;
    })
    .join('\n');

  if (format === 'display') {
    return `$$\n${baseIndent}  ${indentedBody}\n${baseIndent}$$`;
  }

  if (format === 'equation') {
    return `\\begin{equation}\n${baseIndent}  ${indentedBody}\n${baseIndent}\\end{equation}`;
  }

  return `\\begin{align}\n${baseIndent}  ${indentedBody}\n${baseIndent}\\end{align}`;
}

/**
 * Balanced Mode inline shortcuts (Desmos + Word style):
 * Explicitly omits aggressive plain-word shortcuts (`pi`, `alpha`, `sin`, `max`, `sum`, `in`, etc.)
 * so typing variable names never gets hijacked, while keeping safe multi-char operator shortcuts.
 * Structural keys (`/`, `^`, `_`, paired brackets) and `\command` popover remain handled natively.
 */
export const BALANCED_INLINE_SHORTCUTS: Record<string, string> = {
  '<=': '\\le',
  '>=': '\\ge',
  '!=': '\\ne',
  '->': '\\to',
  '<-': '\\leftarrow',
  '=>': '\\Rightarrow',
  '<=>': '\\Leftrightarrow',
  '+-': '\\pm',
  '-+': '\\mp',
  '~~': '\\approx',
  '...': '\\dots',
  "''": '^{\\prime\\prime}',
  "'''": '^{\\prime\\prime\\prime}',
};

export const FORMULA_FORMATS: { id: FormulaFormat; label: string; shortLabel: string }[] = [
  { id: 'inline', label: '行内 $...$', shortLabel: '行内' },
  { id: 'display', label: '行间 $$...$$', shortLabel: '行间' },
  { id: 'equation', label: '编号 equation', shortLabel: 'equation' },
  { id: 'align', label: '对齐 align', shortLabel: 'align' },
];

export const MATRIX_ENV_OPTIONS: { env: MatrixEnv; label: string; preview: string }[] = [
  { env: 'pmatrix', label: '( )', preview: '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}' },
  { env: 'bmatrix', label: '[ ]', preview: '\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}' },
  { env: 'vmatrix', label: '| |', preview: '\\begin{vmatrix} a & b \\\\ c & d \\end{vmatrix}' },
  { env: 'Bmatrix', label: '{ }', preview: '\\begin{Bmatrix} a & b \\\\ c & d \\end{Bmatrix}' },
];

export const FORMULA_CATEGORIES: FormulaCategory[] = [
  {
    id: 'structures',
    label: '常用结构',
    items: [
      {
        id: 'frac',
        label: '分式',
        previewLatex: '\\frac{a}{b}',
        insertSnippet: '\\frac{#}{}',
        mathliveSnippet: '\\frac{#@}{#?}',
        keywords: ['fraction', 'divide', 'ratio', '分式', '分数', '除法', 'frac'],
      },
      {
        id: 'partial-frac',
        label: '偏导',
        previewLatex: '\\frac{\\partial f}{\\partial x}',
        insertSnippet: '\\frac{\\partial #}{\\partial }',
        mathliveSnippet: '\\frac{\\partial #@}{\\partial #?}',
        keywords: ['partial', 'derivative', '偏导', '导数', '微分', 'calculus'],
      },
      {
        id: 'deriv-frac',
        label: '导数',
        previewLatex: '\\frac{\\mathrm{d}y}{\\mathrm{d}x}',
        insertSnippet: '\\frac{\\mathrm{d}#}{\\mathrm{d}x}',
        mathliveSnippet: '\\frac{\\mathrm{d}#@}{\\mathrm{d}#?}',
        keywords: ['derivative', 'differential', 'dydx', '导数', '微分', '微积分'],
      },
      {
        id: 'sqrt',
        label: '平方根',
        previewLatex: '\\sqrt{x}',
        insertSnippet: '\\sqrt{#}',
        mathliveSnippet: '\\sqrt{#@}',
        keywords: ['sqrt', 'root', 'radical', 'square root', '平方根', '根号', '开方'],
      },
      {
        id: 'nroot',
        label: 'n次根',
        previewLatex: '\\sqrt[n]{x}',
        insertSnippet: '\\sqrt[n]{#}',
        mathliveSnippet: '\\sqrt[#?]{#@}',
        keywords: ['nth root', 'sqrt', 'root', 'n次根', '高次根', '开n次方'],
      },
      {
        id: 'sup',
        label: '上标',
        previewLatex: 'x^{n}',
        insertSnippet: '^{#}',
        mathliveSnippet: '^{#@}',
        keywords: ['superscript', 'power', 'exponent', '上标', '幂', '次方'],
      },
      {
        id: 'sub',
        label: '下标',
        previewLatex: 'x_{i}',
        insertSnippet: '_{#}',
        mathliveSnippet: '_{#@}',
        keywords: ['subscript', 'index', '下标', '脚标', '索引'],
      },
      {
        id: 'subsup',
        label: '上下标',
        previewLatex: 'x_{i}^{n}',
        insertSnippet: '_{#}^{}',
        mathliveSnippet: '_{#@}^{#?}',
        keywords: ['sub sup', 'index power', '上下标', '脚标', '幂'],
      },
      {
        id: 'sum',
        label: '求和',
        previewLatex: '\\sum_{i=1}^{n}',
        insertSnippet: '\\sum_{i=1}^{n} #',
        mathliveSnippet: '\\sum_{#?=1}^{#?} #@',
        keywords: ['sum', 'sigma', 'summation', 'series', '求和', '累加', '级数'],
      },
      {
        id: 'prod',
        label: '连乘',
        previewLatex: '\\prod_{i=1}^{n}',
        insertSnippet: '\\prod_{i=1}^{n} #',
        mathliveSnippet: '\\prod_{#?=1}^{#?} #@',
        keywords: ['prod', 'product', 'pi', '连乘', '乘积'],
      },
      {
        id: 'int',
        label: '积分',
        previewLatex: '\\int_{a}^{b}',
        insertSnippet: '\\int_{a}^{b} # \\,dx',
        mathliveSnippet: '\\int_{#?}^{#?} #@ \\,\\mathrm{d}x',
        keywords: ['integral', 'int', 'definite', '积分', '定积分', '微积分', 'calculus'],
      },
      {
        id: 'iint',
        label: '二重积分',
        previewLatex: '\\iint_{D}',
        insertSnippet: '\\iint_{D} # \\,dA',
        mathliveSnippet: '\\iint_{#?} #@ \\,\\mathrm{d}A',
        keywords: ['double integral', 'iint', '二重积分', '面积分', '微积分'],
      },
      {
        id: 'oint',
        label: '环路积分',
        previewLatex: '\\oint_{C}',
        insertSnippet: '\\oint_{C} # \\,ds',
        mathliveSnippet: '\\oint_{#?} #@ \\,\\mathrm{d}s',
        keywords: ['contour integral', 'oint', 'closed integral', '环路积分', '曲线积分', '围道'],
      },
      {
        id: 'lim',
        label: '极限',
        previewLatex: '\\lim_{x \\to \\infty}',
        insertSnippet: '\\lim_{x \\to \\infty} #',
        mathliveSnippet: '\\lim_{#? \\to #?} #@',
        keywords: ['limit', 'lim', 'approach', '极限', '趋近', '无穷'],
      },
      {
        id: 'binom',
        label: '二项式',
        previewLatex: '\\binom{n}{k}',
        insertSnippet: '\\binom{#}{}',
        mathliveSnippet: '\\binom{#@}{#?}',
        keywords: ['binom', 'choose', 'combination', 'binomial', '组合数', '二项式'],
      },
      {
        id: 'paren',
        label: '自适应括号',
        previewLatex: '\\left( x \\right)',
        insertSnippet: '\\left( # \\right)',
        mathliveSnippet: '\\left( #@ \\right)',
        keywords: ['parentheses', 'brackets', 'left right', '圆括号', '自适应括号', '括号'],
      },
      {
        id: 'bracket',
        label: '方括号',
        previewLatex: '\\left[ x \\right]',
        insertSnippet: '\\left[ # \\right]',
        mathliveSnippet: '\\left[ #@ \\right]',
        keywords: ['square brackets', 'brackets', '方括号', '中括号'],
      },
      {
        id: 'norm',
        label: '范数',
        previewLatex: '\\left\\| x \\right\\|',
        insertSnippet: '\\left\\| # \\right\\|',
        mathliveSnippet: '\\left\\| #@ \\right\\|',
        keywords: ['norm', 'length', 'double bar', '范数', '模长', '向量范数'],
      },
      {
        id: 'abs',
        label: '绝对值',
        previewLatex: '\\left| x \\right|',
        insertSnippet: '\\left| # \\right|',
        mathliveSnippet: '\\left| #@ \\right|',
        keywords: ['abs', 'absolute', 'value', '绝对值', '模'],
      },
      {
        id: 'vec',
        label: '向量',
        previewLatex: '\\vec{v}',
        insertSnippet: '\\vec{#}',
        mathliveSnippet: '\\vec{#@}',
        keywords: ['vector', 'vec', 'arrow', '向量', '矢量', '箭头'],
      },
      {
        id: 'hat',
        label: '帽子',
        previewLatex: '\\hat{x}',
        insertSnippet: '\\hat{#}',
        mathliveSnippet: '\\hat{#@}',
        keywords: ['hat', 'estimate', 'circumflex', '帽子', '估计值', '单位向量'],
      },
      {
        id: 'tilde',
        label: '波浪线',
        previewLatex: '\\tilde{x}',
        insertSnippet: '\\tilde{#}',
        mathliveSnippet: '\\tilde{#@}',
        keywords: ['tilde', 'wave', '波浪', '近似'],
      },
      {
        id: 'overline',
        label: '上划线',
        previewLatex: '\\overline{x}',
        insertSnippet: '\\overline{#}',
        mathliveSnippet: '\\overline{#@}',
        keywords: ['overline', 'bar', 'mean', 'conjugate', '上划线', '平均值', '共轭'],
      },
      {
        id: 'underbrace',
        label: '下花括号',
        previewLatex: '\\underbrace{a+b}_{n}',
        insertSnippet: '\\underbrace{#}_{}',
        mathliveSnippet: '\\underbrace{#@}_{#?}',
        keywords: ['underbrace', 'brace', 'annotate', '下花括号', '标注'],
      },
      {
        id: 'text',
        label: '文本',
        previewLatex: '\\text{Abc}',
        insertSnippet: '\\text{#}',
        mathliveSnippet: '\\text{#@}',
        keywords: ['text', 'string', 'word', '文本', '文字', '中文', '注释'],
      },
    ],
  },
  {
    id: 'matrices',
    label: '矩阵',
    items: [
      {
        id: 'pmatrix-2x2',
        label: '圆括号矩阵 2×2',
        previewLatex: '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}',
        insertSnippet: '\\begin{pmatrix}\n  #a & b \\\\\n  c & d\n\\end{pmatrix}',
        mathliveSnippet: '\\begin{pmatrix} #@ & #? \\\\ #? & #? \\end{pmatrix}',
        keywords: ['pmatrix', 'matrix', '2x2', '圆括号矩阵', '矩阵'],
      },
      {
        id: 'pmatrix-3x3',
        label: '圆括号矩阵 3×3',
        previewLatex: '\\begin{pmatrix} a & b & c \\\\ d & e & f \\\\ g & h & i \\end{pmatrix}',
        insertSnippet:
          '\\begin{pmatrix}\n  #a_{11} & a_{12} & a_{13} \\\\\n  a_{21} & a_{22} & a_{23} \\\\\n  a_{31} & a_{32} & a_{33}\n\\end{pmatrix}',
        mathliveSnippet:
          '\\begin{pmatrix} #@ & #? & #? \\\\ #? & #? & #? \\\\ #? & #? & #? \\end{pmatrix}',
        keywords: ['pmatrix', 'matrix', '3x3', '圆括号矩阵', '三阶矩阵', '矩阵'],
      },
      {
        id: 'bmatrix-2x2',
        label: '方括号矩阵 2×2',
        previewLatex: '\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}',
        insertSnippet: '\\begin{bmatrix}\n  #a & b \\\\\n  c & d\n\\end{bmatrix}',
        mathliveSnippet: '\\begin{bmatrix} #@ & #? \\\\ #? & #? \\end{bmatrix}',
        keywords: ['bmatrix', 'matrix', '2x2', '方括号矩阵', '矩阵'],
      },
      {
        id: 'vmatrix-det',
        label: '行列式',
        previewLatex: '\\begin{vmatrix} a & b \\\\ c & d \\end{vmatrix}',
        insertSnippet: '\\begin{vmatrix}\n  #a & b \\\\\n  c & d\n\\end{vmatrix}',
        mathliveSnippet: '\\begin{vmatrix} #@ & #? \\\\ #? & #? \\end{vmatrix}',
        keywords: ['vmatrix', 'determinant', 'det', '行列式', '矩阵'],
      },
      {
        id: 'cases',
        label: '分段函数',
        previewLatex: 'f(x) = \\begin{cases} x, & x \\ge 0 \\\\ -x, & x < 0 \\end{cases}',
        insertSnippet:
          'f(x) = \\begin{cases}\n  #x, & x \\geq 0 \\\\\n  -x, & x < 0\n\\end{cases}',
        mathliveSnippet: 'f(x) = \\begin{cases} #@, & x \\ge 0 \\\\ #?, & x < 0 \\end{cases}',
        keywords: ['cases', 'piecewise', '分段函数', '大括号', '分类讨论'],
      },
      {
        id: 'align-steps',
        label: '多行推导',
        previewLatex: '\\begin{aligned} f(x) &= (x+1)^2 \\\\ &= x^2 + 2x + 1 \\end{aligned}',
        insertSnippet:
          '\\begin{aligned}\n  #f(x) &= (x + 1)^2 \\\\\n       &= x^2 + 2x + 1\n\\end{aligned}',
        mathliveSnippet:
          '\\begin{aligned} #@ &= #? \\\\ &= #? \\end{aligned}',
        keywords: ['aligned', 'align', 'multiline', 'derivation', '多行', '对齐', '推导'],
      },
    ],
  },
  {
    id: 'greek',
    label: '希腊字母',
    items: [
      { id: 'alpha', label: 'alpha', previewLatex: '\\alpha', insertSnippet: '\\alpha', keywords: ['alpha', '阿尔法', '希腊', 'greek'] },
      { id: 'beta', label: 'beta', previewLatex: '\\beta', insertSnippet: '\\beta', keywords: ['beta', '贝塔', '希腊', 'greek'] },
      { id: 'gamma', label: 'gamma', previewLatex: '\\gamma', insertSnippet: '\\gamma', keywords: ['gamma', '伽马', '希腊', 'greek'] },
      { id: 'delta', label: 'delta', previewLatex: '\\delta', insertSnippet: '\\delta', keywords: ['delta', '德尔塔', '希腊', 'greek'] },
      { id: 'epsilon', label: 'epsilon', previewLatex: '\\epsilon', insertSnippet: '\\epsilon', keywords: ['epsilon', '艾普西龙', '希腊', 'greek'] },
      { id: 'varepsilon', label: 'varepsilon', previewLatex: '\\varepsilon', insertSnippet: '\\varepsilon', keywords: ['varepsilon', 'epsilon', '希腊', 'greek'] },
      { id: 'zeta', label: 'zeta', previewLatex: '\\zeta', insertSnippet: '\\zeta', keywords: ['zeta', '泽塔', '希腊', 'greek'] },
      { id: 'eta', label: 'eta', previewLatex: '\\eta', insertSnippet: '\\eta', keywords: ['eta', '伊塔', '希腊', 'greek'] },
      { id: 'theta', label: 'theta', previewLatex: '\\theta', insertSnippet: '\\theta', keywords: ['theta', '西塔', '角度', '希腊', 'greek'] },
      { id: 'vartheta', label: 'vartheta', previewLatex: '\\vartheta', insertSnippet: '\\vartheta', keywords: ['vartheta', 'theta', '希腊', 'greek'] },
      { id: 'iota', label: 'iota', previewLatex: '\\iota', insertSnippet: '\\iota', keywords: ['iota', '希腊', 'greek'] },
      { id: 'kappa', label: 'kappa', previewLatex: '\\kappa', insertSnippet: '\\kappa', keywords: ['kappa', '卡帕', '曲率', '希腊', 'greek'] },
      { id: 'lambda', label: 'lambda', previewLatex: '\\lambda', insertSnippet: '\\lambda', keywords: ['lambda', '拉姆达', '特征值', '希腊', 'greek'] },
      { id: 'mu', label: 'mu', previewLatex: '\\mu', insertSnippet: '\\mu', keywords: ['mu', '缪', '均值', '希腊', 'greek'] },
      { id: 'nu', label: 'nu', previewLatex: '\\nu', insertSnippet: '\\nu', keywords: ['nu', '努', '频率', '希腊', 'greek'] },
      { id: 'xi', label: 'xi', previewLatex: '\\xi', insertSnippet: '\\xi', keywords: ['xi', '克西', '希腊', 'greek'] },
      { id: 'pi', label: 'pi', previewLatex: '\\pi', insertSnippet: '\\pi', keywords: ['pi', '派', '圆周率', '希腊', 'greek'] },
      { id: 'rho', label: 'rho', previewLatex: '\\rho', insertSnippet: '\\rho', keywords: ['rho', '柔', '密度', '希腊', 'greek'] },
      { id: 'sigma', label: 'sigma', previewLatex: '\\sigma', insertSnippet: '\\sigma', keywords: ['sigma', '西格玛', '标准差', '希腊', 'greek'] },
      { id: 'tau', label: 'tau', previewLatex: '\\tau', insertSnippet: '\\tau', keywords: ['tau', '陶', '时间常数', '希腊', 'greek'] },
      { id: 'upsilon', label: 'upsilon', previewLatex: '\\upsilon', insertSnippet: '\\upsilon', keywords: ['upsilon', '希腊', 'greek'] },
      { id: 'phi', label: 'phi', previewLatex: '\\phi', insertSnippet: '\\phi', keywords: ['phi', '斐', '黄金比例', '希腊', 'greek'] },
      { id: 'varphi', label: 'varphi', previewLatex: '\\varphi', insertSnippet: '\\varphi', keywords: ['varphi', 'phi', '相位', '希腊', 'greek'] },
      { id: 'chi', label: 'chi', previewLatex: '\\chi', insertSnippet: '\\chi', keywords: ['chi', '卡方', '希腊', 'greek'] },
      { id: 'psi', label: 'psi', previewLatex: '\\psi', insertSnippet: '\\psi', keywords: ['psi', '普赛', '波函数', '希腊', 'greek'] },
      { id: 'omega', label: 'omega', previewLatex: '\\omega', insertSnippet: '\\omega', keywords: ['omega', '欧米伽', '角频率', '希腊', 'greek'] },
      { id: 'Gamma', label: 'Gamma', previewLatex: '\\Gamma', insertSnippet: '\\Gamma', keywords: ['Gamma', '伽马函数', '大写希腊', 'greek'] },
      { id: 'Delta', label: 'Delta', previewLatex: '\\Delta', insertSnippet: '\\Delta', keywords: ['Delta', '增量', '变化量', '大写希腊', 'greek'] },
      { id: 'Theta', label: 'Theta', previewLatex: '\\Theta', insertSnippet: '\\Theta', keywords: ['Theta', '大写希腊', 'greek'] },
      { id: 'Lambda', label: 'Lambda', previewLatex: '\\Lambda', insertSnippet: '\\Lambda', keywords: ['Lambda', '大写希腊', 'greek'] },
      { id: 'Xi', label: 'Xi', previewLatex: '\\Xi', insertSnippet: '\\Xi', keywords: ['Xi', '大写希腊', 'greek'] },
      { id: 'Pi', label: 'Pi', previewLatex: '\\Pi', insertSnippet: '\\Pi', keywords: ['Pi', '连乘', '大写希腊', 'greek'] },
      { id: 'Sigma', label: 'Sigma', previewLatex: '\\Sigma', insertSnippet: '\\Sigma', keywords: ['Sigma', '求和', '协方差', '大写希腊', 'greek'] },
      { id: 'Phi', label: 'Phi', previewLatex: '\\Phi', insertSnippet: '\\Phi', keywords: ['Phi', '磁通量', '正态分布', '大写希腊', 'greek'] },
      { id: 'Psi', label: 'Psi', previewLatex: '\\Psi', insertSnippet: '\\Psi', keywords: ['Psi', '大写希腊', 'greek'] },
      { id: 'Omega', label: 'Omega', previewLatex: '\\Omega', insertSnippet: '\\Omega', keywords: ['Omega', '欧姆', '样本空间', '大写希腊', 'greek'] },
    ],
  },
  {
    id: 'operators',
    label: '运算关系',
    items: [
      { id: 'pm', label: '加减', previewLatex: '\\pm', insertSnippet: '\\pm', keywords: ['pm', 'plus minus', '加减', '正负'] },
      { id: 'mp', label: '减加', previewLatex: '\\mp', insertSnippet: '\\mp', keywords: ['mp', 'minus plus', '减加', '负正'] },
      { id: 'times', label: '乘号', previewLatex: '\\times', insertSnippet: '\\times', keywords: ['times', 'multiply', 'cross', '乘号', '叉乘'] },
      { id: 'div', label: '除号', previewLatex: '\\div', insertSnippet: '\\div', keywords: ['div', 'divide', '除号'] },
      { id: 'cdot', label: '点乘', previewLatex: '\\cdot', insertSnippet: '\\cdot', keywords: ['cdot', 'dot', 'inner', '点乘', '内积'] },
      { id: 'otimes', label: '张量积', previewLatex: '\\otimes', insertSnippet: '\\otimes', keywords: ['otimes', 'tensor', 'kronecker', '张量积'] },
      { id: 'oplus', label: '直和', previewLatex: '\\oplus', insertSnippet: '\\oplus', keywords: ['oplus', 'xor', 'direct sum', '直和', '异或'] },
      { id: 'leq', label: '小于等于', previewLatex: '\\leq', insertSnippet: '\\leq', keywords: ['leq', 'le', '<=', 'less equal', '小于等于'] },
      { id: 'geq', label: '大于等于', previewLatex: '\\geq', insertSnippet: '\\geq', keywords: ['geq', 'ge', '>=', 'greater equal', '大于等于'] },
      { id: 'neq', label: '不等于', previewLatex: '\\neq', insertSnippet: '\\neq', keywords: ['neq', 'ne', '!=', 'not equal', '不等于'] },
      { id: 'approx', label: '约等于', previewLatex: '\\approx', insertSnippet: '\\approx', keywords: ['approx', '~~', 'approximate', '约等于', '近似'] },
      { id: 'equiv', label: '恒等于', previewLatex: '\\equiv', insertSnippet: '\\equiv', keywords: ['equiv', 'congruent', '恒等于', '同余', '等价'] },
      { id: 'sim', label: '相似', previewLatex: '\\sim', insertSnippet: '\\sim', keywords: ['sim', 'similar', 'distributed', '相似', '服从分布'] },
      { id: 'propto', label: '正比于', previewLatex: '\\propto', insertSnippet: '\\propto', keywords: ['propto', 'proportional', '正比于'] },
      { id: 'in', label: '属于', previewLatex: '\\in', insertSnippet: '\\in', keywords: ['in', 'element', 'member', '属于', '集合'] },
      { id: 'notin', label: '不属于', previewLatex: '\\notin', insertSnippet: '\\notin', keywords: ['notin', 'not element', '不属于', '集合'] },
      { id: 'subset', label: '真子集', previewLatex: '\\subset', insertSnippet: '\\subset', keywords: ['subset', '真子集', '子集'] },
      { id: 'subseteq', label: '子集', previewLatex: '\\subseteq', insertSnippet: '\\subseteq', keywords: ['subseteq', 'subset equal', '子集', '包含于'] },
      { id: 'cup', label: '并集', previewLatex: '\\cup', insertSnippet: '\\cup', keywords: ['cup', 'union', '并集', '集合'] },
      { id: 'cap', label: '交集', previewLatex: '\\cap', insertSnippet: '\\cap', keywords: ['cap', 'intersection', '交集', '集合'] },
      { id: 'emptyset', label: '空集', previewLatex: '\\emptyset', insertSnippet: '\\emptyset', keywords: ['emptyset', 'varnothing', 'null', '空集'] },
      { id: 'forall', label: '任意', previewLatex: '\\forall', insertSnippet: '\\forall', keywords: ['forall', 'for all', '任意', '全称量词'] },
      { id: 'exists', label: '存在', previewLatex: '\\exists', insertSnippet: '\\exists', keywords: ['exists', 'there exists', '存在', '存在量词'] },
      { id: 'infty', label: '无穷', previewLatex: '\\infty', insertSnippet: '\\infty', keywords: ['infty', 'infinity', '无穷', '无限'] },
      { id: 'nabla', label: '梯度', previewLatex: '\\nabla', insertSnippet: '\\nabla', keywords: ['nabla', 'grad', 'del', '梯度', '散度', '旋度'] },
      { id: 'partial', label: '偏微', previewLatex: '\\partial', insertSnippet: '\\partial', keywords: ['partial', '偏微', '偏导'] },
      { id: 'to', label: '趋于', previewLatex: '\\to', insertSnippet: '\\to', keywords: ['to', '->', 'arrow', 'right arrow', '趋于', '箭头'] },
      { id: 'leftarrow', label: '左箭头', previewLatex: '\\leftarrow', insertSnippet: '\\leftarrow', keywords: ['leftarrow', '<-', 'arrow', '左箭头'] },
      { id: 'Rightarrow', label: '推出', previewLatex: '\\Rightarrow', insertSnippet: '\\Rightarrow', keywords: ['Rightarrow', '=>', 'implies', '推出', '蕴含'] },
      { id: 'Leftrightarrow', label: '等价', previewLatex: '\\Leftrightarrow', insertSnippet: '\\Leftrightarrow', keywords: ['Leftrightarrow', '<=>', 'iff', '等价', '当且仅当'] },
      { id: 'mapsto', label: '映射到', previewLatex: '\\mapsto', insertSnippet: '\\mapsto', keywords: ['mapsto', 'map', '映射到', '函数映射'] },
      { id: 'perp', label: '垂直', previewLatex: '\\perp', insertSnippet: '\\perp', keywords: ['perp', 'orthogonal', 'perpendicular', '垂直', '正交'] },
      { id: 'parallel', label: '平行', previewLatex: '\\parallel', insertSnippet: '\\parallel', keywords: ['parallel', '平行'] },
      { id: 'cdots', label: '居中省略', previewLatex: '\\cdots', insertSnippet: '\\cdots', keywords: ['cdots', 'dots', '...', '居中省略', '省略号'] },
      { id: 'ldots', label: '底线省略', previewLatex: '\\ldots', insertSnippet: '\\ldots', keywords: ['ldots', 'dots', '底线省略', '省略号'] },
      { id: 'vdots', label: '竖省略', previewLatex: '\\vdots', insertSnippet: '\\vdots', keywords: ['vdots', 'vertical dots', '竖省略', '矩阵省略'] },
      { id: 'ddots', label: '斜省略', previewLatex: '\\ddots', insertSnippet: '\\ddots', keywords: ['ddots', 'diagonal dots', '斜省略', '矩阵省略'] },
    ],
  },
  {
    id: 'functions',
    label: '函数字体',
    items: [
      { id: 'sin', label: '正弦', previewLatex: '\\sin', insertSnippet: '\\sin(#)', mathliveSnippet: '\\sin(#@)', keywords: ['sin', 'sine', 'trig', '正弦', '三角函数'] },
      { id: 'cos', label: '余弦', previewLatex: '\\cos', insertSnippet: '\\cos(#)', mathliveSnippet: '\\cos(#@)', keywords: ['cos', 'cosine', 'trig', '余弦', '三角函数'] },
      { id: 'tan', label: '正切', previewLatex: '\\tan', insertSnippet: '\\tan(#)', mathliveSnippet: '\\tan(#@)', keywords: ['tan', 'tangent', 'trig', '正切', '三角函数'] },
      { id: 'ln', label: '自然对数', previewLatex: '\\ln', insertSnippet: '\\ln(#)', mathliveSnippet: '\\ln(#@)', keywords: ['ln', 'natural log', '自然对数', '对数'] },
      { id: 'log', label: '对数', previewLatex: '\\log', insertSnippet: '\\log(#)', mathliveSnippet: '\\log_{#?}(#@)', keywords: ['log', 'logarithm', '对数'] },
      { id: 'exp', label: '指数', previewLatex: '\\exp', insertSnippet: '\\exp(#)', mathliveSnippet: '\\exp(#@)', keywords: ['exp', 'exponential', '指数'] },
      { id: 'det', label: '行列式', previewLatex: '\\det', insertSnippet: '\\det(#)', mathliveSnippet: '\\det(#@)', keywords: ['det', 'determinant', '行列式'] },
      { id: 'max', label: '最大值', previewLatex: '\\max', insertSnippet: '\\max_{#}', mathliveSnippet: '\\max_{#@}', keywords: ['max', 'maximum', '最大值', '优化'] },
      { id: 'min', label: '最小值', previewLatex: '\\min', insertSnippet: '\\min_{#}', mathliveSnippet: '\\min_{#@}', keywords: ['min', 'minimum', '最小值', '优化'] },
      { id: 'argmax', label: 'argmax', previewLatex: '\\arg\\max', insertSnippet: '\\arg\\max_{#}', mathliveSnippet: '\\arg\\max_{#@}', keywords: ['argmax', 'arg max', '最大值点', '机器学习'] },
      { id: 'argmin', label: 'argmin', previewLatex: '\\arg\\min', insertSnippet: '\\arg\\min_{#}', mathliveSnippet: '\\arg\\min_{#@}', keywords: ['argmin', 'arg min', '最小值点', '机器学习'] },
      { id: 'real', label: '实数集', previewLatex: '\\mathbb{R}', insertSnippet: '\\mathbb{R}', keywords: ['mathbb', 'R', 'real', '实数集', '黑板粗体'] },
      { id: 'complex', label: '复数集', previewLatex: '\\mathbb{C}', insertSnippet: '\\mathbb{C}', keywords: ['mathbb', 'C', 'complex', '复数集', '黑板粗体'] },
      { id: 'natural', label: '自然数集', previewLatex: '\\mathbb{N}', insertSnippet: '\\mathbb{N}', keywords: ['mathbb', 'N', 'natural', '自然数集', '黑板粗体'] },
      { id: 'integer', label: '整数集', previewLatex: '\\mathbb{Z}', insertSnippet: '\\mathbb{Z}', keywords: ['mathbb', 'Z', 'integer', '整数集', '黑板粗体'] },
      { id: 'rational', label: '有理数集', previewLatex: '\\mathbb{Q}', insertSnippet: '\\mathbb{Q}', keywords: ['mathbb', 'Q', 'rational', '有理数集', '黑板粗体'] },
      { id: 'expect', label: '期望 E', previewLatex: '\\mathbb{E}', insertSnippet: '\\mathbb{E}[#]', mathliveSnippet: '\\mathbb{E}\\left[#@\\right]', keywords: ['mathbb', 'E', 'expectation', '期望', '概率'] },
      { id: 'callig', label: '花体 L', previewLatex: '\\mathcal{L}', insertSnippet: '\\mathcal{L}', keywords: ['mathcal', 'L', 'loss', 'laplace', '花体', '拉普拉斯', '损失函数'] },
      { id: 'callig-f', label: '花体 F', previewLatex: '\\mathcal{F}', insertSnippet: '\\mathcal{F}', keywords: ['mathcal', 'F', 'fourier', '花体', '傅里叶'] },
      { id: 'mathfrak', label: '哥特体', previewLatex: '\\mathfrak{g}', insertSnippet: '\\mathfrak{#}', mathliveSnippet: '\\mathfrak{#@}', keywords: ['mathfrak', 'fraktur', 'lie', '哥特体', '李代数'] },
      { id: 'mathbf', label: '粗体向量', previewLatex: '\\mathbf{x}', insertSnippet: '\\mathbf{#}', mathliveSnippet: '\\mathbf{#@}', keywords: ['mathbf', 'bold', 'vector', '粗体', '向量', '加粗'] },
      { id: 'mathrm-d', label: '微分算子', previewLatex: '\\mathrm{d}', insertSnippet: '\\mathrm{d}', keywords: ['mathrm', 'd', 'differential', '微分算子', '正体'] },
    ],
  },
  {
    id: 'templates',
    label: '模板',
    items: [
      {
        id: 'euler',
        label: '欧拉公式',
        previewLatex: 'e^{i\\pi} + 1 = 0',
        insertSnippet: 'e^{i\\pi} + 1 = 0',
        keywords: ['euler', '欧拉公式', '复数'],
      },
      {
        id: 'quadratic',
        label: '二次求根公式',
        previewLatex: 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}',
        insertSnippet: 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}',
        keywords: ['quadratic', 'formula', '二次', '求根公式', '一元二次'],
      },
      {
        id: 'gaussian',
        label: '高斯积分',
        previewLatex: '\\int_{-\\infty}^{+\\infty} e^{-x^2}\\,dx = \\sqrt{\\pi}',
        insertSnippet: '\\int_{-\\infty}^{+\\infty} e^{-x^2}\\,dx = \\sqrt{\\pi}',
        keywords: ['gaussian', 'integral', 'normal', '高斯积分', '正态'],
      },
      {
        id: 'taylor',
        label: '泰勒展开',
        previewLatex: 'f(x) = \\sum_{n=0}^{\\infty} \\frac{f^{(n)}(a)}{n!}(x-a)^n',
        insertSnippet: 'f(x) = \\sum_{n=0}^{\\infty} \\frac{f^{(n)}(a)}{n!}(x - a)^n',
        keywords: ['taylor', 'series', 'expansion', '泰勒展开', '级数'],
      },
      {
        id: 'bayes',
        label: '贝叶斯定理',
        previewLatex: 'P(A \\mid B) = \\frac{P(B \\mid A)\\,P(A)}{P(B)}',
        insertSnippet: 'P(A \\mid B) = \\frac{P(B \\mid A)\\,P(A)}{P(B)}',
        keywords: ['bayes', 'probability', '贝叶斯', '条件概率'],
      },
      {
        id: 'eigen',
        label: '矩阵特征值方程',
        previewLatex: 'A\\mathbf{v} = \\lambda\\mathbf{v}, \\; \\det(A - \\lambda I) = 0',
        insertSnippet: 'A\\mathbf{v} = \\lambda\\mathbf{v}, \\quad \\det(A - \\lambda I) = 0',
        keywords: ['eigenvalue', 'eigenvector', '特征值', '特征向量', '线代'],
      },
      {
        id: 'cauchy-schwarz',
        label: '柯西-施瓦茨不等式',
        previewLatex:
          '\\left| \\sum_{i=1}^{n} a_i b_i \\right|^2 \\leq \\left( \\sum_{i=1}^{n} a_i^2 \\right)\\left( \\sum_{i=1}^{n} b_i^2 \\right)',
        insertSnippet:
          '\\left| \\sum_{i=1}^{n} a_i b_i \\right|^2 \\leq \\left( \\sum_{i=1}^{n} a_i^2 \\right)\\left( \\sum_{i=1}^{n} b_i^2 \\right)',
        keywords: ['cauchy', 'schwarz', 'inequality', '柯西', '不等式'],
      },
      {
        id: 'softmax',
        label: 'Softmax 函数',
        previewLatex: '\\mathrm{softmax}(z_i) = \\frac{e^{z_i}}{\\sum_{j=1}^{K} e^{z_j}}',
        insertSnippet: '\\mathrm{softmax}(z_i) = \\frac{e^{z_i}}{\\sum_{j=1}^{K} e^{z_j}}',
        keywords: ['softmax', 'attention', 'ml', '深度学习', '概率'],
      },
    ],
  },
];

export const ALL_FORMULA_ITEMS: FormulaItem[] = FORMULA_CATEGORIES.flatMap((c) => c.items);

export const FORMULA_ITEMS_BY_ID: ReadonlyMap<string, FormulaItem> = new Map(
  ALL_FORMULA_ITEMS.map((item) => [item.id, item])
);

/**
 * Instant fuzzy search across Chinese labels, English keywords, and LaTeX commands.
 */
export function searchFormulaItems(rawQuery: string): FormulaItem[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return [];
  const qNoSlash = q.startsWith('\\') ? q.slice(1) : q;

  const exactMatches: FormulaItem[] = [];
  const prefixMatches: FormulaItem[] = [];
  const containsMatches: FormulaItem[] = [];

  for (const item of ALL_FORMULA_ITEMS) {
    const idLower = item.id.toLowerCase();
    const labelLower = item.label.toLowerCase();
    const latexLower = item.previewLatex.toLowerCase();
    const snippetLower = item.insertSnippet.toLowerCase();
    const kwLower = item.keywords.map((k) => k.toLowerCase());

    if (
      idLower === qNoSlash ||
      labelLower === q ||
      latexLower === q ||
      latexLower === `\\${qNoSlash}`
    ) {
      exactMatches.push(item);
      continue;
    }

    if (
      idLower.startsWith(qNoSlash) ||
      labelLower.startsWith(q) ||
      kwLower.some((k) => k.startsWith(q) || k.startsWith(qNoSlash))
    ) {
      prefixMatches.push(item);
      continue;
    }

    if (
      idLower.includes(qNoSlash) ||
      labelLower.includes(q) ||
      latexLower.includes(q) ||
      snippetLower.includes(q) ||
      kwLower.some((k) => k.includes(q) || k.includes(qNoSlash))
    ) {
      containsMatches.push(item);
    }
  }

  return [...exactMatches, ...prefixMatches, ...containsMatches];
}
