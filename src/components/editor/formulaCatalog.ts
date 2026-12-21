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
  /** `#` marks where selected text (or cursor) is placed after insertion */
  insertSnippet: string;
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
      { id: 'frac', label: '分式', previewLatex: '\\frac{a}{b}', insertSnippet: '\\frac{#}{}' },
      {
        id: 'partial-frac',
        label: '偏导',
        previewLatex: '\\frac{\\partial f}{\\partial x}',
        insertSnippet: '\\frac{\\partial #}{\\partial }',
      },
      { id: 'sqrt', label: '平方根', previewLatex: '\\sqrt{x}', insertSnippet: '\\sqrt{#}' },
      { id: 'nroot', label: 'n次根', previewLatex: '\\sqrt[n]{x}', insertSnippet: '\\sqrt[n]{#}' },
      { id: 'sup', label: '上标', previewLatex: 'x^{n}', insertSnippet: '^{#}' },
      { id: 'sub', label: '下标', previewLatex: 'x_{i}', insertSnippet: '_{#}' },
      { id: 'subsup', label: '上下标', previewLatex: 'x_{i}^{n}', insertSnippet: '_{#}^{}' },
      {
        id: 'sum',
        label: '求和',
        previewLatex: '\\sum_{i=1}^{n}',
        insertSnippet: '\\sum_{i=1}^{n} #',
      },
      {
        id: 'int',
        label: '积分',
        previewLatex: '\\int_{a}^{b}',
        insertSnippet: '\\int_{a}^{b} # \\,dx',
      },
      {
        id: 'iint',
        label: '二重积分',
        previewLatex: '\\iint_{D}',
        insertSnippet: '\\iint_{D} # \\,dA',
      },
      {
        id: 'lim',
        label: '极限',
        previewLatex: '\\lim_{x \\to \\infty}',
        insertSnippet: '\\lim_{x \\to \\infty} #',
      },
      {
        id: 'prod',
        label: '连乘',
        previewLatex: '\\prod_{i=1}^{n}',
        insertSnippet: '\\prod_{i=1}^{n} #',
      },
      {
        id: 'paren',
        label: '自适应括号',
        previewLatex: '\\left( x \\right)',
        insertSnippet: '\\left( # \\right)',
      },
      {
        id: 'bracket',
        label: '方括号',
        previewLatex: '\\left[ x \\right]',
        insertSnippet: '\\left[ # \\right]',
      },
      {
        id: 'norm',
        label: '范数',
        previewLatex: '\\left\\| x \\right\\|',
        insertSnippet: '\\left\\| # \\right\\|',
      },
      { id: 'vec', label: '向量', previewLatex: '\\vec{v}', insertSnippet: '\\vec{#}' },
      { id: 'hat', label: '帽子', previewLatex: '\\hat{x}', insertSnippet: '\\hat{#}' },
      {
        id: 'overline',
        label: '上划线',
        previewLatex: '\\overline{x}',
        insertSnippet: '\\overline{#}',
      },
      {
        id: 'underbrace',
        label: '下花括号',
        previewLatex: '\\underbrace{a+b}_{n}',
        insertSnippet: '\\underbrace{#}_{}',
      },
      { id: 'text', label: '文本', previewLatex: '\\text{Abc}', insertSnippet: '\\text{#}' },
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
      },
      {
        id: 'pmatrix-3x3',
        label: '圆括号矩阵 3×3',
        previewLatex: '\\begin{pmatrix} a & b & c \\\\ d & e & f \\\\ g & h & i \\end{pmatrix}',
        insertSnippet:
          '\\begin{pmatrix}\n  #a_{11} & a_{12} & a_{13} \\\\\n  a_{21} & a_{22} & a_{23} \\\\\n  a_{31} & a_{32} & a_{33}\n\\end{pmatrix}',
      },
      {
        id: 'bmatrix-2x2',
        label: '方括号矩阵 2×2',
        previewLatex: '\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}',
        insertSnippet: '\\begin{bmatrix}\n  #a & b \\\\\n  c & d\n\\end{bmatrix}',
      },
      {
        id: 'vmatrix-det',
        label: '行列式',
        previewLatex: '\\begin{vmatrix} a & b \\\\ c & d \\end{vmatrix}',
        insertSnippet: '\\begin{vmatrix}\n  #a & b \\\\\n  c & d\n\\end{vmatrix}',
      },
      {
        id: 'cases',
        label: '分段函数',
        previewLatex: 'f(x) = \\begin{cases} x, & x \\ge 0 \\\\ -x, & x < 0 \\end{cases}',
        insertSnippet:
          'f(x) = \\begin{cases}\n  #x, & x \\geq 0 \\\\\n  -x, & x < 0\n\\end{cases}',
      },
      {
        id: 'align-steps',
        label: '多行推导',
        previewLatex: '\\begin{aligned} f(x) &= (x+1)^2 \\\\ &= x^2 + 2x + 1 \\end{aligned}',
        insertSnippet:
          '\\begin{aligned}\n  #f(x) &= (x + 1)^2 \\\\\n       &= x^2 + 2x + 1\n\\end{aligned}',
      },
    ],
  },
  {
    id: 'greek',
    label: '希腊字母',
    items: [
      { id: 'alpha', label: 'alpha', previewLatex: '\\alpha', insertSnippet: '\\alpha' },
      { id: 'beta', label: 'beta', previewLatex: '\\beta', insertSnippet: '\\beta' },
      { id: 'gamma', label: 'gamma', previewLatex: '\\gamma', insertSnippet: '\\gamma' },
      { id: 'delta', label: 'delta', previewLatex: '\\delta', insertSnippet: '\\delta' },
      { id: 'epsilon', label: 'epsilon', previewLatex: '\\epsilon', insertSnippet: '\\epsilon' },
      {
        id: 'varepsilon',
        label: 'varepsilon',
        previewLatex: '\\varepsilon',
        insertSnippet: '\\varepsilon',
      },
      { id: 'zeta', label: 'zeta', previewLatex: '\\zeta', insertSnippet: '\\zeta' },
      { id: 'eta', label: 'eta', previewLatex: '\\eta', insertSnippet: '\\eta' },
      { id: 'theta', label: 'theta', previewLatex: '\\theta', insertSnippet: '\\theta' },
      { id: 'vartheta', label: 'vartheta', previewLatex: '\\vartheta', insertSnippet: '\\vartheta' },
      { id: 'iota', label: 'iota', previewLatex: '\\iota', insertSnippet: '\\iota' },
      { id: 'kappa', label: 'kappa', previewLatex: '\\kappa', insertSnippet: '\\kappa' },
      { id: 'lambda', label: 'lambda', previewLatex: '\\lambda', insertSnippet: '\\lambda' },
      { id: 'mu', label: 'mu', previewLatex: '\\mu', insertSnippet: '\\mu' },
      { id: 'nu', label: 'nu', previewLatex: '\\nu', insertSnippet: '\\nu' },
      { id: 'xi', label: 'xi', previewLatex: '\\xi', insertSnippet: '\\xi' },
      { id: 'pi', label: 'pi', previewLatex: '\\pi', insertSnippet: '\\pi' },
      { id: 'rho', label: 'rho', previewLatex: '\\rho', insertSnippet: '\\rho' },
      { id: 'sigma', label: 'sigma', previewLatex: '\\sigma', insertSnippet: '\\sigma' },
      { id: 'tau', label: 'tau', previewLatex: '\\tau', insertSnippet: '\\tau' },
      { id: 'upsilon', label: 'upsilon', previewLatex: '\\upsilon', insertSnippet: '\\upsilon' },
      { id: 'phi', label: 'phi', previewLatex: '\\phi', insertSnippet: '\\phi' },
      { id: 'varphi', label: 'varphi', previewLatex: '\\varphi', insertSnippet: '\\varphi' },
      { id: 'chi', label: 'chi', previewLatex: '\\chi', insertSnippet: '\\chi' },
      { id: 'psi', label: 'psi', previewLatex: '\\psi', insertSnippet: '\\psi' },
      { id: 'omega', label: 'omega', previewLatex: '\\omega', insertSnippet: '\\omega' },
      { id: 'Gamma', label: 'Gamma', previewLatex: '\\Gamma', insertSnippet: '\\Gamma' },
      { id: 'Delta', label: 'Delta', previewLatex: '\\Delta', insertSnippet: '\\Delta' },
      { id: 'Theta', label: 'Theta', previewLatex: '\\Theta', insertSnippet: '\\Theta' },
      { id: 'Lambda', label: 'Lambda', previewLatex: '\\Lambda', insertSnippet: '\\Lambda' },
      { id: 'Xi', label: 'Xi', previewLatex: '\\Xi', insertSnippet: '\\Xi' },
      { id: 'Pi', label: 'Pi', previewLatex: '\\Pi', insertSnippet: '\\Pi' },
      { id: 'Sigma', label: 'Sigma', previewLatex: '\\Sigma', insertSnippet: '\\Sigma' },
      { id: 'Phi', label: 'Phi', previewLatex: '\\Phi', insertSnippet: '\\Phi' },
      { id: 'Psi', label: 'Psi', previewLatex: '\\Psi', insertSnippet: '\\Psi' },
      { id: 'Omega', label: 'Omega', previewLatex: '\\Omega', insertSnippet: '\\Omega' },
    ],
  },
  {
    id: 'operators',
    label: '运算关系',
    items: [
      { id: 'pm', label: '加减', previewLatex: '\\pm', insertSnippet: '\\pm' },
      { id: 'mp', label: '减加', previewLatex: '\\mp', insertSnippet: '\\mp' },
      { id: 'times', label: '乘号', previewLatex: '\\times', insertSnippet: '\\times' },
      { id: 'div', label: '除号', previewLatex: '\\div', insertSnippet: '\\div' },
      { id: 'cdot', label: '点乘', previewLatex: '\\cdot', insertSnippet: '\\cdot' },
      { id: 'otimes', label: '张量积', previewLatex: '\\otimes', insertSnippet: '\\otimes' },
      { id: 'oplus', label: '直和', previewLatex: '\\oplus', insertSnippet: '\\oplus' },
      { id: 'leq', label: '小于等于', previewLatex: '\\leq', insertSnippet: '\\leq' },
      { id: 'geq', label: '大于等于', previewLatex: '\\geq', insertSnippet: '\\geq' },
      { id: 'neq', label: '不等于', previewLatex: '\\neq', insertSnippet: '\\neq' },
      { id: 'approx', label: '约等于', previewLatex: '\\approx', insertSnippet: '\\approx' },
      { id: 'equiv', label: '恒等于', previewLatex: '\\equiv', insertSnippet: '\\equiv' },
      { id: 'sim', label: '相似', previewLatex: '\\sim', insertSnippet: '\\sim' },
      { id: 'propto', label: '正比于', previewLatex: '\\propto', insertSnippet: '\\propto' },
      { id: 'in', label: '属于', previewLatex: '\\in', insertSnippet: '\\in' },
      { id: 'notin', label: '不属于', previewLatex: '\\notin', insertSnippet: '\\notin' },
      { id: 'subset', label: '真子集', previewLatex: '\\subset', insertSnippet: '\\subset' },
      { id: 'subseteq', label: '子集', previewLatex: '\\subseteq', insertSnippet: '\\subseteq' },
      { id: 'cup', label: '并集', previewLatex: '\\cup', insertSnippet: '\\cup' },
      { id: 'cap', label: '交集', previewLatex: '\\cap', insertSnippet: '\\cap' },
      { id: 'emptyset', label: '空集', previewLatex: '\\emptyset', insertSnippet: '\\emptyset' },
      { id: 'forall', label: '任意', previewLatex: '\\forall', insertSnippet: '\\forall' },
      { id: 'exists', label: '存在', previewLatex: '\\exists', insertSnippet: '\\exists' },
      { id: 'infty', label: '无穷', previewLatex: '\\infty', insertSnippet: '\\infty' },
      { id: 'nabla', label: '梯度', previewLatex: '\\nabla', insertSnippet: '\\nabla' },
      { id: 'partial', label: '偏微', previewLatex: '\\partial', insertSnippet: '\\partial' },
      { id: 'to', label: '趋于', previewLatex: '\\to', insertSnippet: '\\to' },
      {
        id: 'Rightarrow',
        label: '推出',
        previewLatex: '\\Rightarrow',
        insertSnippet: '\\Rightarrow',
      },
      {
        id: 'Leftrightarrow',
        label: '等价',
        previewLatex: '\\Leftrightarrow',
        insertSnippet: '\\Leftrightarrow',
      },
      { id: 'mapsto', label: '映射到', previewLatex: '\\mapsto', insertSnippet: '\\mapsto' },
      { id: 'cdots', label: '居中省略', previewLatex: '\\cdots', insertSnippet: '\\cdots' },
      { id: 'ldots', label: '底线省略', previewLatex: '\\ldots', insertSnippet: '\\ldots' },
    ],
  },
  {
    id: 'functions',
    label: '函数字体',
    items: [
      { id: 'sin', label: '正弦', previewLatex: '\\sin', insertSnippet: '\\sin(#)' },
      { id: 'cos', label: '余弦', previewLatex: '\\cos', insertSnippet: '\\cos(#)' },
      { id: 'tan', label: '正切', previewLatex: '\\tan', insertSnippet: '\\tan(#)' },
      { id: 'ln', label: '自然对数', previewLatex: '\\ln', insertSnippet: '\\ln(#)' },
      { id: 'log', label: '对数', previewLatex: '\\log', insertSnippet: '\\log(#)' },
      { id: 'exp', label: '指数', previewLatex: '\\exp', insertSnippet: '\\exp(#)' },
      { id: 'det', label: '行列式', previewLatex: '\\det', insertSnippet: '\\det(#)' },
      { id: 'max', label: '最大值', previewLatex: '\\max', insertSnippet: '\\max_{#}' },
      { id: 'min', label: '最小值', previewLatex: '\\min', insertSnippet: '\\min_{#}' },
      { id: 'real', label: '实数集', previewLatex: '\\mathbb{R}', insertSnippet: '\\mathbb{R}' },
      { id: 'complex', label: '复数集', previewLatex: '\\mathbb{C}', insertSnippet: '\\mathbb{C}' },
      { id: 'natural', label: '自然数集', previewLatex: '\\mathbb{N}', insertSnippet: '\\mathbb{N}' },
      { id: 'integer', label: '整数集', previewLatex: '\\mathbb{Z}', insertSnippet: '\\mathbb{Z}' },
      { id: 'callig', label: '花体 L', previewLatex: '\\mathcal{L}', insertSnippet: '\\mathcal{L}' },
      { id: 'mathbf', label: '粗体向量', previewLatex: '\\mathbf{x}', insertSnippet: '\\mathbf{#}' },
      { id: 'mathrm-d', label: '微分算子', previewLatex: '\\mathrm{d}', insertSnippet: '\\mathrm{d}' },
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
      },
      {
        id: 'quadratic',
        label: '二次求根公式',
        previewLatex: 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}',
        insertSnippet: 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}',
      },
      {
        id: 'gaussian',
        label: '高斯积分',
        previewLatex: '\\int_{-\\infty}^{+\\infty} e^{-x^2}\\,dx = \\sqrt{\\pi}',
        insertSnippet: '\\int_{-\\infty}^{+\\infty} e^{-x^2}\\,dx = \\sqrt{\\pi}',
      },
      {
        id: 'taylor',
        label: '泰勒展开',
        previewLatex: 'f(x) = \\sum_{n=0}^{\\infty} \\frac{f^{(n)}(a)}{n!}(x-a)^n',
        insertSnippet: 'f(x) = \\sum_{n=0}^{\\infty} \\frac{f^{(n)}(a)}{n!}(x - a)^n',
      },
      {
        id: 'bayes',
        label: '贝叶斯定理',
        previewLatex: 'P(A \\mid B) = \\frac{P(B \\mid A)\\,P(A)}{P(B)}',
        insertSnippet: 'P(A \\mid B) = \\frac{P(B \\mid A)\\,P(A)}{P(B)}',
      },
      {
        id: 'eigen',
        label: '矩阵特征值方程',
        previewLatex: 'A\\mathbf{v} = \\lambda\\mathbf{v}, \\; \\det(A - \\lambda I) = 0',
        insertSnippet: 'A\\mathbf{v} = \\lambda\\mathbf{v}, \\quad \\det(A - \\lambda I) = 0',
      },
      {
        id: 'cauchy-schwarz',
        label: '柯西-施瓦茨不等式',
        previewLatex:
          '\\left| \\sum_{i=1}^{n} a_i b_i \\right|^2 \\leq \\left( \\sum_{i=1}^{n} a_i^2 \\right)\\left( \\sum_{i=1}^{n} b_i^2 \\right)',
        insertSnippet:
          '\\left| \\sum_{i=1}^{n} a_i b_i \\right|^2 \\leq \\left( \\sum_{i=1}^{n} a_i^2 \\right)\\left( \\sum_{i=1}^{n} b_i^2 \\right)',
      },
    ],
  },
];
