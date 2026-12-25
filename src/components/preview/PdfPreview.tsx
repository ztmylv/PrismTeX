import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import {
  AlertTriangle,
  Download,
  FileText,
  Loader2,
  Moon,
  MoveHorizontal,
  Scan,
  Sun,
  Wrench,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { CompileUiPhase, SyncBlockKind, SyncTexRect } from '../../../shared/types';
import { BorderBeam } from '../glass/BorderBeam';
import { GlassButton } from '../glass/GlassButton';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface PdfPreviewHandle {
  scrollToRects: (rects: SyncTexRect[]) => { x: number; y: number } | null;
  flashRects: (rects: SyncTexRect[]) => void;
  flashRect: (rect: SyncTexRect) => void;
  clearPendingClick: () => void;
}

export interface PdfPreviewProps {
  pdfData: Uint8Array | null;
  compilePhase: CompileUiPhase;
  pdfLoadError: string | null;
  onPdfLoadStateChange: (state: 'idle' | 'loading' | 'loaded' | 'error', errorMsg?: string) => void;
  isCompiling: boolean;
  hasEngine: boolean;
  syncMode: boolean;
  darkInvert: boolean;
  onToggleDarkInvert: () => void;
  onToggleSyncMode?: () => void;
  onInverseSync: (page: number, xPt: number, yPt: number, clickCoords: { x: number; y: number }) => void;
  onExportPdf: () => void;
  onInstallEngine: () => void;
}

interface PageMeta {
  pageNumber: number;
  widthPt: number;
  heightPt: number;
  viewBoxX: number;
  viewBoxY: number;
}

interface ClickRippleState {
  page: number;
  xPt: number;
  yPt: number;
  token: number;
}

function isWholeBlockKind(kind?: SyncBlockKind): kind is Exclude<SyncBlockKind, 'line'> {
  return kind === 'figure' || kind === 'table' || kind === 'equation' || kind === 'block';
}

const BLOCK_KIND_LABELS: Record<Exclude<SyncBlockKind, 'line'>, string> = {
  figure: '图 · Figure',
  table: '表 · Table',
  equation: '公式 · Equation',
  block: '区块 · Block',
};

/**
 * Per-document offscreen canvas cache populated before swapping pdfDoc,
 * enabling instant zero-flash repaint of visible pages on incremental recompiles.
 */
const preRenderedCanvasCache = new WeakMap<pdfjsLib.PDFDocumentProxy, Map<string, HTMLCanvasElement>>();

function getPreRenderKey(pageNumber: number, scale: number): string {
  return `${pageNumber}@${scale.toFixed(3)}`;
}

async function renderPageToOffscreen(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  pageNumber: number,
  scale: number,
  onTaskCreated?: (task: pdfjsLib.RenderTask) => void
): Promise<{ off: HTMLCanvasElement; page: pdfjsLib.PDFPageProxy; viewport: pdfjsLib.PageViewport }> {
  const page = await pdfDoc.getPage(pageNumber);
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const viewport = page.getViewport({ scale });

  const off = document.createElement('canvas');
  off.width = Math.max(1, Math.floor(viewport.width * dpr));
  off.height = Math.max(1, Math.floor(viewport.height * dpr));

  const offCtx = off.getContext('2d');
  if (!offCtx) {
    throw new Error('Unable to acquire 2D canvas context');
  }
  offCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const task = page.render({
    canvasContext: offCtx,
    viewport,
  } as any);
  onTaskCreated?.(task);
  await task.promise;

  return { off, page, viewport };
}

interface RenderedPageCanvasProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  scale: number;
  widthPt: number;
  heightPt: number;
  viewBoxX: number;
  viewBoxY: number;
  syncMode: boolean;
  darkInvert: boolean;
  highlights: SyncTexRect[];
  highlightToken: number;
  clickRipple: ClickRippleState | null;
  onPageClick: (page: number, xPt: number, yPt: number, clientX: number, clientY: number) => void;
}

const RenderedPageCanvas = React.memo(function RenderedPageCanvas({
  pdfDoc,
  pageNumber,
  scale,
  widthPt,
  heightPt,
  viewBoxX,
  viewBoxY,
  syncMode,
  darkInvert,
  highlights,
  highlightToken,
  clickRipple,
  onPageClick,
}: RenderedPageCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);
  const renderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);

  const cssWidth = Math.round(widthPt * scale);
  const cssHeight = Math.round(heightPt * scale);

  useEffect(() => {
    let cancelled = false;

    const populateTextLayer = async (page: pdfjsLib.PDFPageProxy, viewport: pdfjsLib.PageViewport) => {
      const tl = textLayerRef.current;
      if (!tl || cancelled) return;
      const textContent = await page.getTextContent();
      if (cancelled) return;
      tl.innerHTML = '';
      const frag = document.createDocumentFragment();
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
        frag.appendChild(span);
      }
      tl.appendChild(frag);
    };

    const renderPage = async () => {
      try {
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

        // Fast-path: use pre-rendered offscreen canvas if available (0ms zero-flash swap)
        const docCache = preRenderedCanvasCache.get(pdfDoc);
        const cacheKey = getPreRenderKey(pageNumber, scale);
        const preRendered = docCache?.get(cacheKey);
        if (preRendered) {
          docCache?.delete(cacheKey);
          canvas.width = preRendered.width;
          canvas.height = preRendered.height;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(preRendered, 0, 0);
          }
          const page = await pdfDoc.getPage(pageNumber);
          if (cancelled) return;
          const viewport = page.getViewport({ scale });
          await populateTextLayer(page, viewport);
          return;
        }

        // Standard path: render into offscreen buffer first so existing canvas stays visible
        const { off, page, viewport } = await renderPageToOffscreen(pdfDoc, pageNumber, scale, (task) => {
          renderTaskRef.current = task;
        });
        if (cancelled) return;

        canvas.width = off.width;
        canvas.height = off.height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(off, 0, 0);
        }

        await populateTextLayer(page, viewport);
      } catch (err: any) {
        if (err?.name !== 'RenderingCancelledException') {
          console.error(`[PrismTeX] Page ${pageNumber} render error:`, err);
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
        renderTaskRef.current = null;
      }
    };
  }, [pdfDoc, pageNumber, scale]);

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    // When syncMode is ON, single click jumps. When OFF, Ctrl+Click (or Cmd+Click) jumps.
    if (!syncMode && !(e.ctrlKey || e.metaKey)) return;
    const targetEl = canvasRef.current ?? e.currentTarget;
    const canvasRect = targetEl.getBoundingClientRect();
    if (canvasRect.width <= 0 || canvasRect.height <= 0) return;

    const localX = Math.min(Math.max(0, e.clientX - canvasRect.left), canvasRect.width);
    const localY = Math.min(Math.max(0, e.clientY - canvasRect.top), canvasRect.height);
    const xPt = viewBoxX + (localX * widthPt) / canvasRect.width;
    const yPt = viewBoxY + (localY * heightPt) / canvasRect.height;

    e.preventDefault();
    onPageClick(pageNumber, xPt, yPt, e.clientX, e.clientY);
  };

  return (
    <div
      data-pdf-page={pageNumber}
      onClick={handleClick}
      className={`relative mx-auto shrink-0 overflow-hidden rounded-[6px] transition-shadow duration-150 ${
        darkInvert
          ? 'border border-white/[0.10] shadow-[0_12px_36px_rgba(0,0,0,0.46),0_2px_6px_rgba(0,0,0,0.28)]'
          : 'border border-black/[0.08] shadow-[0_10px_30px_rgba(0,0,0,0.24),0_1px_3px_rgba(0,0,0,0.12)]'
      } ${syncMode ? 'cursor-crosshair' : ''}`}
      style={{
        width: cssWidth,
        height: cssHeight,
        backgroundColor: darkInvert ? '#11141c' : '#ffffff',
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
      {/* Immediate subtle click ripple while inverseSync resolves */}
      {clickRipple && (
        <div className="pointer-events-none absolute inset-0 z-10">
          <div
            key={`ripple-ring-${clickRipple.token}`}
            className={`synctex-click-ripple ${darkInvert ? 'synctex-click-ripple-dark' : ''}`}
            style={{
              left: Math.min(Math.max(0, (clickRipple.xPt - viewBoxX) * scale), cssWidth),
              top: Math.min(Math.max(0, (clickRipple.yPt - viewBoxY) * scale), cssHeight),
            }}
          />
          <div
            key={`ripple-dot-${clickRipple.token}`}
            className={`synctex-click-ripple-core ${darkInvert ? 'synctex-click-ripple-core-dark' : ''}`}
            style={{
              left: Math.min(Math.max(0, (clickRipple.xPt - viewBoxX) * scale), cssWidth),
              top: Math.min(Math.max(0, (clickRipple.yPt - viewBoxY) * scale), cssHeight),
            }}
          />
        </div>
      )}
      {/* SyncTeX highlight pulses (line highlights vs whole-object block frames) */}
      {highlights.length > 0 && (
        <div className="pointer-events-none absolute inset-0 z-10">
          {highlights.map((r, i) => {
            const relX = Math.max(0, r.x - viewBoxX);
            const relY = Math.max(0, r.y - viewBoxY);

            if (isWholeBlockKind(r.kind)) {
              const padX = 6;
              const padY = 5;
              const left = Math.max(2, relX * scale - padX);
              const top = Math.max(2, relY * scale - padY);
              const maxW = Math.max(16, cssWidth - left - 2);
              const maxH = Math.max(16, cssHeight - top - 2);
              const width = Math.min(maxW, Math.max(28, r.width * scale + padX * 2));
              const height = Math.min(maxH, Math.max(24, r.height * scale + padY * 2));
              const badgeInside = top < 26;
              const badgeRightAligned = left + 112 > cssWidth;

              return (
                <div
                  key={`${highlightToken}-${i}`}
                  data-sync-kind={r.kind}
                  className={`synctex-highlight-block absolute ${
                    darkInvert ? 'synctex-highlight-block-dark' : ''
                  }`}
                  style={{ left, top, width, height }}
                >
                  <span className="synctex-corner synctex-corner-tl" />
                  <span className="synctex-corner synctex-corner-tr" />
                  <span className="synctex-corner synctex-corner-bl" />
                  <span className="synctex-corner synctex-corner-br" />
                  <span
                    className="synctex-block-badge"
                    style={{
                      top: badgeInside ? 6 : -23,
                      ...(badgeRightAligned
                        ? { right: badgeInside ? 7 : 0 }
                        : { left: badgeInside ? 7 : 0 }),
                    }}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{
                        backgroundColor:
                          r.kind === 'table'
                            ? darkInvert
                              ? '#c7d2fe'
                              : '#a5b4fc'
                            : '#7dd3fc',
                      }}
                    />
                    {BLOCK_KIND_LABELS[r.kind]}
                  </span>
                </div>
              );
            }

            return (
              <div
                key={`${highlightToken}-${i}`}
                className={`synctex-highlight-rect absolute rounded-[5px] ${
                  darkInvert ? 'synctex-highlight-rect-dark' : ''
                }`}
                style={{
                  left: Math.max(0, relX * scale - 4),
                  top: Math.max(0, relY * scale - 3),
                  width: Math.max(12, r.width * scale + 8),
                  height: Math.max(14, r.height * scale + 6),
                }}
              />
            );
          })}
        </div>
      )}
    </div>
  );
});

export const PdfPreview = React.forwardRef<PdfPreviewHandle, PdfPreviewProps>(
  (
    {
      pdfData,
      compilePhase,
      pdfLoadError,
      onPdfLoadStateChange,
      isCompiling,
      hasEngine,
      syncMode,
      darkInvert,
      onToggleDarkInvert,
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
    const [currentPage, setCurrentPage] = useState(1);
    const [highlights, setHighlights] = useState<SyncTexRect[]>([]);
    const [highlightToken, setHighlightToken] = useState(0);
    const [clickRipple, setClickRipple] = useState<ClickRippleState | null>(null);

    const highlightTimerRef = useRef<number | null>(null);
    const clickRippleTimerRef = useRef<number | null>(null);
    const clickRippleTokenRef = useRef(0);
    const pendingScrollRectsRef = useRef<SyncTexRect[] | null>(null);
    const docRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
    const activeLoadingTaskRef = useRef<pdfjsLib.PDFDocumentLoadingTask | null>(null);
    const loadSeqRef = useRef(0);

    const scaleRef = useRef(scale);
    scaleRef.current = scale;
    const pagesRef = useRef(pages);
    pagesRef.current = pages;
    const currentPageRef = useRef(currentPage);
    currentPageRef.current = currentPage;
    const onPdfLoadStateChangeRef = useRef(onPdfLoadStateChange);
    onPdfLoadStateChangeRef.current = onPdfLoadStateChange;

    const computeFitWidthScale = useCallback((metaList: PageMeta[]): number | null => {
      const container = scrollRef.current;
      if (!container || metaList.length === 0) return null;
      const avail = Math.max(240, container.clientWidth - 48);
      const firstW = metaList[0].widthPt || 595;
      const nextScale = Math.min(Math.max(avail / firstW, 0.5), 2.5);
      return Number(nextScale.toFixed(3));
    }, []);

    const computeFitPageScale = useCallback((metaList: PageMeta[]): number | null => {
      const container = scrollRef.current;
      if (!container || metaList.length === 0) return null;
      const targetMeta = metaList[Math.min(Math.max(0, currentPageRef.current - 1), metaList.length - 1)] ?? metaList[0];
      const availW = Math.max(240, container.clientWidth - 48);
      const availH = Math.max(240, container.clientHeight - 48);
      const nextScale = Math.min(
        Math.max(Math.min(availW / (targetMeta.widthPt || 595), availH / (targetMeta.heightPt || 842)), 0.4),
        2.5
      );
      return Number(nextScale.toFixed(3));
    }, []);

    const fitWidth = useCallback(
      (metaList = pagesRef.current) => {
        const nextScale = computeFitWidthScale(metaList);
        if (nextScale !== null) {
          setScale(nextScale);
        }
      },
      [computeFitWidthScale]
    );

    const fitPage = useCallback(
      (metaList = pagesRef.current) => {
        const nextScale = computeFitPageScale(metaList);
        if (nextScale !== null) {
          setScale(nextScale);
        }
      },
      [computeFitPageScale]
    );

    // Load new PDF bytes seamlessly while preserving existing canvases, zoom, and scroll position
    useEffect(() => {
      const mySeq = ++loadSeqRef.current;

      if (activeLoadingTaskRef.current) {
        try {
          activeLoadingTaskRef.current.destroy();
        } catch {
          // ignore
        }
        activeLoadingTaskRef.current = null;
      }

      if (!pdfData || pdfData.length === 0) {
        const oldDoc = docRef.current;
        docRef.current = null;
        if (oldDoc) {
          oldDoc.destroy().catch(() => {});
        }
        setPdfDoc(null);
        setPages([]);
        setCurrentPage(1);
        setHighlights([]);
        onPdfLoadStateChangeRef.current('idle');
        return;
      }

      let cancelled = false;
      const isStale = () => cancelled || loadSeqRef.current !== mySeq;

      const load = async () => {
        onPdfLoadStateChangeRef.current('loading');
        let nextDoc: pdfjsLib.PDFDocumentProxy | null = null;
        try {
          // Copy buffer before PDF.js transfers ownership to its Web Worker
          const copy = pdfData.slice();
          const loadingTask = pdfjsLib.getDocument({ data: copy });
          activeLoadingTaskRef.current = loadingTask;

          nextDoc = await loadingTask.promise;
          if (activeLoadingTaskRef.current === loadingTask) {
            activeLoadingTaskRef.current = null;
          }
          if (isStale()) {
            nextDoc.destroy().catch(() => {});
            return;
          }

          if (nextDoc.numPages < 1) {
            throw new Error('PDF 文档不含任何页面');
          }

          const meta: PageMeta[] = [];
          for (let i = 1; i <= nextDoc.numPages; i++) {
            const p = await nextDoc.getPage(i);
            const vp = p.getViewport({ scale: 1 });
            const vb = Array.isArray(vp.viewBox) && vp.viewBox.length >= 4 ? vp.viewBox : null;
            meta.push({
              pageNumber: i,
              widthPt: vp.width,
              heightPt: vp.height,
              viewBoxX: vb && Number.isFinite(vb[0]) ? vb[0] : 0,
              viewBoxY: vb && Number.isFinite(vb[1]) ? vb[1] : 0,
            });
          }
          if (isStale()) {
            nextDoc.destroy().catch(() => {});
            return;
          }

          // Only auto-fit width on initial document load; preserve user zoom/scroll on incremental recompiles
          const isInitialLoad = pagesRef.current.length === 0;
          const targetScale = isInitialLoad
            ? (computeFitWidthScale(meta) ?? scaleRef.current)
            : scaleRef.current;

          // Pre-render currently visible page(s) into offscreen canvases BEFORE swapping pdfDoc
          const visiblePage = Math.min(Math.max(1, currentPageRef.current), nextDoc.numPages);
          const pagesToPreRender = [visiblePage];
          if (visiblePage + 1 <= nextDoc.numPages) {
            pagesToPreRender.push(visiblePage + 1);
          }

          const docCache = new Map<string, HTMLCanvasElement>();
          for (const pageNum of pagesToPreRender) {
            if (isStale()) {
              nextDoc.destroy().catch(() => {});
              return;
            }
            const { off } = await renderPageToOffscreen(nextDoc, pageNum, targetScale);
            docCache.set(getPreRenderKey(pageNum, targetScale), off);
          }

          if (isStale()) {
            nextDoc.destroy().catch(() => {});
            return;
          }

          preRenderedCanvasCache.set(nextDoc, docCache);

          const oldDoc = docRef.current;
          docRef.current = nextDoc;
          if (isInitialLoad) {
            scaleRef.current = targetScale;
            setScale(targetScale);
          }
          setPdfDoc(nextDoc);
          setPages(meta);
          setCurrentPage((prev) => Math.min(Math.max(1, prev), meta.length));
          onPdfLoadStateChangeRef.current('loaded');

          if (oldDoc) {
            window.setTimeout(() => {
              oldDoc.destroy().catch(() => {});
            }, 500);
          }
        } catch (err: any) {
          if (nextDoc && docRef.current !== nextDoc) {
            nextDoc.destroy().catch(() => {});
          }
          if (isStale()) return;
          const message = err instanceof Error ? err.message : String(err || 'PDF 解析失败');
          console.error('[PrismTeX] PDF load error:', err);
          onPdfLoadStateChangeRef.current('error', message);
        }
      };

      load();

      return () => {
        cancelled = true;
      };
    }, [pdfData, computeFitWidthScale]);

    // Cleanup on unmount
    useEffect(() => {
      return () => {
        if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
        if (clickRippleTimerRef.current) window.clearTimeout(clickRippleTimerRef.current);
        if (activeLoadingTaskRef.current) {
          try {
            activeLoadingTaskRef.current.destroy();
          } catch {
            // ignore
          }
        }
        if (docRef.current) {
          docRef.current.destroy().catch(() => {});
          docRef.current = null;
        }
      };
    }, []);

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

    // Ctrl/Cmd + Wheel zoom inside PDF viewport
    const handleWheel = useCallback((e: React.WheelEvent<HTMLDivElement>) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.1 : -0.1;
      setScale((s) => Math.min(2.6, Math.max(0.4, Number((s + delta).toFixed(2)))));
    }, []);

    const clearClickRipple = useCallback(() => {
      if (clickRippleTimerRef.current) {
        window.clearTimeout(clickRippleTimerRef.current);
        clickRippleTimerRef.current = null;
      }
      setClickRipple(null);
    }, []);

    const triggerHighlights = useCallback(
      (rects: SyncTexRect[]) => {
        clearClickRipple();
        setHighlights(rects);
        setHighlightToken((t) => t + 1);

        const hasBlock = rects.some((r) => isWholeBlockKind(r.kind));
        const durationMs = hasBlock ? 3300 : 2900;
        if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
        highlightTimerRef.current = window.setTimeout(() => setHighlights([]), durationMs);
      },
      [clearClickRipple]
    );

    const scrollToRectsNow = useCallback(
      (rects: SyncTexRect[]): { x: number; y: number } | null => {
        const container = scrollRef.current;
        if (!rects || rects.length === 0 || !container) return null;

        const targetPage = rects[0].page;
        const pageRects = rects.filter((r) => r.page === targetPage);
        const targetRects = pageRects.length > 0 ? pageRects : [rects[0]];

        const pageEl = container.querySelector<HTMLElement>(`[data-pdf-page="${targetPage}"]`);
        if (!pageEl) {
          // PDF may still be mounting/loading (e.g. just switched out of editor-only mode)
          pendingScrollRectsRef.current = rects;
          triggerHighlights(rects);
          return null;
        }

        pendingScrollRectsRef.current = null;
        triggerHighlights(rects);

        const meta = pagesRef.current.find((m) => m.pageNumber === targetPage);
        const viewBoxX = meta?.viewBoxX ?? 0;
        const viewBoxY = meta?.viewBoxY ?? 0;

        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (const r of targetRects) {
          const rx = Math.max(0, r.x - viewBoxX);
          const ry = Math.max(0, r.y - viewBoxY);
          const rw = Math.max(1, r.width);
          const rh = Math.max(1, r.height);
          if (rx < minX) minX = rx;
          if (ry < minY) minY = ry;
          if (rx + rw > maxX) maxX = rx + rw;
          if (ry + rh > maxY) maxY = ry + rh;
        }

        const canvasEl = pageEl.querySelector('canvas') ?? pageEl;
        const cRect = container.getBoundingClientRect();
        const pRect = canvasEl.getBoundingClientRect();
        const pxPerPtX =
          meta && meta.widthPt > 0 && pRect.width > 0 ? pRect.width / meta.widthPt : scaleRef.current;
        const pxPerPtY =
          meta && meta.heightPt > 0 && pRect.height > 0
            ? pRect.height / meta.heightPt
            : scaleRef.current;

        const pageTopInScroll = pRect.top - cRect.top + container.scrollTop;
        const pageLeftInScroll = pRect.left - cRect.left + container.scrollLeft;

        const boxTop = pageTopInScroll + minY * pxPerPtY;
        const boxHeight = Math.max(10, (maxY - minY) * pxPerPtY);
        const boxLeft = pageLeftInScroll + minX * pxPerPtX;
        const boxWidth = Math.max(10, (maxX - minX) * pxPerPtX);

        const viewH = container.clientHeight;
        const viewW = container.clientWidth;
        const maxScrollTop = Math.max(0, container.scrollHeight - viewH);
        const maxScrollLeft = Math.max(0, container.scrollWidth - viewW);
        const hasBlock = targetRects.some((r) => isWholeBlockKind(r.kind));

        // Vertical scroll: tall blocks (>70% viewport) align near top (+32px); others center cleanly
        let targetScrollTop: number;
        if (boxHeight > viewH * 0.7) {
          targetScrollTop = Math.min(maxScrollTop, Math.max(0, boxTop - 32));
        } else {
          const verticalAnchorRatio = hasBlock ? 0.5 : 0.42;
          targetScrollTop = Math.min(
            maxScrollTop,
            Math.max(0, boxTop + boxHeight * 0.5 - viewH * verticalAnchorRatio)
          );
        }

        // Horizontal scroll: only pan if zoomed in and target is outside comfortable visible band
        let targetScrollLeft = container.scrollLeft;
        if (maxScrollLeft > 0) {
          const alreadyVisibleX =
            boxLeft >= container.scrollLeft + 24 &&
            boxLeft + boxWidth <= container.scrollLeft + viewW - 24;
          if (!alreadyVisibleX) {
            if (boxWidth > viewW * 0.85) {
              targetScrollLeft = Math.min(maxScrollLeft, Math.max(0, boxLeft - 24));
            } else {
              targetScrollLeft = Math.min(
                maxScrollLeft,
                Math.max(0, boxLeft + boxWidth * 0.5 - viewW * 0.5)
              );
            }
          }
        }

        container.scrollTo({
          top: targetScrollTop,
          left: targetScrollLeft,
          behavior: 'smooth',
        });

        // Compute accurate SyncBeamOverlay anchor at the visible union center clamped to viewport
        const relTop = boxTop - targetScrollTop;
        const relBottom = boxTop + boxHeight - targetScrollTop;
        const visTop = Math.max(24, relTop);
        const visBottom = Math.min(Math.max(24, viewH - 24), relBottom);
        const finalYInContainer =
          visBottom >= visTop
            ? (visTop + visBottom) * 0.5
            : Math.min(Math.max(relTop + boxHeight * 0.5, 24), Math.max(24, viewH - 24));

        const relLeft = boxLeft - targetScrollLeft;
        const relRight = boxLeft + boxWidth - targetScrollLeft;
        const visLeft = Math.max(24, relLeft);
        const visRight = Math.min(Math.max(24, viewW - 24), relRight);
        const finalXInContainer =
          visRight >= visLeft
            ? (visLeft + visRight) * 0.5
            : Math.min(Math.max(relLeft + boxWidth * 0.5, 24), Math.max(24, viewW - 24));

        return {
          x: cRect.left + finalXInContainer,
          y: cRect.top + finalYInContainer,
        };
      },
      [triggerHighlights]
    );

    // Flush any deferred scrollToRects once pages finish mounting after layout switch
    useEffect(() => {
      if (pages.length === 0 || !pendingScrollRectsRef.current) return;
      const queued = pendingScrollRectsRef.current;
      pendingScrollRectsRef.current = null;
      requestAnimationFrame(() => {
        scrollToRectsNow(queued);
      });
    }, [pages, scrollToRectsNow]);

    useImperativeHandle(
      ref,
      () => ({
        scrollToRects(rects: SyncTexRect[]) {
          return scrollToRectsNow(rects);
        },
        flashRects(rects: SyncTexRect[]) {
          if (!rects || rects.length === 0) return;
          triggerHighlights(rects);
        },
        flashRect(rect: SyncTexRect) {
          if (!rect) return;
          triggerHighlights([rect]);
        },
        clearPendingClick() {
          clearClickRipple();
        },
      }),
      [clearClickRipple, scrollToRectsNow, triggerHighlights]
    );

    const handlePageClick = useCallback(
      (page: number, xPt: number, yPt: number, clientX: number, clientY: number) => {
        // Show subtle click ripple at click point while inverseSync IPC resolves (no fake box!)
        const token = ++clickRippleTokenRef.current;
        setClickRipple({ page, xPt, yPt, token });
        if (clickRippleTimerRef.current) window.clearTimeout(clickRippleTimerRef.current);
        clickRippleTimerRef.current = window.setTimeout(() => {
          setClickRipple((cur) => (cur?.token === token ? null : cur));
          clickRippleTimerRef.current = null;
        }, 850);

        onInverseSync(page, xPt, yPt, { x: clientX, y: clientY });
      },
      [onInverseSync]
    );

    const hasRenderedPdf = Boolean(pdfDoc && pages.length > 0);

    const renderEmptyState = () => {
      if (!hasEngine) {
        return (
          <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] text-[var(--text-secondary)]">
              <Wrench className="h-5 w-5" />
            </div>
            <div className="max-w-xs">
              <div className="text-sm font-medium text-[var(--text-primary)]">未配置编译引擎</div>
              <div className="mt-1.5 text-xs leading-relaxed text-[var(--text-muted)]">
                安装轻量 Tectonic 引擎以启用实时编译、PDF 预览与 SyncTeX 双向定位。
              </div>
            </div>
            <GlassButton
              variant="primary"
              size="md"
              onClick={onInstallEngine}
              className="px-4"
            >
              安装 Tectonic
            </GlassButton>
          </div>
        );
      }

      if (compilePhase === 'compiling') {
        return (
          <div className="flex h-full flex-col items-center justify-center gap-3.5 px-6 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] text-[var(--accent)]">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
            <div className="max-w-xs">
              <div className="text-sm font-medium text-[var(--text-primary)]">正在编译</div>
              <div className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
                正在排版文档并生成 SyncTeX 索引…
              </div>
            </div>
          </div>
        );
      }

      if (compilePhase === 'loading-pdf') {
        return (
          <div className="flex h-full flex-col items-center justify-center gap-3.5 px-6 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] text-[var(--accent)]">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
            <div className="max-w-xs">
              <div className="text-sm font-medium text-[var(--text-primary)]">正在加载 PDF</div>
              <div className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
                正在解析页面布局与字体…
              </div>
            </div>
          </div>
        );
      }

      if (compilePhase === 'compile-error') {
        return (
          <div className="flex h-full flex-col items-center justify-center gap-3.5 px-6 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] text-[var(--danger)]">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="max-w-xs">
              <div className="text-sm font-medium text-[var(--text-primary)]">编译失败</div>
              <div className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
                请查看底部诊断面板定位报错行，修正源码后重新编译。
              </div>
            </div>
          </div>
        );
      }

      if (compilePhase === 'pdf-load-error') {
        return (
          <div className="flex h-full flex-col items-center justify-center gap-3.5 px-6 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] text-[var(--danger)]">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="max-w-sm">
              <div className="text-sm font-medium text-[var(--text-primary)]">PDF 加载失败</div>
              <div className="mt-1.5 break-words rounded-lg border border-[var(--divider)] bg-[var(--glass-bg-pill)] px-3 py-2 font-mono-jb text-[11px] leading-relaxed text-[var(--text-secondary)]">
                {pdfLoadError || '无法解析编译输出的 PDF 文件。'}
              </div>
            </div>
          </div>
        );
      }

      return (
        <div className="flex h-full flex-col items-center justify-center gap-3.5 px-6 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] text-[var(--text-secondary)]">
            <FileText className="h-5 w-5" />
          </div>
          <div className="max-w-xs">
            <div className="text-sm font-medium text-[var(--text-primary)]">尚未编译</div>
            <div className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
              按 Ctrl+S 保存或点击编译按钮生成实时预览。
            </div>
          </div>
        </div>
      );
    };

    return (
      <div className="glass-content-pane relative flex h-full flex-col overflow-hidden rounded-[18px]">
        <BorderBeam active={isCompiling} borderRadius={18} thickness={1.5} />

        {/* Minimalist PDF Toolbar */}
        <div className="relative z-10 flex h-10 shrink-0 items-center justify-between border-b border-[var(--divider)] px-3">
          <div className="flex items-center gap-2.5 text-xs">
            <span className="font-mono-jb rounded-full border border-[var(--divider)] bg-[var(--glass-bg-pill)] px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-[var(--text-primary)]">
              {hasRenderedPdf ? `${currentPage} / ${pages.length}` : '— / —'}
            </span>
            <span className="hidden select-none text-[11px] text-[var(--text-muted)] sm:inline">
              {syncMode ? '单击定位源码' : '框选文本 · Ctrl+单击定位'}
            </span>
          </div>

          <div className="flex items-center gap-0.5">
            <GlassButton
              onClick={() => setScale((s) => Math.max(0.4, Number((s - 0.12).toFixed(2))))}
              className="h-7 w-7"
              title="缩小"
              disabled={!hasRenderedPdf}
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </GlassButton>
            <button
              type="button"
              onClick={() => fitWidth()}
              disabled={!hasRenderedPdf}
              className="font-mono-jb h-7 min-w-[46px] cursor-pointer rounded-full px-2 text-center text-[11px] tabular-nums text-[var(--text-secondary)] transition-colors hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)] disabled:cursor-default disabled:opacity-45"
              title="点击适应宽度"
            >
              {Math.round(scale * 100)}%
            </button>
            <GlassButton
              onClick={() => setScale((s) => Math.min(2.6, Number((s + 0.12).toFixed(2))))}
              className="h-7 w-7"
              title="放大"
              disabled={!hasRenderedPdf}
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </GlassButton>
            <GlassButton
              onClick={() => fitWidth()}
              className="h-7 w-7"
              title="适应宽度"
              disabled={!hasRenderedPdf}
            >
              <MoveHorizontal className="h-3.5 w-3.5" />
            </GlassButton>
            <GlassButton
              onClick={() => fitPage()}
              className="h-7 w-7"
              title="适应页面"
              disabled={!hasRenderedPdf}
            >
              <Scan className="h-3.5 w-3.5" />
            </GlassButton>

            <div className="mx-1.5 h-3.5 w-px bg-[var(--divider)]" />

            <GlassButton
              active={darkInvert}
              onClick={onToggleDarkInvert}
              className="h-7 w-7"
              title={darkInvert ? '关闭深色护眼反色' : '开启深色护眼反色'}
            >
              {darkInvert ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </GlassButton>
            <GlassButton
              onClick={onExportPdf}
              className="h-7 w-7"
              title="导出 PDF"
              disabled={!hasRenderedPdf}
            >
              <Download className="h-3.5 w-3.5" />
            </GlassButton>
          </div>
        </div>

        {/* Non-intrusive inline PDF load error banner when an older PDF remains visible */}
        {hasRenderedPdf && compilePhase === 'pdf-load-error' && pdfLoadError && (
          <div className="relative z-10 flex items-center gap-2 border-b border-[var(--divider)] bg-[var(--glass-bg-pill)] px-3 py-1.5 text-[11px] text-[var(--danger)]">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">PDF 加载失败：{pdfLoadError}</span>
          </div>
        )}

        {/* Scrollable Multi-Page PDF Viewport */}
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          onWheel={handleWheel}
          className="relative z-0 flex-1 overflow-auto px-6 py-6"
          style={{ background: 'var(--glass-bg-preview)' }}
        >
          {hasRenderedPdf && pdfDoc ? (
            <div className="flex flex-col items-center gap-6">
              {pages.map((meta) => (
                <RenderedPageCanvas
                  key={meta.pageNumber}
                  pdfDoc={pdfDoc}
                  pageNumber={meta.pageNumber}
                  scale={scale}
                  widthPt={meta.widthPt}
                  heightPt={meta.heightPt}
                  viewBoxX={meta.viewBoxX}
                  viewBoxY={meta.viewBoxY}
                  syncMode={syncMode}
                  darkInvert={darkInvert}
                  highlights={highlights.filter((r) => r.page === meta.pageNumber)}
                  highlightToken={highlightToken}
                  clickRipple={clickRipple?.page === meta.pageNumber ? clickRipple : null}
                  onPageClick={handlePageClick}
                />
              ))}
            </div>
          ) : (
            renderEmptyState()
          )}
        </div>
      </div>
    );
  }
);

PdfPreview.displayName = 'PdfPreview';
