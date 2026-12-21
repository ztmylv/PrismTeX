import type { TemplateId } from '../shared/types';

export const TEMPLATES: Record<TemplateId, { name: string; description: string; mainFile: string; content: string }> = {
  academic: {
    name: '学术论文模板',
    description: '含摘要、公式推导、定理环境、表格与双栏兼容排版',
    mainFile: 'main.tex',
    content: String.raw`\documentclass[11pt,a4paper]{article}
\usepackage[margin=2.4cm]{geometry}
\usepackage{amsmath,amssymb,amsthm}
\usepackage{booktabs}
\usepackage{microtype}
\usepackage{hyperref}

\hypersetup{
  colorlinks=true,
  linkcolor=blue,
  citecolor=blue,
  urlcolor=blue
}

\newtheorem{theorem}{Theorem}
\newtheorem{lemma}[theorem]{Lemma}

\title{\textbf{Optical Refraction and Variational Fluids:\\A Brief Monograph on Liquid Glass Interfaces}}
\author{PrismTeX Research Studio}
\date{\today}

\begin{document}
\maketitle

\begin{abstract}
We present a concise mathematical overview of optical refraction through smooth convex dielectrics, illustrating real-time \LaTeX{} typesetting and bidirectional Sync\TeX{} navigation inside \textbf{PrismTeX}. Click any equation, paragraph, or heading on the PDF while \emph{Sync Mode} is active to jump directly to its source line.
\end{abstract}

\section{Introduction}
Liquid glass interfaces combine physically inspired refraction with calm typographic clarity. Given an incident ray entering a medium with refractive index $n_2$ from a medium $n_1$, Snell's law relates the angles of incidence $\theta_1$ and refraction $\theta_2$:
\begin{equation}
  n_1 \sin\theta_1 = n_2 \sin\theta_2.
  \label{eq:snell}
\end{equation}

For a smooth bevel profile $h(x, y)$ over a rounded rectangle domain $\Omega \subset \mathbb{R}^2$, the local surface normal $\mathbf{N}$ is approximated directly from the height gradient:
\begin{equation}
  \mathbf{N}(x, y) = \frac{\left(-\partial_x h,\; -\partial_y h,\; 1\right)}{\sqrt{1 + \|\nabla h(x, y)\|^2}}.
  \label{eq:normal}
\end{equation}

\section{Dispersion and Chromatic Separation}
Because real glass exhibits wavelength-dependent refraction, the effective index follows the Cauchy approximation:
\begin{equation}
  n(\lambda) = A + \frac{B}{\lambda^2} + \frac{C}{\lambda^4}.
\end{equation}
Evaluating \eqref{eq:normal} separately for the red, green, and blue channels yields the subtle chromatic rim highlights observed along high-curvature edges.

\begin{theorem}[Stationary Optical Path]
Among all piecewise smooth paths $\gamma: [0,1] \to \mathbb{R}^3$ connecting two fixed points $p$ and $q$, the physical light ray minimizes the optical path length functional
\begin{equation}
  \mathcal{L}[\gamma] = \int_0^1 n(\gamma(t))\,\|\gamma'(t)\|\,dt.
\end{equation}
\end{theorem}

\begin{proof}
Applying the first variation $\delta \mathcal{L} = 0$ and integrating by parts yields the Euler--Lagrange equation $\frac{d}{ds}(n\,\dot{\gamma}) = \nabla n$, which recovers Snell's law across any smooth index discontinuity.
\end{proof}

\section{Optical Material Presets}
Table~\ref{tab:presets} compares the refraction and dispersion parameters used across our workspace surface presets.

\begin{table}[h]
  \centering
  \caption{Refraction parameters for Liquid Glass surface presets.}
  \label{tab:presets}
  \begin{tabular}{@{}lccc@{}}
    \toprule
    \textbf{Preset} & \textbf{Blur (px)} & \textbf{Scale} & \textbf{Dispersion} \\
    \midrule
    Floating Pill     & 18 & 22 & 1.2 \\
    Tool Panel        & 24 & 16 & 0.8 \\
    Dynamic Island    & 22 & 24 & 1.4 \\
    Quiet Subtle      & 14 &  0 & 0.0 \\
    \bottomrule
  \end{tabular}
\end{table}

\section{Interactive Tips}
\begin{itemize}
  \item \textbf{PDF $\to$ Code}: Toggle \emph{Sync Mode} in the titlebar and single-click any sentence or equation. Even when off, \texttt{Ctrl+Click} jumps instantly.
  \item \textbf{Code $\to$ PDF}: Press \texttt{Ctrl+Shift+J} or \texttt{Alt+Click} any source line to project a Sync\TeX{} light beam onto the preview.
  \item \textbf{Focus \& Zen Modes}: Open \emph{Display Settings} to switch themes, toggle JetBrains Mono ligatures, adjust column width, or enable KaTeX inline math preview.
\end{itemize}

\section{Conclusion}
When optical craftsmanship meets low-latency typesetting, mathematical writing feels immediate and luminous. Edit this line to watch the preview update smoothly without losing your scroll position.

\end{document}
`,
  },
  'math-notes': {
    name: '数学与物理笔记',
    description: '高密度公式排版、证明结构与矩阵推导示例',
    mainFile: 'notes.tex',
    content: String.raw`\documentclass[11pt,a4paper]{article}
\usepackage[margin=2.2cm]{geometry}
\usepackage{amsmath,amssymb,amsthm}
\usepackage{mathtools}

\newtheorem{definition}{Definition}
\newtheorem{proposition}{Proposition}

\title{\textbf{Linear Operators \& Spectral Theory Notes}}
\author{Study Notebook}
\date{\today}

\begin{document}
\maketitle

\section{Inner Product Spaces}
Let $\mathcal{H}$ be a complex Hilbert space equipped with inner product $\langle \cdot, \cdot \rangle$ and induced norm $\|x\| = \sqrt{\langle x, x \rangle}$.

\begin{definition}[Self-Adjoint Operator]
A bounded linear operator $T : \mathcal{H} \to \mathcal{H}$ is called \emph{self-adjoint} if $\langle Tx, y \rangle = \langle x, Ty \rangle$ for all $x, y \in \mathcal{H}$.
\end{definition}

\section{Gaussian Integral \& Fourier Transform}
One of the most elegant identities in analysis is the normalized Gaussian integral:
\begin{equation}
  \int_{-\infty}^{\infty} e^{-a x^2}\,dx = \sqrt{\frac{\pi}{a}}, \qquad \operatorname{Re}(a) > 0.
\end{equation}
Its Fourier transform preserves the Gaussian shape:
\begin{align}
  \widehat{f}(\xi) &= \int_{-\infty}^{\infty} e^{-a x^2} e^{-2\pi i x \xi}\,dx \\
                   &= \sqrt{\frac{\pi}{a}} \exp\!\left(-\frac{\pi^2 \xi^2}{a}\right).
\end{align}

\section{Matrix Exponential}
For a skew-symmetric rotation generator $A = \begin{pmatrix} 0 & -\theta \\ \theta & 0 \end{pmatrix}$, the matrix exponential evaluates to:
\begin{equation}
  e^{A} = \sum_{k=0}^{\infty} \frac{A^k}{k!} =
  \begin{pmatrix}
    \cos\theta & -\sin\theta \\
    \sin\theta &  \cos\theta
  \end{pmatrix}.
\end{equation}

\begin{proposition}[Orthogonality]
Since $A^\top = -A$, we have $(e^A)^\top e^A = e^{-A} e^{A} = I$, hence $e^A \in SO(2)$.
\end{proposition}

\end{document}
`,
  },
  'chinese-xelatex': {
    name: '中文排版模板 (XeLaTeX/Tectonic)',
    description: '支持中文阅读与数学混排的轻量文档模板',
    mainFile: 'chinese.tex',
    content: String.raw`\documentclass[11pt,a4paper]{article}
\usepackage[margin=2.4cm]{geometry}
\usepackage{amsmath,amssymb}
\usepackage{xeCJK}
\setCJKmainfont{Microsoft YaHei}

\title{\textbf{PrismTeX 中文数学文档示例}}
\author{写作空间}
\date{\today}

\begin{document}
\maketitle

\section{简介}
这是一份开箱即用的中文 \LaTeX{} 模板，适用于 Tectonic 或 XeLaTeX 编译引擎。在左侧使用 JetBrains Mono 字体编写代码，右侧即可实时预览排版效果。

\section{核心公式示例}
欧拉公式将数学中最重要的五个常数优雅地联系在一起：
\begin{equation}
  e^{i\pi} + 1 = 0.
\end{equation}

对于任意连续可微函数 $f: [a,b] \to \mathbb{R}$，微积分基本定理给出：
\begin{equation}
  \int_{a}^{b} f'(x)\,dx = f(b) - f(a).
\end{equation}

\section{双向定位说明}
开启顶部导航栏的\textbf{双向定位模式}后，直接点击 PDF 中的任意段落或公式，即可发射光束并精准跳转到左侧对应的源码行；按 \texttt{Ctrl+Shift+J} 则可从源码反向定位到 PDF。

\end{document}
`,
  },
};
