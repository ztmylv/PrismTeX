import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  Crosshair,
  Download,
  Maximize2,
  Moon,
  Sun,
  ZoomIn,
  ZoomOut,
  FileText,
  Sparkles,
} from 'lucide-react';
import type { SyncTexRect } from '../../../shared/types';
import { BorderBeam } from '../glass/BorderBeam';
import { MagneticButton } from '../glass/MagneticButton';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface PdfPreviewHandle {
  scrollToRects: (rects: SyncTexRect[]) => { x: number; y: number } | null;
}

interface PdfPreviewProps {
  pdfData: Uint8Array | null;
  isCompiling: boolean;
  hasEngine: boolean;
  syncMode: boolean;
  darkInvert: boolean;
  onToggleDarkInvert: () => void;
  onToggleSyncMode: () => void;
  onInverseSync: (page: number, xPt: number, yPt: number, clickCoords: { x: number; y: number }) => void;
  onExportPdf: () => void;
  onInstallEngine: () => void;
}

interface PageMeta {
  pageNumber: number;
  widthPt: number;
  heightPt: number;
}

interface RenderedPageCanvasProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  scale: number;
  widthPt: number;
  heightPt: number;
  syncMode: boolean;
  darkInvert: boolean;
  highlights: SyncTexRect[];
  highlightToken: number;
  onPageClick: (page: number, xPt: number, yPt: number, clientX: number, clientY: number) => void;
}

const RenderedPageCanvas = React.memo(function RenderedPageCanvas({
  pdfDoc,
  pageNumber,
  scale,
  widthPt,
  heightPt,
  syncMode,
  darkInvert,
  highlights,
  highlightToken,
  onPageClick,
}: RenderedPageCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);
  const renderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);

  const cssWidth = Math.round(widthPt * scale);
  const cssHeight = Math.round(heightPt * scale);

  useEffect(() => {
    let cancelled = false;

    const renderPage = async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        if (!canvas) return;

        // Cancel any previous render task on this page
        if (renderTaskRef.current) {
          try {
            renderTaskRef.current.cancel();
          } catch {
            // ignore
          }
          renderTaskRef.current = null;
        }

        // Render into offscreen buffer first for zero-flash updates!
        const off = document.createElement('canvas');
        off.width = Math.max(1, Math.floor(viewport.width * dpr));
        off.height = Math.max(1, Math.floor(viewport.height * dpr));
        const offCtx = off.getContext('2d');
        if (!offCtx) return;
        offCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

        const task = page.render({
          canvasContext: offCtx,
          viewport,
        } as any);
        renderTaskRef.current = task;
        await task.promise;
        if (cancelled) return;

        canvas.width = off.width;
        canvas.height = off.height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(off, 0, 0);
        }

        // Populate lightweight selectable text layer (only when syncMode is off or for Ctrl+Click)
        const tl = textLayerRef.current;
        if (tl) {
          tl.innerHTML = '';
          const textContent = await page.getTextContent();
          if (cancelled) return;
          for (const item of textContent.items as any[]) {
            if (!item?.str) continue;
            const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
            const fontHeight = Math.hypot(tx[2], tx[3]);
            const angle = Math.atan2(tx[1], tx[0]);
            const span = document.createElement('span');
            span.textContent = item.str;
            span.style.left = `${tx[4]}px`;
            span.style.top = `${tx[5] - fontHeight}px`;
            span.style.fontSize = `${fontHeight}px`;
            if (Math.abs(angle) > 0.01) {
              span.style.transform = `rotate(${angle}rad)`;
            }
            tl.appendChild(span);
          }
        }
      } catch (err: any) {
        if (err?.name !== 'RenderingCancelledException') {
          // ignore transient pdfjs cancellations
        }
      }
    };

    renderPage();
    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, [pdfDoc, pageNumber, scale]);

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    // When syncMode is ON, single click always jumps. When OFF, Ctrl+Click jumps.
    if (!syncMode && !(e.ctrlKey || e.metaKey)) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const xPt = (e.clientX - rect.left) / scale;
    const yPt = (e.clientY - rect.top) / scale;
    e.preventDefault();
    onPageClick(pageNumber, xPt, yPt, e.clientX, e.clientY);
  };

  return (
    <div
      data-pdf-page={pageNumber}
      onClick={handleClick}
      className={`relative mx-auto mb-6 shrink-0 overflow-hidden rounded-xl border border-white/15 shadow-[0_22px_60px_rgba(0,0,0,0.42)] transition-shadow ${
        syncMode ? 'cursor-crosshair hover:shadow-[0_24px_64px_rgba(56,189,248,0.22)]' : ''
      }`}
      style={{
        width: cssWidth,
        height: cssHeight,
        backgroundColor: darkInvert ? '#111521' : '#ffffff',
      }}
    >
      <canvas
        ref={canvasRef}
        className={`block h-full w-full ${darkInvert ? 'pdf-canvas-invert' : ''}`}
      />
      <div
        ref={textLayerRef}
        className="pdf-text-layer"
        style={{ pointerEvents: syncMode ? 'none' : 'auto' }}
      />
      {/* SyncTeX highlight pulses */}
      {highlights.length > 0 && (
        <div className="pointer-events-none absolute inset-0 z-10">
          {highlights.map((r, i) => (
            <div
              key={`${highlightToken}-${i}`}
              className="synctex-highlight-rect absolute rounded-md border border-sky-400/90 bg-sky-400/22"
              style={{
                left: Math.max(0, r.x * scale - 4),
                top: Math.max(0, r.y * scale - 3),
                width: Math.max(12, r.width * scale + 8),
                height: Math.max(14, r.height * scale + 6),
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
});

export const PdfPreview = React.forwardRef<PdfPreviewHandle, PdfPreviewProps>(
  (
    {
      pdfData,
      isCompiling,
      hasEngine,
      syncMode,
      darkInvert,
      onToggleDarkInvert,
      onToggleSyncMode,
      onInverseSync,
      onExportPdf,
      onInstallEngine,
    },
    ref
  ) => {
    const scrollRef = useRef<HTMLDivElement | null>(null);
    const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
    const [pages, setPages] = useState<PageMeta[]>([]);
    const [scale, setScale] = useState(1.15);
    const [autoFit, setAutoFit] = useState(true);
    const [currentPage, setCurrentPage] = useState(1);
    const [highlights, setHighlights] = useState<SyncTexRect[]>([]);
    const [highlightToken, setHighlightToken] = useState(0);
    const highlightTimerRef = useRef<number | null>(null);
    const docRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);

    const fitWidth = useCallback(
      (metaList = pages) => {
        const container = scrollRef.current;
        if (!container || metaList.length === 0) return;
        const avail = Math.max(240, container.clientWidth - 48);
        const firstW = metaList[0].widthPt || 595;
        const nextScale = Math.min(Math.max(avail / firstW, 0.5), 2.5);
        setScale(Number(nextScale.toFixed(3)));
      },
      [pages]
    );

    // Load new PDF bytes seamlessly without clearing old doc until ready
    useEffect(() => {
      if (!pdfData || pdfData.length === 0) return;
      let cancelled = false;

      const load = async () => {
        try {
          const copy = pdfData.slice();
          const loadingTask = pdfjsLib.getDocument({ data: copy });
          const nextDoc = await loadingTask.promise;
          if (cancelled) {
            nextDoc.destroy();
            return;
          }
          const meta: PageMeta[] = [];
          for (let i = 1; i <= nextDoc.numPages; i++) {
            const p = await nextDoc.getPage(i);
            const vp = p.getViewport({ scale: 1 });
            meta.push({ pageNumber: i, widthPt: vp.width, heightPt: vp.height });
          }
          if (cancelled) {
            nextDoc.destroy();
            return;
          }

          const old = docRef.current;
          docRef.current = nextDoc;
          setPdfDoc(nextDoc);
          setPages(meta);
          if (autoFit) {
            fitWidth(meta);
          }
          if (old) {
            setTimeout(() => old.destroy(), 350);
          }
        } catch (err) {
          console.error('PDF load error:', err);
        }
      };

      load();
      return () => {
        cancelled = true;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pdfData]);

    // Auto-fit when container resizes
    useEffect(() => {
      if (!autoFit || pages.length === 0 || !scrollRef.current) return;
      const el = scrollRef.current;
      const obs = new ResizeObserver(() => fitWidth());
      obs.observe(el);
      return () => obs.disconnect();
    }, [autoFit, pages, fitWidth]);

    // Track current visible page on scroll
    const handleScroll = useCallback(() => {
      const container = scrollRef.current;
      if (!container) return;
      const cRect = container.getBoundingClientRect();
      const midY = cRect.top + cRect.height * 0.35;
      const pageEls = container.querySelectorAll<HTMLElement>('[data-pdf-page]');
      for (const el of pageEls) {
        const r = el.getBoundingClientRect();
        if (r.top <= midY && r.bottom >= midY) {
          setCurrentPage(Number(el.dataset.pdfPage || 1));
          break;
        }
      }
    }, []);

    useImperativeHandle(ref, () => ({
      scrollToRects(rects: SyncTexRect[]) {
        if (!rects || rects.length === 0 || !scrollRef.current) return null;
        const first = rects[0];
        setHighlights(rects);
        setHighlightToken((t) => t + 1);

        if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
        highlightTimerRef.current = window.setTimeout(() => setHighlights([]), 2400);

        const pageEl = scrollRef.current.querySelector<HTMLElement>(`[data-pdf-page="${first.page}"]`);
        if (!pageEl) return null;

        const targetOffsetTop = pageEl.offsetTop + first.y * scale;
        const targetScroll = Math.max(0, targetOffsetTop - scrollRef.current.clientHeight * 0.35);
        scrollRef.current.scrollTo({ top: targetScroll, behavior: 'smooth' });

        // Predict final viewport coordinates for the SyncTeX light beam
        const cRect = scrollRef.current.getBoundingClientRect();
        const pRect = pageEl.getBoundingClientRect();
        const x = pRect.left + (first.x + first.width * 0.5) * scale;
        const finalYInContainer = Math.min(
          Math.max(targetOffsetTop - targetScroll + first.height * 0.5 * scale, 24),
          scrollRef.current.clientHeight - 24
        );
        return { x, y: cRect.top + finalYInContainer };
      },
    }));

    const handlePageClick = useCallback(
      (page: number, xPt: number, yPt: number, clientX: number, clientY: number) => {
        onInverseSync(page, xPt, yPt, { x: clientX, y: clientY });
      },
      [onInverseSync]
    );

    return (
      <div className="liquid-glass relative flex h-full flex-col overflow-hidden rounded-[20px]">
        <BorderBeam active={isCompiling} borderRadius={20} thickness={2} />

        {/* Subtle Floating PDF Toolbar */}
        <div className="relative z-10 flex h-11 shrink-0 items-center justify-between border-b border-[var(--divider)] px-3">
          <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
            <span className="font-mono-jb rounded-full bg-[var(--glass-bg-pill)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-primary)]">
              {pages.length > 0 ? `${currentPage} / ${pages.length}` : '0 / 0'}
            </span>
            <MagneticButton
              active={syncMode}
              onClick={onToggleSyncMode}
              className="h-7 gap-1.5 px-2.5 text-[11px] font-medium"
              title="开启后单击 PDF 直达代码行；关闭时可框选文字（仍支持 Ctrl+单击跳转）"
            >
              <Crosshair className="h-3.5 w-3.5" />
              <span>{syncMode ? '定位模式开' : '文本选择'}</span>
            </MagneticButton>
          </div>

          <div className="flex items-center gap-1">
            <MagneticButton
              onClick={() => {
                setAutoFit(false);
                setScale((s) => Math.max(0.5, Number((s - 0.12).toFixed(2))));
              }}
              className="h-7 w-7"
              title="缩小"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </MagneticButton>
            <button
              type="button"
              onClick={() => {
                setAutoFit(true);
                fitWidth();
              }}
              className="font-mono-jb h-7 cursor-pointer rounded-full px-2 text-[11px] text-[var(--text-secondary)] transition hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)]"
              title="点击适应宽度"
            >
              {Math.round(scale * 100)}%
            </button>
            <MagneticButton
              onClick={() => {
                setAutoFit(false);
                setScale((s) => Math.min(2.6, Number((s + 0.12).toFixed(2))));
              }}
              className="h-7 w-7"
              title="放大"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </MagneticButton>
            <MagneticButton
              onClick={() => {
                setAutoFit(true);
                fitWidth();
              }}
              className="h-7 w-7"
              title="适应宽度"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </MagneticButton>
            <div className="mx-1 h-4 w-px bg-[var(--divider)]" />
            <MagneticButton
              active={darkInvert}
              onClick={onToggleDarkInvert}
              className="h-7 w-7"
              title={darkInvert ? '关闭 PDF 深色护眼反色' : '开启 PDF 深色护眼反色'}
            >
              {darkInvert ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </MagneticButton>
            <MagneticButton onClick={onExportPdf} className="h-7 w-7" title="导出 PDF">
              <Download className="h-3.5 w-3.5" />
            </MagneticButton>
          </div>
        </div>

        {/* Scrollable Multi-Page PDF Viewport */}
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className="relative z-0 flex-1 overflow-auto px-5 py-6"
          style={{ background: 'var(--glass-bg-preview)' }}
        >
          {pdfDoc && pages.length > 0 ? (
            <div className="flex flex-col items-center">
              {pages.map((meta) => (
                <RenderedPageCanvas
                  key={meta.pageNumber}
                  pdfDoc={pdfDoc}
                  pageNumber={meta.pageNumber}
                  scale={scale}
                  widthPt={meta.widthPt}
                  heightPt={meta.heightPt}
                  syncMode={syncMode}
                  darkInvert={darkInvert}
                  highlights={highlights.filter((r) => r.page === meta.pageNumber)}
                  highlightToken={highlightToken}
                  onPageClick={handlePageClick}
                />
              ))}
            </div>
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
              <div className="liquid-glass-pill flex h-16 w-16 items-center justify-center rounded-2xl text-[var(--accent)]">
                {hasEngine ? <FileText className="h-7 w-7" /> : <Sparkles className="h-7 w-7" />}
              </div>
              <div className="max-w-xs">
                <div className="text-sm font-semibold text-[var(--text-primary)]">
                  {!hasEngine
                    ? '尚未检测到 LaTeX 编译引擎'
                    : isCompiling
                      ? '正在首次渲染 PDF 预览…'
                      : '准备就绪，等待编译'}
                </div>
                <div className="mt-1.5 text-xs leading-relaxed text-[var(--text-muted)]">
                  {!hasEngine
                    ? '一键安装轻量单文件 Tectonic 引擎（自动按需下载宏包，原生支持 SyncTeX 双向定位与中文）。'
                    : '首次编译可能需要下载宏包缓存，之后即可享受毫秒级实时预览。'}
                </div>
              </div>
              {!hasEngine && (
                <button
                  type="button"
                  onClick={onInstallEngine}
                  className="cursor-pointer rounded-full border border-[var(--accent)] bg-[var(--accent-soft)] px-4 py-2 text-xs font-medium text-[var(--accent)] shadow-[0_0_24px_var(--accent-glow)] transition hover:scale-[1.03]"
                >
                  一键安装 Tectonic 引擎
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }
);

PdfPreview.displayName = 'PdfPreview';
