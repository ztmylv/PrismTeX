import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { AlertTriangle, FileText, Loader2 } from 'lucide-react';
import type { AppTheme, ProjectPreviewData } from '../../../shared/types';
import { renderKatexSafe } from '../editor/formulaCatalog';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface LatexPaperPreviewProps {
  preview: ProjectPreviewData | null;
  loading: boolean;
  viewMode: 'pdf' | 'latex';
  theme: AppTheme;
}

type DocBlock =
  | { kind: 'section'; level: 1 | 2 | 3; text: string }
  | { kind: 'abstract'; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'list'; ordered: boolean; items: string[] }
  | { kind: 'math'; latex: string };

interface ParsedLatexDoc {
  title: string | null;
  author: string | null;
  date: string | null;
  blocks: DocBlock[];
}

function stripLatexComments(src: string): string {
  return src
    .split(/\r?\n/)
    .map((line) => {
      let i = 0;
      while (i < line.length) {
        if (line[i] === '%' && (i === 0 || line[i - 1] !== '\\')) {
          return line.slice(0, i);
        }
        i++;
      }
      return line;
    })
    .join('\n');
}

function extractCommandArg(source: string, cmd: string): string | null {
  const re = new RegExp(`\\\\${cmd}\\*?\\s*(?:\\[[^\\]]*\\])?\\s*\\{`);
  const match = re.exec(source);
  if (!match) return null;
  let depth = 1;
  let i = match.index + match[0].length;
  const start = i;
  while (i < source.length && depth > 0) {
    if (source[i] === '{' && source[i - 1] !== '\\') depth++;
    else if (source[i] === '}' && source[i - 1] !== '\\') depth--;
    i++;
  }
  return depth === 0 ? source.slice(start, i - 1).trim() : null;
}

function cleanTextMacros(raw: string): string {
  return raw
    .replace(/\\label\{[^}]*\}/g, '')
    .replace(/\\cite(?:\[[^\]]*\])?\{([^}]*)\}/g, '[$1]')
    .replace(/\\ref\{([^}]*)\}/g, '§$1')
    .replace(/\\eqref\{([^}]*)\}/g, '($1)')
    .replace(/\\footnote\{([^}]*)\}/g, '')
    .replace(/\\centering\b|\\noindent\b|\\newpage\b|\\clearpage\b|\\maketitle\b|\\tableofcontents\b/g, '')
    .replace(/\\today\b/g, new Date().toISOString().slice(0, 10))
    .replace(/~/g, ' ')
    .replace(/\\%/g, '%')
    .replace(/\\&/g, '&')
    .replace(/\\_/g, '_')
    .replace(/\\\$/g, '$')
    .replace(/\\\\/g, '\n')
    .trim();
}

/**
 * Pure TypeScript offline LaTeX document preview parser.
 * Extracts metadata, headings, abstract, lists, prose, inline/display math cleanly.
 */
export function parseLatexDocumentPreview(rawSource: string): ParsedLatexDoc {
  const cleaned = stripLatexComments(rawSource);

  const title = extractCommandArg(cleaned, 'title');
  const author = extractCommandArg(cleaned, 'author');
  const date = extractCommandArg(cleaned, 'date');

  const docStartMatch = /\\begin\{document\}/.exec(cleaned);
  const docEndMatch = /\\end\{document\}/.exec(cleaned);
  const body = cleaned
    .slice(docStartMatch ? docStartMatch.index + docStartMatch[0].length : 0, docEndMatch ? docEndMatch.index : cleaned.length)
    .trim();

  const blocks: DocBlock[] = [];

  // Tokenize display math & structural environments cleanly in linear pass
  const mathEnvRe =
    /\\begin\{(equation\*?|align\*?|gather\*?|cases|abstract|itemize|enumerate)\}([\s\S]*?)\\end\{\1\}|\\\[([\s\S]*?)\\\]|\$\$([\s\S]*?)\$\$/g;

  let cursor = 0;
  let match: RegExpExecArray | null;

  const pushProseSegment = (segment: string) => {
    const lines = segment.split(/\r?\n/);
    let paraBuf: string[] = [];

    const flushPara = () => {
      const joined = cleanTextMacros(paraBuf.join(' '));
      paraBuf = [];
      if (joined && joined.length > 0) {
        blocks.push({ kind: 'paragraph', text: joined });
      }
    };

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) {
        flushPara();
        continue;
      }

      const secMatch = /^\\(subsubsection|subsection|section)\*?(?:\[[^\]]*\])?\{([\s\S]*?)\}\s*$/.exec(line);
      if (secMatch) {
        flushPara();
        const level: 1 | 2 | 3 =
          secMatch[1] === 'section' ? 1 : secMatch[1] === 'subsection' ? 2 : 3;
        blocks.push({ kind: 'section', level, text: cleanTextMacros(secMatch[2]) });
        continue;
      }

      if (/^\\(maketitle|tableofcontents|newpage|clearpage|vspace|hspace|noindent)\b/.test(line)) {
        flushPara();
        continue;
      }

      paraBuf.push(line);
    }
    flushPara();
  };

  while ((match = mathEnvRe.exec(body)) !== null) {
    if (match.index > cursor) {
      pushProseSegment(body.slice(cursor, match.index));
    }

    const envName = match[1];
    const envContent = match[2] ?? '';
    const bracketMath = match[3];
    const dollarMath = match[4];

    if (bracketMath !== undefined) {
      blocks.push({ kind: 'math', latex: bracketMath.trim() });
    } else if (dollarMath !== undefined) {
      blocks.push({ kind: 'math', latex: dollarMath.trim() });
    } else if (envName === 'abstract') {
      const text = cleanTextMacros(envContent.replace(/\s+/g, ' '));
      if (text) blocks.push({ kind: 'abstract', text });
    } else if (envName === 'itemize' || envName === 'enumerate') {
      const items = envContent
        .split(/\\item(?:\[[^\]]*\])?\s+/)
        .map((s) => cleanTextMacros(s.replace(/\s+/g, ' ')))
        .filter(Boolean);
      if (items.length > 0) {
        blocks.push({ kind: 'list', ordered: envName === 'enumerate', items });
      }
    } else if (envName) {
      const stripped = envContent
        .replace(/\\label\{[^}]*\}/g, '')
        .replace(/\\nonumber\b/g, '')
        .trim();
      const latex =
        envName.startsWith('align')
          ? `\\begin{aligned}${stripped}\\end{aligned}`
          : envName.startsWith('gather')
            ? `\\begin{gathered}${stripped}\\end{gathered}`
            : envName === 'cases'
              ? `\\begin{cases}${stripped}\\end{cases}`
              : stripped;
      blocks.push({ kind: 'math', latex });
    }

    cursor = mathEnvRe.lastIndex;
  }

  if (cursor < body.length) {
    pushProseSegment(body.slice(cursor));
  }

  return {
    title: title ? cleanTextMacros(title) : null,
    author: author ? cleanTextMacros(author) : null,
    date: date ? cleanTextMacros(date) : null,
    blocks,
  };
}

/**
 * Renders inline prose containing `$...$`, `\(...\)`, `\textbf{}`, `\emph{}`, `\textit{}`, `\texttt{}`.
 */
function renderInlineRichText(text: string): React.ReactNode[] {
  const tokenRe =
    /(\$(?:\\\$|[^$])+\$|\\\([\s\S]*?\\\)|\\textbf\{[^}]*\}|\\(?:emph|textit)\{[^}]*\}|\\texttt\{[^}]*\})/g;
  const parts: React.ReactNode[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIdx) {
      parts.push(text.slice(lastIdx, match.index));
    }
    const tok = match[0];
    if (tok.startsWith('$')) {
      const expr = tok.slice(1, -1);
      const rendered = renderKatexSafe(expr, false);
      parts.push(
        <span
          key={key++}
          className="inline-block align-baseline text-[0.96em]"
          dangerouslySetInnerHTML={{ __html: rendered.html || expr }}
        />
      );
    } else if (tok.startsWith('\\(')) {
      const expr = tok.slice(2, -2);
      const rendered = renderKatexSafe(expr, false);
      parts.push(
        <span
          key={key++}
          className="inline-block align-baseline text-[0.96em]"
          dangerouslySetInnerHTML={{ __html: rendered.html || expr }}
        />
      );
    } else if (tok.startsWith('\\textbf{')) {
      parts.push(
        <strong key={key++} className="font-semibold">
          {tok.slice(8, -1)}
        </strong>
      );
    } else if (tok.startsWith('\\emph{') || tok.startsWith('\\textit{')) {
      const start = tok.indexOf('{') + 1;
      parts.push(
        <em key={key++} className="italic">
          {tok.slice(start, -1)}
        </em>
      );
    } else if (tok.startsWith('\\texttt{')) {
      parts.push(
        <code key={key++} className="rounded bg-black/6 px-1 py-0.5 font-mono text-[0.88em]">
          {tok.slice(8, -1)}
        </code>
      );
    }
    lastIdx = tokenRe.lastIndex;
  }

  if (lastIdx < text.length) {
    parts.push(text.slice(lastIdx));
  }
  return parts;
}

export function LatexPaperPreview({ preview, loading, viewMode }: LatexPaperPreviewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [pdfRendering, setPdfRendering] = useState(false);

  const parsed = useMemo(() => {
    if (!preview?.texSource) return null;
    return parseLatexDocumentPreview(preview.texSource);
  }, [preview?.texSource]);

  const showPdf = viewMode === 'pdf' && Boolean(preview?.pdfData) && !pdfError;

  // Reset pdfError whenever preview changes
  useEffect(() => {
    setPdfError(null);
  }, [preview?.projectId, preview?.filePath, preview?.pdfData]);

  // Render PDF Page 1 via legacy pdfjs-dist when PDF mode active
  useEffect(() => {
    if (viewMode !== 'pdf' || !preview?.pdfData) return;
    let cancelled = false;
    let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
    let pdfDoc: pdfjsLib.PDFDocumentProxy | null = null;
    let renderTask: pdfjsLib.RenderTask | null = null;

    const renderPage1 = async () => {
      setPdfRendering(true);
      setPdfError(null);
      try {
        const bytesCopy = new Uint8Array(preview.pdfData!);
        loadingTask = pdfjsLib.getDocument({ data: bytesCopy });
        pdfDoc = await loadingTask.promise;
        if (cancelled) return;
        const page = await pdfDoc.getPage(1);
        if (cancelled) return;

        const canvas = canvasRef.current;
        const container = containerRef.current;
        if (!canvas || !container) return;

        const availW = Math.max(220, container.clientWidth - 28);
        const baseViewport = page.getViewport({ scale: 1 });
        const cssScale = availW / baseViewport.width;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const renderViewport = page.getViewport({ scale: cssScale * dpr });

        canvas.width = Math.floor(renderViewport.width);
        canvas.height = Math.floor(renderViewport.height);
        canvas.style.width = `${Math.floor(baseViewport.width * cssScale)}px`;
        canvas.style.height = `${Math.floor(baseViewport.height * cssScale)}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        renderTask = page.render({ canvasContext: ctx, viewport: renderViewport, canvas });
        await renderTask.promise;
      } catch (err) {
        if (!cancelled) {
          setPdfError(err instanceof Error ? err.message : 'PDF 预览渲染失败');
        }
      } finally {
        if (!cancelled) setPdfRendering(false);
      }
    };

    void renderPage1();

    return () => {
      cancelled = true;
      try {
        renderTask?.cancel();
      } catch {}
      try {
        void loadingTask?.destroy();
      } catch {}
      try {
        void pdfDoc?.destroy();
      } catch {}
    };
  }, [viewMode, preview?.pdfData]);

  if (loading) {
    return (
      <div className="ga-folio-paper flex h-full w-full flex-col items-center justify-center gap-2 rounded-r-[18px] p-6 text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
        <span className="text-[11.5px]">正在读取文档预览…</span>
      </div>
    );
  }

  if (!preview || !preview.exists) {
    return (
      <div className="ga-folio-paper flex h-full w-full flex-col items-center justify-center gap-2 rounded-r-[18px] p-6 text-center text-slate-500">
        <AlertTriangle className="h-5 w-5 text-amber-500" />
        <div className="text-[12.5px] font-medium text-slate-700">无法读取本地目录</div>
        <div className="text-[11px] opacity-80">请在下方档案袋中重新定位项目文件夹</div>
      </div>
    );
  }

  if (showPdf) {
    return (
      <div
        ref={containerRef}
        onWheel={(e) => e.stopPropagation()}
        className="ga-folio-paper ga-scroll relative flex h-full w-full flex-col items-center overflow-y-auto rounded-r-[18px] p-3"
      >
        {pdfRendering && (
          <div className="absolute right-3 top-3 z-10 inline-flex items-center gap-1 rounded-full bg-slate-900/75 px-2 py-0.5 text-[10px] text-white">
            <Loader2 className="h-2.5 w-2.5 animate-spin" />
            渲染中
          </div>
        )}
        <canvas
          ref={canvasRef}
          className="block rounded-[4px] bg-white shadow-[0_6px_22px_-8px_rgba(15,23,42,0.28)]"
        />
        <div className="mt-2 text-[9.5px] text-slate-400">
          {preview.pdfSource === 'build-cache' ? '来自编译缓存 · 第 1 页' : '来自项目 PDF · 第 1 页'}
        </div>
      </div>
    );
  }

  const hasContent =
    parsed && (parsed.title || parsed.author || parsed.blocks.length > 0);

  if (!hasContent) {
    return (
      <div className="ga-folio-paper flex h-full w-full flex-col items-center justify-center gap-2 rounded-r-[18px] p-6 text-center text-slate-500">
        <FileText className="h-5 w-5 opacity-60" />
        <div className="text-[12px] font-medium text-slate-700">{preview.fileName}</div>
        <div className="text-[10.5px] opacity-75">当前 .tex 文件暂无可解析正文</div>
      </div>
    );
  }

  let sectionNum = 0;

  return (
    <div
      onWheel={(e) => e.stopPropagation()}
      className="ga-folio-paper ga-scroll h-full w-full overflow-y-auto rounded-r-[18px] px-6 py-5 text-slate-900"
    >
      {/* Academic paper sheet typography */}
      <article className="mx-auto max-w-[460px] space-y-2.5 text-[11px] leading-[1.68]">
        {parsed.title && (
          <header className="border-b border-slate-200/80 pb-2.5 text-center">
            <h1 className="text-[14.5px] font-semibold leading-snug tracking-tight text-slate-900">
              {renderInlineRichText(parsed.title)}
            </h1>
            {(parsed.author || parsed.date) && (
              <div className="mt-1 flex flex-wrap items-center justify-center gap-x-2.5 text-[10px] text-slate-500">
                {parsed.author && <span>{renderInlineRichText(parsed.author)}</span>}
                {parsed.date && <span>{parsed.date}</span>}
              </div>
            )}
          </header>
        )}

        {parsed.blocks.map((block, idx) => {
          if (block.kind === 'abstract') {
            return (
              <div
                key={idx}
                className="rounded-[8px] border border-slate-200/80 bg-slate-50/90 px-3 py-2 text-[10.2px] leading-relaxed text-slate-700"
              >
                <span className="mr-1.5 font-semibold text-slate-900">摘要</span>
                {renderInlineRichText(block.text)}
              </div>
            );
          }

          if (block.kind === 'section') {
            if (block.level === 1) sectionNum++;
            return (
              <h2
                key={idx}
                className={
                  block.level === 1
                    ? 'pt-2 text-[12px] font-semibold tracking-tight text-slate-900'
                    : block.level === 2
                      ? 'pt-1 text-[11.2px] font-semibold text-slate-800'
                      : 'pt-0.5 text-[10.8px] font-medium text-slate-700'
                }
              >
                {block.level === 1 && (
                  <span className="mr-1.5 font-mono text-[10px] text-emerald-700">
                    {sectionNum}.
                  </span>
                )}
                {renderInlineRichText(block.text)}
              </h2>
            );
          }

          if (block.kind === 'list') {
            const ListTag = block.ordered ? 'ol' : 'ul';
            return (
              <ListTag
                key={idx}
                className={`space-y-1 pl-4 text-[10.6px] text-slate-700 ${
                  block.ordered ? 'list-decimal' : 'list-disc'
                }`}
              >
                {block.items.map((item, ii) => (
                  <li key={ii}>{renderInlineRichText(item)}</li>
                ))}
              </ListTag>
            );
          }

          if (block.kind === 'math') {
            const rendered = renderKatexSafe(block.latex, true);
            return (
              <div
                key={idx}
                className="my-1.5 overflow-x-auto rounded-[6px] bg-slate-50/80 px-2 py-1 text-center text-[10.5px]"
                dangerouslySetInnerHTML={{ __html: rendered.html || block.latex }}
              />
            );
          }

          return (
            <p key={idx} className="text-[10.6px] text-slate-700">
              {renderInlineRichText(block.text)}
            </p>
          );
        })}
      </article>
    </div>
  );
}
