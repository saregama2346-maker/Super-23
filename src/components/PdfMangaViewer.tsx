import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  RefreshCw,
} from 'lucide-react';
import { MemoryLoadingScreen } from './MemoryLoadingScreen';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfMangaViewerProps {
  pdfUrl: string;
  title: string;
  zoom: number;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onSwitchToPages?: () => void;
  onOpenCreatorUpload?: () => void;
  isCreator?: boolean;
}

const DOWNLOAD_CHUNK_BYTES = 4 * 1024 * 1024; // 4MB chunks stay well below Cloud Run 32MB limit

function assertNotHtmlResponse(res: Response) {
  const contentType = (res.headers.get('Content-Type') || '').toLowerCase();
  if (contentType.includes('text/html')) {
    throw new Error(
      'This PDF file is missing on the server (404). Please re-upload it from Creator Studio.',
    );
  }
}

async function fetchPdfBytesFull(
  url: string,
  signal: AbortSignal,
  onProgress: (pct: number) => void,
): Promise<Uint8Array> {
  const res = await fetch(url, { signal });
  if (!res.ok) {
    if (res.status === 404) {
      throw new Error(
        'This PDF file could not be found (404). Please re-upload it from Creator Studio.',
      );
    }
    throw new Error(`Failed to load PDF (${res.status}).`);
  }
  assertNotHtmlResponse(res);
  const buf = new Uint8Array(await res.arrayBuffer());
  onProgress(100);
  return buf;
}

async function fetchPdfBytesChunked(
  url: string,
  signal: AbortSignal,
  onProgress: (pct: number) => void,
): Promise<Uint8Array> {
  // Local blob/data URLs should be fetched directly without Range headers
  if (url.startsWith('blob:') || url.startsWith('data:')) {
    return await fetchPdfBytesFull(url, signal, onProgress);
  }

  // Probe total byte length with a 1-byte Range request
  let probeRes: Response;
  try {
    probeRes = await fetch(url, {
      headers: { Range: 'bytes=0-0' },
      signal,
    });
  } catch {
    return await fetchPdfBytesFull(url, signal, onProgress);
  }

  if (probeRes.status === 404) {
    throw new Error(
      'This PDF file could not be found (404). Please re-upload it from Creator Studio.',
    );
  }

  if (probeRes.status === 405 || probeRes.status === 403 || probeRes.status === 416) {
    return await fetchPdfBytesFull(url, signal, onProgress);
  }

  if (!probeRes.ok && probeRes.status !== 206) {
    throw new Error(`Failed to load PDF (${probeRes.status}).`);
  }

  assertNotHtmlResponse(probeRes);

  const contentRange = probeRes.headers.get('Content-Range');
  const match = contentRange?.match(/bytes\s+(\d+)-(\d+)\/(\d+)/i);

  if (probeRes.status === 200 || !match) {
    // Small response or server returned full body directly
    const buf = new Uint8Array(await probeRes.arrayBuffer());
    onProgress(100);
    return buf;
  }

  const probeStart = Number(match[1]);
  const probeEnd = Number(match[2]);
  const totalBytes = Number(match[3]);
  if (!Number.isFinite(totalBytes) || totalBytes <= 0) {
    const buf = new Uint8Array(await probeRes.arrayBuffer());
    onProgress(100);
    return buf;
  }

  // If server returned the full PDF body in the probe response, use it immediately without re-downloading
  if (probeStart === 0 && probeEnd >= totalBytes - 1) {
    const fullBuf = new Uint8Array(await probeRes.arrayBuffer());
    onProgress(100);
    return fullBuf;
  }

  // Drain the 1-byte probe body so socket can be reused cleanly
  await probeRes.arrayBuffer();

  const assembled = new Uint8Array(totalBytes);
  let offset = 0;

  while (offset < totalBytes) {
    if (signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    const end = Math.min(totalBytes - 1, offset + DOWNLOAD_CHUNK_BYTES - 1);
    const chunkRes = await fetch(url, {
      headers: { Range: `bytes=${offset}-${end}` },
      signal,
    });
    if (!chunkRes.ok && chunkRes.status !== 206) {
      throw new Error(`Failed loading PDF segment (${chunkRes.status}).`);
    }
    const chunkBuf = new Uint8Array(await chunkRes.arrayBuffer());
    if (chunkBuf.length === 0) {
      throw new Error('Unexpected empty PDF segment.');
    }
    if (offset === 0 && chunkBuf.length === totalBytes) {
      onProgress(100);
      return chunkBuf;
    }
    const slice =
      chunkBuf.length > totalBytes - offset
        ? chunkBuf.subarray(0, totalBytes - offset)
        : chunkBuf;
    assembled.set(slice, offset);
    offset += slice.length;
    onProgress(Math.min(100, Math.round((offset / totalBytes) * 100)));
  }

  return assembled;
}

interface PdfPageCanvasProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  zoom: number;
  alt: string;
  lazy?: boolean;
}

const MAX_CANVAS_PIXELS = 3_600_000;

const PdfPageCanvas: React.FC<PdfPageCanvasProps> = ({
  pdfDoc,
  pageNumber,
  zoom,
  alt,
  lazy = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [shouldRender, setShouldRender] = useState(!lazy);
  const [aspectRatio, setAspectRatio] = useState<number>(1.414);
  const [rendering, setRendering] = useState(true);
  const [pageError, setPageError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    if (!lazy) {
      setShouldRender(true);
      return;
    }
    const el = containerRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShouldRender(true);
        }
      },
      { rootMargin: '600px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [lazy, pageNumber]);

  useEffect(() => {
    if (!shouldRender) return;
    let cancelled = false;
    let activeRenderTask: pdfjsLib.RenderTask | null = null;
    let loadedPage: pdfjsLib.PDFPageProxy | null = null;

    async function render() {
      setRendering(true);
      setPageError(null);
      try {
        const page = await pdfDoc.getPage(pageNumber);
        loadedPage = page;
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const ratio = baseViewport.height / Math.max(1, baseViewport.width);
        setAspectRatio(ratio);

        const measuredWidth =
          containerRef.current?.clientWidth ||
          Math.max(260, Math.min(880, window.innerWidth - 32));
        const baseCssWidth = Math.max(240, Math.min(880, measuredWidth));
        const cssWidth = baseCssWidth * (zoom / 100);

        let dpr = Math.min(window.devicePixelRatio || 1, 2);
        const estimatedPixels = cssWidth * dpr * (cssWidth * dpr * ratio);
        if (estimatedPixels > MAX_CANVAS_PIXELS) {
          dpr = Math.max(
            0.75,
            Math.sqrt(MAX_CANVAS_PIXELS / Math.max(1, cssWidth * cssWidth * ratio)),
          );
        }

        const scale = (cssWidth * dpr) / Math.max(1, baseViewport.width);
        const viewport = page.getViewport({ scale });

        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));

        activeRenderTask = page.render({
          canvasContext: ctx,
          viewport,
          canvas,
        });
        await activeRenderTask.promise;
      } catch (err) {
        if (
          err &&
          typeof err === 'object' &&
          'name' in err &&
          (err as { name?: string }).name === 'RenderingCancelledException'
        ) {
          return;
        }
        if (!cancelled) {
          setPageError('Could not render this page cleanly.');
        }
      } finally {
        try {
          loadedPage?.cleanup();
        } catch {
          // Ignore cleanup errors
        }
        if (!cancelled) setRendering(false);
      }
    }

    void render();

    return () => {
      cancelled = true;
      if (activeRenderTask) {
        activeRenderTask.cancel();
      }
    };
  }, [pageNumber, pdfDoc, retryCount, shouldRender, zoom]);

  return (
    <div
      ref={containerRef}
      aria-label={alt}
      style={{
        minHeight:
          rendering || pageError ? `${Math.round(320 * aspectRatio)}px` : undefined,
      }}
      className="w-full relative bg-[#161619]"
    >
      <canvas ref={canvasRef} className="w-full h-auto block" />
      {rendering && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#161619]/70 text-xs font-mono text-[#A8A29E]">
          Rendering page {String(pageNumber).padStart(2, '0')}...
        </div>
      )}
      {!rendering && pageError && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#161619]/90 p-4 text-center">
          <p className="text-xs font-mono text-[#A8A29E]">
            Page {String(pageNumber).padStart(2, '0')}: {pageError}
          </p>
          <button
            type="button"
            onClick={() => setRetryCount((c) => c + 1)}
            className="px-3 py-1.5 border border-[#B91C1C] text-xs font-mono text-[#F4F1EA] hover:bg-[#B91C1C] cursor-pointer"
          >
            Retry Page
          </button>
        </div>
      )}
    </div>
  );
};

export const PdfMangaViewer: React.FC<PdfMangaViewerProps> = ({
  pdfUrl,
  title,
  zoom,
  onSwitchToPages,
  onOpenCreatorUpload,
  isCreator = false,
}) => {
  const [loadProgress, setLoadProgress] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [blobUrl, setBlobUrl] = useState<string>('');
  const [pageIndex, setPageIndex] = useState(0);
  const [layoutMode, setLayoutMode] = useState<'rtl-single' | 'vertical'>(
    'rtl-single',
  );
  const [reloadNonce, setReloadNonce] = useState(0);
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let createdBlobUrl = '';
    let activeTask: pdfjsLib.PDFDocumentLoadingTask | null = null;

    async function loadPdf() {
      setLoading(true);
      setLoadError(null);
      setLoadProgress(0);
      setPageIndex(0);

      try {
        const bytes = await fetchPdfBytesChunked(
          pdfUrl,
          controller.signal,
          (pct) => {
            if (!controller.signal.aborted) setLoadProgress(pct);
          },
        );
        if (controller.signal.aborted) return;

        if (!bytes || bytes.length === 0) {
          throw new Error('The PDF file appears empty or incomplete.');
        }

        const blob = new Blob([new Uint8Array(bytes)], {
          type: 'application/pdf',
        });
        createdBlobUrl = URL.createObjectURL(blob);
        setBlobUrl(createdBlobUrl);

        activeTask = pdfjsLib.getDocument({ data: bytes });
        const loadedDoc = await activeTask.promise;
        if (controller.signal.aborted) {
          await activeTask.destroy();
          return;
        }
        setPdfDoc(loadedDoc);
      } catch (err) {
        if (
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === 'AbortError')
        ) {
          return;
        }
        setLoadError(
          err instanceof Error ? err.message : 'Unable to load PDF edition.',
        );
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void loadPdf();

    return () => {
      controller.abort();
      if (createdBlobUrl) {
        URL.revokeObjectURL(createdBlobUrl);
      }
      if (activeTask) {
        void activeTask.destroy();
      }
      setPdfDoc(null);
      setBlobUrl('');
    };
  }, [pdfUrl, reloadNonce]);

  const totalPages = pdfDoc?.numPages || 0;

  const goToNextPage = useCallback(() => {
    setPageIndex((prev) => (prev + 1 < totalPages ? prev + 1 : prev));
  }, [totalPages]);

  const goToPrevPage = useCallback(() => {
    setPageIndex((prev) => (prev - 1 >= 0 ? prev - 1 : prev));
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (layoutMode !== 'rtl-single') return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goToNextPage();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goToPrevPage();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goToNextPage, goToPrevPage, layoutMode]);

  const downloadFileName = `${title.replace(/[^a-zA-Z0-9._-]/g, '_')}.pdf`;

  if (loading) {
    return (
      <MemoryLoadingScreen
        title="NEW MEMORY LOADING"
        subtitle={`Streaming PDF edition — ${title}`}
        progress={loadProgress}
        className="w-full min-h-[380px]"
      />
    );
  }

  if (loadError || !pdfDoc) {
    return (
      <div className="border border-[#B91C1C]/50 bg-[#161619] p-8 text-center space-y-4">
        <p className="font-editorial text-2xl text-[#F4F1EA]">
          Could not render PDF edition
        </p>
        <p className="text-xs text-[#A8A29E] max-w-md mx-auto leading-relaxed">
          {loadError || 'PDF stream was interrupted.'}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="px-5 py-2.5 bg-[#B91C1C] hover:bg-[#991B1B] text-[#F4F1EA] text-xs font-medium uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Retry Loading PDF</span>
          </button>
          {onSwitchToPages && (
            <button
              type="button"
              onClick={onSwitchToPages}
              className="px-5 py-2.5 border border-[#F4F1EA]/25 hover:border-[#F4F1EA]/60 text-[#F4F1EA] text-xs font-medium uppercase tracking-wider cursor-pointer"
            >
              View Preview Page
            </button>
          )}
          {isCreator && onOpenCreatorUpload && (
            <button
              type="button"
              onClick={onOpenCreatorUpload}
              className="px-5 py-2.5 border border-[#B91C1C]/60 hover:bg-[#B91C1C]/20 text-[#F4F1EA] text-xs font-medium uppercase tracking-wider cursor-pointer"
            >
              Upload PDF in Studio
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border border-[#F4F1EA]/12 bg-[#161619] px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-mono text-[#A8A29E] mr-2">
            PDF Edition · {totalPages} Pages
          </span>
          <button
            type="button"
            onClick={() => setLayoutMode('rtl-single')}
            className={`px-3 py-1 text-xs font-medium border cursor-pointer ${
              layoutMode === 'rtl-single'
                ? 'bg-[#B91C1C] border-[#B91C1C] text-[#F4F1EA]'
                : 'border-[#F4F1EA]/15 text-[#A8A29E] hover:text-[#F4F1EA]'
            }`}
          >
            RTL Single Page
          </button>
          <button
            type="button"
            onClick={() => setLayoutMode('vertical')}
            className={`px-3 py-1 text-xs font-medium border cursor-pointer ${
              layoutMode === 'vertical'
                ? 'bg-[#B91C1C] border-[#B91C1C] text-[#F4F1EA]'
                : 'border-[#F4F1EA]/15 text-[#A8A29E] hover:text-[#F4F1EA]'
            }`}
          >
            Vertical Strip
          </button>
        </div>

        {blobUrl && (
          <a
            href={blobUrl}
            download={downloadFileName}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#F4F1EA] hover:text-[#B91C1C]"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Download Full PDF</span>
          </a>
        )}
      </div>

      {layoutMode === 'vertical' ? (
        <div className="w-full overflow-x-auto flex flex-col items-center space-y-6">
          {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => (
            <div
              key={pageNum}
              style={{ width: `${Math.min(100, zoom)}%`, maxWidth: '880px' }}
              className="w-full border border-[#F4F1EA]/10 bg-[#161619]"
            >
              <PdfPageCanvas
                pdfDoc={pdfDoc}
                pageNumber={pageNum}
                zoom={zoom}
                alt={`${title} page ${pageNum}`}
                lazy
              />
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          <div
            onTouchStart={(e) => {
              touchStartX.current = e.touches[0].clientX;
            }}
            onTouchEnd={(e) => {
              if (touchStartX.current === null) return;
              const deltaX = e.changedTouches[0].clientX - touchStartX.current;
              touchStartX.current = null;
              if (deltaX > 45) {
                goToNextPage();
              } else if (deltaX < -45) {
                goToPrevPage();
              }
            }}
            className="relative w-full overflow-x-auto flex justify-center select-none"
          >
            <div
              style={{ width: `${zoom}%`, maxWidth: '880px', minWidth: '280px' }}
              className="relative border border-[#F4F1EA]/15 bg-[#161619]"
            >
              <PdfPageCanvas
                pdfDoc={pdfDoc}
                pageNumber={pageIndex + 1}
                zoom={zoom}
                alt={`${title} page ${pageIndex + 1}`}
              />
              <button
                type="button"
                aria-label="Next page (Right-to-Left)"
                onClick={goToNextPage}
                disabled={pageIndex + 1 >= totalPages}
                className="absolute inset-y-0 left-0 w-1/2 cursor-w-resize disabled:cursor-default focus:outline-none"
              />
              <button
                type="button"
                aria-label="Previous page (Right-to-Left)"
                onClick={goToPrevPage}
                disabled={pageIndex <= 0}
                className="absolute inset-y-0 right-0 w-1/2 cursor-e-resize disabled:cursor-default focus:outline-none"
              />
            </div>
          </div>

          <div className="border border-[#F4F1EA]/12 bg-[#121215] px-4 py-3 flex flex-wrap items-center justify-between gap-4">
            <button
              type="button"
              onClick={goToNextPage}
              disabled={pageIndex + 1 >= totalPages}
              className="inline-flex items-center gap-2 px-4 py-2 border border-[#F4F1EA]/15 text-xs font-medium disabled:opacity-35 hover:border-[#B91C1C] cursor-pointer disabled:cursor-not-allowed"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              <span>Next Page (RTL)</span>
            </button>

            <div className="text-center space-y-0.5">
              <p className="text-xs font-mono tabular-nums text-[#F4F1EA]">
                Page {String(pageIndex + 1).padStart(2, '0')} /{' '}
                {String(totalPages).padStart(2, '0')}
              </p>
              <p className="text-[11px] font-mono text-[#A8A29E]">
                Right-to-Left · Left Arrow = Next · Right Arrow = Previous
              </p>
            </div>

            <button
              type="button"
              onClick={goToPrevPage}
              disabled={pageIndex <= 0}
              className="inline-flex items-center gap-2 px-4 py-2 border border-[#F4F1EA]/15 text-xs font-medium disabled:opacity-35 hover:border-[#B91C1C] cursor-pointer disabled:cursor-not-allowed"
            >
              <span>Previous Page</span>
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center gap-1.5 overflow-x-auto py-2">
              {Array.from({ length: totalPages }, (_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setPageIndex(idx)}
                  className={`px-3 py-1.5 text-xs font-mono tabular-nums border shrink-0 cursor-pointer ${
                    idx === pageIndex
                      ? 'bg-[#B91C1C] border-[#B91C1C] text-[#F4F1EA]'
                      : 'bg-[#161619] border-[#F4F1EA]/12 text-[#A8A29E] hover:text-[#F4F1EA]'
                  }`}
                >
                  {String(idx + 1).padStart(2, '0')}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
