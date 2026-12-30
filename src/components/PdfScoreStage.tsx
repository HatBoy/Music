import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import legacyPdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import {
  BookOpen,
  Camera,
  CameraOff,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Eraser,
  Highlighter,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  MousePointer2,
  PenTool,
  Play,
  RotateCcw,
  ScrollText,
  Trash2,
  Type,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  AnnotationStroke,
  AnnotationTool,
  NormalizedPoint,
  ScoreLayoutMode,
} from '../types/studio';
import type { DeviceLayoutMode } from '../hooks/useDeviceLayout';
import { uid } from '../utils/format';
import { isIOSDevice } from '../utils/mobilePlatform';

// Set legacy workerSrc fallback; never assign a shared GlobalWorkerOptions.workerPort singleton
// because PDFDocumentLoadingTask.destroy() tears down the port asynchronously and crashes the next load.
pdfjsLib.GlobalWorkerOptions.workerSrc = legacyPdfWorkerUrl;

// Serialized teardown queue ensures every previous PDFDocumentLoadingTask & PDFWorker finishes
// destroying completely before a new document spins up.
let pdfDestroyChain: Promise<void> = Promise.resolve();

function createDedicatedPdfWorker():
  | { worker: pdfjsLib.PDFWorker; port: Worker }
  | undefined {
  try {
    if (typeof Worker !== 'undefined') {
      const port = new Worker(new URL('../workers/pdfWorker.ts', import.meta.url), {
        type: 'module',
      });
      const worker = pdfjsLib.PDFWorker.create({ port });
      return { worker, port };
    }
  } catch {
    // Fall back gracefully to legacyPdfWorkerUrl in GlobalWorkerOptions.workerSrc
  }
  return undefined;
}

export interface PdfScoreStageHandle {
  getPosition: () => { pdfPage: number; scrollRatio: number };
  restorePosition: (pdfPage: number, scrollRatio: number) => void;
}

interface PdfScoreStageProps {
  deviceLayout: DeviceLayoutMode;
  focusMode?: boolean;
  onToggleFocusMode?: () => void;
  cameraActive?: boolean;
  isRecordingLocked?: boolean;
  onToggleCamera?: () => void;
  dimScoreInDark?: boolean;
  pdfData: ArrayBuffer | null;
  pieceTitle: string;
  annotationsByPage: Record<number, AnnotationStroke[]>;
  autoScrollSpeed: number;
  isPlaying: boolean;
  isRecording: boolean;
  onChangeAutoScrollSpeed: (speed: number) => void;
  onUpdateAnnotations: (pageNum: number, strokes: AnnotationStroke[]) => void;
  onPageCountLoaded?: (count: number) => void;
  onOpenImport: () => void;
}

interface PdfPageCanvasProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  scale: number;
  dimScoreInDark: boolean;
  tool: AnnotationTool;
  penColor: string;
  strokes: AnnotationStroke[];
  onAddStroke: (pageNumber: number, stroke: AnnotationStroke) => void;
  onUpdateStroke: (pageNumber: number, strokeId: string, patch: Partial<AnnotationStroke>) => void;
  onDeleteStroke: (pageNumber: number, strokeId: string) => void;
}

interface PendingTextDraft {
  point: NormalizedPoint;
  strokeId?: string;
  color: string;
  value: string;
}

function PdfPageCanvas({
  pdfDoc,
  pageNumber,
  scale,
  dimScoreInDark,
  tool,
  penColor,
  strokes,
  onAddStroke,
  onUpdateStroke,
  onDeleteStroke,
}: PdfPageCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const textInputRef = useRef<HTMLInputElement | null>(null);
  const [pageSize, setPageSize] = useState<{ width: number; height: number }>({
    width: 620,
    height: 876,
  });
  const [draftStroke, setDraftStroke] = useState<AnnotationStroke | null>(null);
  const [pendingTextDraft, setPendingTextDraft] = useState<PendingTextDraft | null>(null);
  const drawingRef = useRef(false);

  // Close active text draft when switching away from the text tool
  useEffect(() => {
    if (tool !== 'text') {
      setPendingTextDraft(null);
    }
  }, [tool]);

  // Focus text input whenever a text draft popover opens
  useEffect(() => {
    if (pendingTextDraft) {
      const id = window.requestAnimationFrame(() => {
        textInputRef.current?.focus();
      });
      return () => window.cancelAnimationFrame(id);
    }
  }, [pendingTextDraft?.point.x, pendingTextDraft?.point.y, pendingTextDraft?.strokeId]);

  useEffect(() => {
    let cancelled = false;
    let renderTask: pdfjsLib.RenderTask | null = null;

    const renderPage = async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;

        const viewport = page.getViewport({ scale });
        const rawDpr = Math.min(window.devicePixelRatio || 1, 2);
        const isMobileCanvas = isIOSDevice() || window.innerWidth < 1024;
        const maxCanvasPixels = isMobileCanvas ? 4_194_304 : 16_777_216;
        const basePixels = Math.max(1, viewport.width * viewport.height);
        const effectiveDpr = Math.max(
          1,
          Math.min(rawDpr, Math.sqrt(maxCanvasPixels / basePixels))
        );

        const canvas = canvasRef.current;
        if (!canvas) return;

        setPageSize({ width: viewport.width, height: viewport.height });
        canvas.width = Math.floor(viewport.width * effectiveDpr);
        canvas.height = Math.floor(viewport.height * effectiveDpr);
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(effectiveDpr, 0, 0, effectiveDpr, 0, 0);

        renderTask = page.render({ canvasContext: ctx, viewport, canvas });
        await renderTask.promise;
      } catch (err) {
        if (err && typeof err === 'object' && 'name' in err && err.name === 'RenderingCancelledException') {
          return;
        }
      }
    };

    renderPage();
    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [pdfDoc, pageNumber, scale]);

  const getNormalizedPoint = (e: React.PointerEvent<SVGSVGElement>): NormalizedPoint => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const commitTextDraft = useCallback(
    (draft: PendingTextDraft | null) => {
      if (!draft) return;
      const trimmed = draft.value.trim();
      if (draft.strokeId) {
        if (trimmed) {
          onUpdateStroke(pageNumber, draft.strokeId, { text: trimmed, color: draft.color });
        } else {
          onDeleteStroke(pageNumber, draft.strokeId);
        }
      } else if (trimmed) {
        onAddStroke(pageNumber, {
          id: uid('st'),
          tool: 'text',
          color: draft.color,
          width: 24,
          points: [draft.point],
          text: trimmed,
        });
      }
      setPendingTextDraft(null);
    },
    [onAddStroke, onDeleteStroke, onUpdateStroke, pageNumber]
  );

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (tool === 'none' || tool === 'eraser') return;
    const pt = getNormalizedPoint(e);

    // Tap anywhere to place a basic text note
    if (tool === 'text') {
      e.preventDefault();
      if (pendingTextDraft) {
        commitTextDraft(pendingTextDraft);
        return;
      }
      setPendingTextDraft({
        point: pt,
        color: penColor,
        value: '',
      });
      return;
    }

    e.preventDefault();
    (e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId);

    // One-tap choral breath mark stamp (V)
    if (tool === 'breath') {
      const breathStroke: AnnotationStroke = {
        id: uid('st'),
        tool: 'breath',
        color: '#DC2626',
        width: 3,
        points: [pt],
      };
      onAddStroke(pageNumber, breathStroke);
      return;
    }

    drawingRef.current = true;
    const stroke: AnnotationStroke = {
      id: uid('st'),
      tool: tool === 'highlighter' ? 'highlighter' : 'pen',
      color: tool === 'highlighter' ? '#F59E0B' : penColor,
      width: tool === 'highlighter' ? 18 : 3,
      points: [pt],
    };
    setDraftStroke(stroke);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!drawingRef.current) return;
    e.preventDefault();
    const pt = getNormalizedPoint(e);
    setDraftStroke((prev) => {
      if (!prev) return null;
      const last = prev.points[prev.points.length - 1];
      const dx = pt.x - last.x;
      const dy = pt.y - last.y;
      if (dx * dx + dy * dy < 0.000015) return prev;
      return { ...prev, points: [...prev.points, pt] };
    });
  };

  const handlePointerUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    if (draftStroke && draftStroke.points.length > 0) {
      onAddStroke(pageNumber, draftStroke);
    }
    setDraftStroke(null);
  };

  const allStrokes = draftStroke ? [...strokes, draftStroke] : strokes;
  const textNotes = strokes.filter((s) => s.tool === 'text' && s.points[0] && s.text);
  const textFontSize = Math.max(12, Math.min(20, Math.round(pageSize.width * 0.024)));
  const popoverWidth = Math.min(236, Math.max(180, pageSize.width - 16));
  const popoverLeft = pendingTextDraft
    ? Math.max(
        8,
        Math.min(
          pageSize.width - popoverWidth - 8,
          pendingTextDraft.point.x * pageSize.width - 20
        )
      )
    : 8;
  const popoverTop = pendingTextDraft
    ? Math.max(
        8,
        Math.min(pageSize.height - 96, pendingTextDraft.point.y * pageSize.height - 18)
      )
    : 8;

  const cursorClass =
    tool === 'none'
      ? 'pointer-events-none'
      : tool === 'eraser'
        ? 'cursor-pointer'
        : tool === 'text'
          ? 'cursor-text'
          : 'cursor-crosshair touch-none';

  return (
    <div
      data-pdf-page={pageNumber}
      className={`relative mx-auto bg-[#FAFBFD] shadow-[0_6px_24px_rgba(28,25,23,0.12)] ring-1 ring-stone-900/[0.08] dark:shadow-[0_12px_40px_rgba(0,0,0,0.45)] dark:ring-0 rounded-sm overflow-hidden shrink-0 transition-[filter] duration-150 ${
        dimScoreInDark ? 'score-paper-dimmed' : ''
      }`}
      style={{ width: pageSize.width, height: pageSize.height }}
    >
      <canvas ref={canvasRef} className="block select-none" />

      {/* Resolution-independent normalized annotation overlay */}
      <svg
        ref={svgRef}
        viewBox="0 0 1000 1414"
        preserveAspectRatio="none"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`absolute inset-0 h-full w-full ${cursorClass}`}
      >
        {allStrokes.map((stroke) => {
          if (stroke.tool === 'text') return null;

          if (stroke.tool === 'breath' && stroke.points[0]) {
            const cx = stroke.points[0].x * 1000;
            const cy = stroke.points[0].y * 1414;
            return (
              <g
                key={stroke.id}
                onClick={(ev) => {
                  if (tool === 'eraser') {
                    ev.stopPropagation();
                    onDeleteStroke(pageNumber, stroke.id);
                  }
                }}
              >
                <path
                  d={`M ${cx - 11} ${cy - 14} L ${cx} ${cy + 6} L ${cx + 11} ${cy - 14}`}
                  fill="none"
                  stroke={stroke.color}
                  strokeWidth={4.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            );
          }

          const d = stroke.points
            .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${(p.x * 1000).toFixed(1)} ${(p.y * 1414).toFixed(1)}`)
            .join(' ');

          return (
            <path
              key={stroke.id}
              d={d}
              fill="none"
              stroke={stroke.color}
              strokeWidth={stroke.width}
              strokeOpacity={stroke.tool === 'highlighter' ? 0.32 : 0.92}
              strokeLinecap="round"
              strokeLinejoin="round"
              onClick={(ev) => {
                if (tool === 'eraser') {
                  ev.stopPropagation();
                  onDeleteStroke(pageNumber, stroke.id);
                }
              }}
            />
          );
        })}
      </svg>

      {/* Undistorted HTML text note overlay */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {textNotes.map((note) => {
          const pt = note.points[0];
          const isEditingThis = pendingTextDraft?.strokeId === note.id;
          if (isEditingThis) return null;
          const interactive = tool === 'eraser' || tool === 'text';

          const alignRight = pt.x > 0.72;
          return (
            <button
              key={note.id}
              type="button"
              onClick={(ev) => {
                ev.stopPropagation();
                if (tool === 'eraser') {
                  onDeleteStroke(pageNumber, note.id);
                } else if (tool === 'text') {
                  setPendingTextDraft({
                    point: pt,
                    strokeId: note.id,
                    color: note.color,
                    value: note.text ?? '',
                  });
                }
              }}
              style={{
                ...(alignRight
                  ? { right: `${Math.max(1.5, (1 - pt.x) * 100)}%` }
                  : { left: `${Math.max(1.5, pt.x * 100)}%` }),
                top: `${Math.max(3, Math.min(97, pt.y * 100))}%`,
                color: note.color,
                fontSize: `${textFontSize}px`,
                maxWidth: '48%',
              }}
              className={`absolute -translate-y-1/2 rounded px-1.5 py-0.5 text-left font-semibold leading-snug break-words bg-[#FAFBFD]/88 shadow-[0_1px_3px_rgba(28,25,23,0.14)] ring-1 ring-stone-900/[0.08] ${
                interactive
                  ? tool === 'eraser'
                    ? 'pointer-events-auto cursor-pointer hover:ring-red-500/70 hover:bg-red-50/90'
                    : 'pointer-events-auto cursor-text hover:ring-[#3B5BDB]/60'
                  : 'pointer-events-none'
              }`}
            >
              {note.text}
            </button>
          );
        })}

        {/* Compact inline text input popover */}
        {pendingTextDraft && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            style={{
              left: `${popoverLeft}px`,
              top: `${popoverTop}px`,
              width: `${popoverWidth}px`,
            }}
            className="pointer-events-auto absolute z-20 rounded-xl border border-stone-900/[0.14] dark:border-white/[0.16] bg-[#FDFBF7] dark:bg-[#161B22] p-2 shadow-xl"
          >
            <input
              ref={textInputRef}
              type="text"
              value={pendingTextDraft.value}
              onChange={(e) =>
                setPendingTextDraft((prev) => (prev ? { ...prev, value: e.target.value } : null))
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitTextDraft(pendingTextDraft);
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setPendingTextDraft(null);
                }
              }}
              placeholder="输入乐谱备注..."
              maxLength={48}
              className="w-full rounded-lg border border-stone-900/[0.14] dark:border-white/[0.14] bg-white dark:bg-[#0E1116] px-2.5 py-1.5 text-xs text-stone-900 dark:text-slate-100 placeholder:text-stone-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-[#3B5BDB] dark:focus:border-[#4F6DF5]"
            />
            <div className="mt-1.5 flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5 pl-0.5">
                {[
                  { hex: '#DC2626', label: '红字' },
                  { hex: '#2563EB', label: '蓝字' },
                  { hex: '#111827', label: '墨黑' },
                ].map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    aria-label={c.label}
                    onClick={() =>
                      setPendingTextDraft((prev) => (prev ? { ...prev, color: c.hex } : null))
                    }
                    className={`h-4 w-4 rounded-full transition-transform ${
                      pendingTextDraft.color === c.hex
                        ? 'ring-2 ring-stone-900 dark:ring-white ring-offset-1 ring-offset-[#FDFBF7] dark:ring-offset-[#161B22] scale-110'
                        : ''
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                ))}
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setPendingTextDraft(null)}
                  aria-label="取消输入"
                  className="min-h-[30px] inline-flex items-center justify-center rounded-md px-2 text-xs text-stone-500 hover:bg-stone-900/[0.06] dark:text-slate-400 dark:hover:bg-white/[0.06]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => commitTextDraft(pendingTextDraft)}
                  className="min-h-[30px] inline-flex items-center gap-1 rounded-md bg-stone-900 hover:bg-stone-800 text-white dark:bg-slate-100 dark:text-stone-900 dark:hover:bg-white px-2.5 text-xs font-medium transition-colors"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>确定</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Quiet corner page index */}
      <div className="pointer-events-none absolute bottom-2 right-3 text-[11px] font-mono-tabular text-slate-400">
        {pageNumber}
      </div>
    </div>
  );
}

export const PdfScoreStage = React.forwardRef<PdfScoreStageHandle, PdfScoreStageProps>(
  function PdfScoreStage(
    {
      deviceLayout,
      focusMode = false,
      onToggleFocusMode,
      cameraActive = false,
      isRecordingLocked = false,
      onToggleCamera,
      dimScoreInDark = false,
      pdfData,
      pieceTitle,
      annotationsByPage,
      autoScrollSpeed,
      isPlaying,
      isRecording,
      onChangeAutoScrollSpeed,
      onUpdateAnnotations,
      onPageCountLoaded,
      onOpenImport,
    },
    ref
  ) {
    const scrollContainerRef = useRef<HTMLDivElement | null>(null);
    const toolbarRef = useRef<HTMLDivElement | null>(null);
    const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
    const [numPages, setNumPages] = useState(0);
    const [currentPage, setCurrentPage] = useState(1);
    const [layoutMode, setLayoutMode] = useState<ScoreLayoutMode>('continuous');
    const [zoom, setZoom] = useState(1.0);
    const [pageBaseWidth, setPageBaseWidth] = useState(595.28);
    const [autoScrollEnabled, setAutoScrollEnabled] = useState(true);
    const [annotationTool, setAnnotationTool] = useState<AnnotationTool>('none');
    const [penColor, setPenColor] = useState('#DC2626');
    const [annotationBarOpen, setAnnotationBarOpen] = useState(false);
    const [scrollPopoverOpen, setScrollPopoverOpen] = useState(false);
    const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
    const [isLoadingPdf, setIsLoadingPdf] = useState(false);
    const [pdfError, setPdfError] = useState<string | null>(null);

    const isPhone = deviceLayout === 'phone';

    // Close transient popovers on outside click or Escape
    useEffect(() => {
      if (!scrollPopoverOpen && !mobileMoreOpen) return;
      const handlePointerDown = (e: MouseEvent) => {
        if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) {
          setScrollPopoverOpen(false);
          setMobileMoreOpen(false);
        }
      };
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          setScrollPopoverOpen(false);
          setMobileMoreOpen(false);
        }
      };
      document.addEventListener('mousedown', handlePointerDown);
      window.addEventListener('keydown', handleKeyDown);
      return () => {
        document.removeEventListener('mousedown', handlePointerDown);
        window.removeEventListener('keydown', handleKeyDown);
      };
    }, [scrollPopoverOpen, mobileMoreOpen]);

    // Automatically close floating option popovers when live recording begins
    useEffect(() => {
      if (isRecording) {
        setScrollPopoverOpen(false);
        setMobileMoreOpen(false);
      }
    }, [isRecording]);

    // Force continuous/single on phone (disable dual spread on narrow screens)
    useEffect(() => {
      if (isPhone && layoutMode === 'spread') {
        setLayoutMode('continuous');
      }
    }, [isPhone, layoutMode]);

    // Compute exact fit-to-width zoom cleanly for current screen & layout
    const computeFitZoom = useCallback(
      (containerW: number, targetLayout: ScoreLayoutMode, baseW: number) => {
        const horizontalPadding = deviceLayout === 'phone' ? 16 : 44;
        const usable = Math.max(240, containerW - horizontalPadding);
        if (targetLayout === 'spread') {
          const singleSlot = (usable - 16) / 2;
          return Number(Math.max(0.45, Math.min(1.35, singleSlot / baseW)).toFixed(2));
        }
        return Number(Math.max(0.5, Math.min(1.65, usable / baseW)).toFixed(2));
      },
      [deviceLayout]
    );

    const fitToWidth = useCallback(() => {
      const container = scrollContainerRef.current;
      if (!container) return;
      setZoom(computeFitZoom(container.clientWidth, layoutMode, pageBaseWidth));
    }, [computeFitZoom, layoutMode, pageBaseWidth]);

    // Keep latest callback in a ref so annotations / scroll speed updates NEVER reload the PDF
    const onPageCountLoadedRef = useRef(onPageCountLoaded);
    useEffect(() => {
      onPageCountLoadedRef.current = onPageCountLoaded;
    }, [onPageCountLoaded]);

    // Load PDF Document ONLY when pdfData changes, with serialized worker teardown
    useEffect(() => {
      let cancelled = false;
      let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
      let dedicated: { worker: pdfjsLib.PDFWorker; port: Worker } | undefined;

      const teardownTask = async (
        task: pdfjsLib.PDFDocumentLoadingTask | null,
        handle: { worker: pdfjsLib.PDFWorker; port: Worker } | undefined
      ) => {
        if (task) {
          try {
            await task.destroy();
          } catch {
            // Ignore already-destroyed task
          }
        }
        if (handle) {
          try {
            if (!handle.worker.destroyed) {
              handle.worker.destroy();
            }
          } catch {
            // Ignore already-destroyed worker
          }
          try {
            handle.port.terminate();
          } catch {
            // Ignore already-terminated port
          }
        }
      };

      const loadPdf = async () => {
        if (!pdfData) {
          setPdfDoc(null);
          setNumPages(0);
          setPdfError(null);
          setIsLoadingPdf(false);
          return;
        }

        setIsLoadingPdf(true);
        setPdfError(null);

        // Wait for any in-flight destruction of a previous PDF worker before creating a new one
        await pdfDestroyChain;
        if (cancelled) return;

        try {
          // Copy ArrayBuffer so PDF.js worker transfer doesn't detach the piece's stored buffer
          const dataCopy = new Uint8Array(pdfData.slice(0));
          dedicated = createDedicatedPdfWorker();
          loadingTask = pdfjsLib.getDocument(
            dedicated ? { data: dataCopy, worker: dedicated.worker } : { data: dataCopy }
          );
          const loadedDoc = await loadingTask.promise;
          if (cancelled) {
            const taskToDrop = loadingTask;
            const handleToDrop = dedicated;
            loadingTask = null;
            dedicated = undefined;
            pdfDestroyChain = pdfDestroyChain.then(() => teardownTask(taskToDrop, handleToDrop));
            return;
          }
          setPdfDoc(loadedDoc);
          setNumPages(loadedDoc.numPages);
          setCurrentPage(1);
          onPageCountLoadedRef.current?.(loadedDoc.numPages);

          // Probe first page natural width for crisp device-adaptive fit-to-width
          try {
            const firstPage = await loadedDoc.getPage(1);
            if (!cancelled) {
              const vp = firstPage.getViewport({ scale: 1 });
              setPageBaseWidth(vp.width || 595.28);
            }
          } catch {
            // fallback to A4 width
          }
        } catch (err) {
          if (!cancelled) {
            setPdfError(err instanceof Error ? err.message : 'PDF 乐谱解析失败，请确认文件完整。');
          }
        } finally {
          if (!cancelled) setIsLoadingPdf(false);
        }
      };

      void loadPdf();
      return () => {
        cancelled = true;
        const taskToDrop = loadingTask;
        const handleToDrop = dedicated;
        loadingTask = null;
        dedicated = undefined;
        if (taskToDrop || handleToDrop) {
          pdfDestroyChain = pdfDestroyChain.then(() => teardownTask(taskToDrop, handleToDrop));
        }
      };
    }, [pdfData]);

    // Automatically re-fit PDF page width whenever screen size, orientation, or layout changes
    useEffect(() => {
      const container = scrollContainerRef.current;
      if (!container || !pdfDoc) return;

      const applyFit = () => {
        if (container.clientWidth > 180) {
          setZoom(computeFitZoom(container.clientWidth, layoutMode, pageBaseWidth));
        }
      };

      applyFit();
      const observer = new ResizeObserver(() => {
        applyFit();
      });
      observer.observe(container);
      return () => observer.disconnect();
    }, [pdfDoc, layoutMode, pageBaseWidth, computeFitZoom, focusMode]);

    // Imperative position getter & restorer for segmented take discard/rewind
    useImperativeHandle(
      ref,
      () => ({
        getPosition: () => {
          const el = scrollContainerRef.current;
          const maxScroll = el ? Math.max(1, el.scrollHeight - el.clientHeight) : 1;
          const scrollRatio = el ? el.scrollTop / maxScroll : 0;
          return { pdfPage: currentPage, scrollRatio };
        },
        restorePosition: (targetPage: number, scrollRatio: number) => {
          const clampedPage = Math.max(1, Math.min(numPages || 1, targetPage));
          setCurrentPage(clampedPage);
          const el = scrollContainerRef.current;
          if (el) {
            const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
            el.scrollTo({
              top: maxScroll * Math.max(0, Math.min(1, scrollRatio)),
              behavior: 'smooth',
            });
          }
        },
      }),
      [currentPage, numPages]
    );

    // Smooth hands-free auto-scroll synchronized with accompaniment playback
    useEffect(() => {
      if (!autoScrollEnabled || !isPlaying || layoutMode !== 'continuous') return;
      let rafId = 0;
      let lastTs = performance.now();
      let accumulator = 0;

      const step = (now: number) => {
        const dt = Math.min(0.1, (now - lastTs) / 1000);
        lastTs = now;
        const el = scrollContainerRef.current;
        if (el) {
          accumulator += autoScrollSpeed * dt;
          if (accumulator >= 1) {
            const px = Math.floor(accumulator);
            accumulator -= px;
            el.scrollTop = Math.min(el.scrollHeight - el.clientHeight, el.scrollTop + px);
          }
        }
        rafId = requestAnimationFrame(step);
      };

      rafId = requestAnimationFrame(step);
      return () => cancelAnimationFrame(rafId);
    }, [autoScrollEnabled, isPlaying, autoScrollSpeed, layoutMode]);

    // Track current visible page during continuous scroll
    const handleScroll = useCallback(() => {
      if (layoutMode !== 'continuous') return;
      const el = scrollContainerRef.current;
      if (!el) return;
      const pageNodes = el.querySelectorAll<HTMLElement>('[data-pdf-page]');
      const viewportMid = el.scrollTop + el.clientHeight * 0.35;
      let detected = 1;
      pageNodes.forEach((node) => {
        if (node.offsetTop <= viewportMid) {
          detected = Number(node.dataset.pdfPage || 1);
        }
      });
      setCurrentPage(detected);
    }, [layoutMode]);

    const jumpToPage = useCallback(
      (target: number) => {
        const clamped = Math.max(1, Math.min(numPages || 1, target));
        setCurrentPage(clamped);
        if (layoutMode === 'continuous' && scrollContainerRef.current) {
          const targetEl = scrollContainerRef.current.querySelector<HTMLElement>(
            `[data-pdf-page="${clamped}"]`
          );
          targetEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      },
      [layoutMode, numPages]
    );

    // Keyboard / Bluetooth page-turn pedal support (ArrowLeft / ArrowRight / PageUp / PageDown)
    useEffect(() => {
      const onKeyDown = (e: KeyboardEvent) => {
        if (
          e.target instanceof HTMLInputElement ||
          e.target instanceof HTMLTextAreaElement
        ) {
          return;
        }
        if (e.key === 'ArrowRight' || e.key === 'PageDown') {
          e.preventDefault();
          const step = layoutMode === 'spread' ? 2 : 1;
          jumpToPage(currentPage + step);
        } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
          e.preventDefault();
          const step = layoutMode === 'spread' ? 2 : 1;
          jumpToPage(currentPage - step);
        }
      };
      window.addEventListener('keydown', onKeyDown);
      return () => window.removeEventListener('keydown', onKeyDown);
    }, [currentPage, jumpToPage, layoutMode]);

    const handleAddStroke = useCallback(
      (pageNum: number, stroke: AnnotationStroke) => {
        const existing = annotationsByPage[pageNum] ?? [];
        onUpdateAnnotations(pageNum, [...existing, stroke]);
      },
      [annotationsByPage, onUpdateAnnotations]
    );

    const handleUpdateStroke = useCallback(
      (pageNum: number, strokeId: string, patch: Partial<AnnotationStroke>) => {
        const existing = annotationsByPage[pageNum] ?? [];
        onUpdateAnnotations(
          pageNum,
          existing.map((s) => (s.id === strokeId ? { ...s, ...patch } : s))
        );
      },
      [annotationsByPage, onUpdateAnnotations]
    );

    const handleDeleteStroke = useCallback(
      (pageNum: number, strokeId: string) => {
        const existing = annotationsByPage[pageNum] ?? [];
        onUpdateAnnotations(
          pageNum,
          existing.filter((s) => s.id !== strokeId)
        );
      },
      [annotationsByPage, onUpdateAnnotations]
    );

    const handleUndoPage = () => {
      const existing = annotationsByPage[currentPage] ?? [];
      if (existing.length === 0) return;
      onUpdateAnnotations(currentPage, existing.slice(0, -1));
    };

    const handleClearPage = () => {
      const existing = annotationsByPage[currentPage] ?? [];
      if (existing.length === 0) return;
      onUpdateAnnotations(currentPage, []);
    };

    // Determine which page numbers are visible
    const visiblePages: number[] = [];
    if (numPages > 0) {
      if (layoutMode === 'continuous') {
        for (let i = 1; i <= numPages; i++) visiblePages.push(i);
      } else if (layoutMode === 'single') {
        visiblePages.push(currentPage);
      } else {
        // Two-page spread
        const leftPage = currentPage % 2 === 0 ? Math.max(1, currentPage - 1) : currentPage;
        visiblePages.push(leftPage);
        if (leftPage + 1 <= numPages) visiblePages.push(leftPage + 1);
      }
    }

    const currentPageStrokeCount = (annotationsByPage[currentPage] ?? []).length;

    const activeToolLabel =
      annotationTool === 'pen'
        ? '画笔'
        : annotationTool === 'highlighter'
          ? '荧光'
          : annotationTool === 'breath'
            ? '换气V'
            : annotationTool === 'text'
              ? '文字'
              : annotationTool === 'eraser'
                ? '擦除'
                : '标注';

    const handleToggleAnnotationBar = () => {
      setScrollPopoverOpen(false);
      setMobileMoreOpen(false);
      setAnnotationBarOpen((prev) => {
        const next = !prev;
        if (next && annotationTool === 'none') {
          setAnnotationTool('pen');
        } else if (!next) {
          setAnnotationTool('none');
        }
        return next;
      });
    };

    const handleFinishAnnotations = () => {
      setAnnotationTool('none');
      setAnnotationBarOpen(false);
    };

    return (
      <section className="flex flex-col h-full min-h-0 bg-[#EFECE3] dark:bg-[#12161D] lg:border-r border-stone-900/[0.09] dark:border-white/[0.08] transition-colors duration-150">
        {/* Adaptive Strict Single-Row Score Toolbar (Zero Multi-Row Wrapping) */}
        <div
          ref={toolbarRef}
          className={`relative shrink-0 border-b border-stone-900/[0.08] dark:border-white/[0.08] bg-[#FDFBF7] dark:bg-[#161B22] pl-safe pr-safe no-touch-callout z-20 ${
            focusMode ? 'pt-safe' : ''
          }`}
        >
          {isPhone ? (
            /* PHONE: Ultra-slim 40px single-row toolbar */
            <div className="h-10 px-2 flex flex-nowrap items-center justify-between gap-1">
              {/* Left: Compact page stepper */}
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => jumpToPage(currentPage - 1)}
                  disabled={currentPage <= 1}
                  aria-label="上一页"
                  className="h-8 w-7 inline-flex items-center justify-center rounded-md text-stone-700 hover:bg-stone-900/[0.06] dark:text-slate-300 dark:hover:bg-white/[0.07] disabled:opacity-30"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="text-xs font-mono-tabular text-stone-800 dark:text-slate-200 whitespace-nowrap">
                  {numPages > 0 ? `${currentPage}/${numPages}` : '乐谱'}
                </span>
                <button
                  type="button"
                  onClick={() => jumpToPage(currentPage + 1)}
                  disabled={currentPage >= numPages}
                  aria-label="下一页"
                  className="h-8 w-7 inline-flex items-center justify-center rounded-md text-stone-700 hover:bg-stone-900/[0.06] dark:text-slate-300 dark:hover:bg-white/[0.07] disabled:opacity-30"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              {/* Center: Compact Zoom + 1-Tap Fit Width */}
              <div className="inline-flex items-center gap-0.5 rounded-lg bg-[#F5F2EB] dark:bg-[#0E1116] px-1 py-0.5 border border-stone-900/[0.08] dark:border-white/[0.07] shrink-0">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.45, Number((z - 0.1).toFixed(2))))}
                  aria-label="缩小谱面"
                  className="p-1 text-stone-700 dark:text-slate-300"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={fitToWidth}
                  title="点击适配屏宽"
                  className="px-1 py-0.5 text-[11px] font-mono-tabular text-stone-700 hover:text-stone-950 dark:text-slate-300 dark:hover:text-white whitespace-nowrap"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(2.0, Number((z + 0.1).toFixed(2))))}
                  aria-label="放大谱面"
                  className="p-1 text-stone-700 dark:text-slate-300"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Right: Quick Auto-Scroll + On-Demand Annotation + More Options / Exit Focus */}
              <div className="flex items-center gap-1 shrink-0">
                {layoutMode === 'continuous' && (
                  <button
                    type="button"
                    onClick={() => setAutoScrollEnabled((v) => !v)}
                    title={autoScrollEnabled ? '关闭自动滚谱' : '开启自动滚谱'}
                    aria-label={autoScrollEnabled ? '关闭自动滚谱' : '开启自动滚谱'}
                    className={`h-8 inline-flex items-center gap-1 rounded-lg px-2 text-[11px] font-medium border transition-colors whitespace-nowrap shrink-0 ${
                      autoScrollEnabled
                        ? 'bg-[#3B5BDB]/12 text-[#2B46B5] border-[#3B5BDB]/35 dark:bg-[#4F6DF5]/20 dark:text-[#9CB0FF] dark:border-[#4F6DF5]/40'
                        : 'bg-[#F5F2EB] text-stone-600 border-stone-900/[0.09] dark:bg-[#0E1116] dark:text-slate-400 dark:border-white/[0.08]'
                    }`}
                  >
                    <Play className="h-3 w-3 shrink-0" />
                    <span>滚谱</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleToggleAnnotationBar}
                  aria-label="开关谱面标注工具"
                  className={`h-8 inline-flex items-center gap-1 rounded-lg px-2 text-[11px] font-medium border transition-colors whitespace-nowrap shrink-0 ${
                    annotationBarOpen || annotationTool !== 'none'
                      ? 'bg-[#3B5BDB]/12 text-[#2B46B5] border-[#3B5BDB]/35 dark:bg-[#4F6DF5]/20 dark:text-[#9CB0FF] dark:border-[#4F6DF5]/40'
                      : 'bg-[#F5F2EB] text-stone-700 border-stone-900/[0.09] dark:bg-[#0E1116] dark:text-slate-300 dark:border-white/[0.08]'
                  }`}
                >
                  <PenTool className="h-3 w-3 shrink-0" />
                  <span>{activeToolLabel}</span>
                </button>

                {focusMode && onToggleFocusMode ? (
                  <button
                    type="button"
                    onClick={onToggleFocusMode}
                    title="退出专注看谱"
                    aria-label="退出专注看谱"
                    className="h-8 w-8 inline-flex items-center justify-center rounded-lg bg-[#3B5BDB]/12 text-[#2B46B5] border border-[#3B5BDB]/35 dark:bg-[#4F6DF5]/20 dark:text-[#9CB0FF] dark:border-[#4F6DF5]/40 shrink-0"
                  >
                    <Minimize2 className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setAnnotationBarOpen(false);
                      setMobileMoreOpen((v) => !v);
                    }}
                    title="更多谱面选项"
                    aria-label="更多谱面选项"
                    className={`h-8 w-8 inline-flex items-center justify-center rounded-lg border transition-colors shrink-0 ${
                      mobileMoreOpen
                        ? 'bg-[#3B5BDB]/12 text-[#2B46B5] border-[#3B5BDB]/35 dark:bg-[#4F6DF5]/20 dark:text-[#9CB0FF] dark:border-[#4F6DF5]/40'
                        : 'bg-[#F5F2EB] text-stone-700 border-stone-900/[0.09] dark:bg-[#0E1116] dark:text-slate-300 dark:border-white/[0.08]'
                    }`}
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </button>
                )}
              </div>

              {/* Phone More Options Popover (Low-frequency score layout, scroll speed, camera preview, focus mode) */}
              {mobileMoreOpen && (
                <div className="absolute right-2 top-[calc(100%+6px)] z-40 w-[264px] rounded-xl border border-stone-900/[0.12] dark:border-white/[0.12] bg-[#FDFBF7] dark:bg-[#161B22] p-3 shadow-2xl space-y-3">
                  <div className="text-xs font-semibold text-stone-900 dark:text-white truncate border-b border-stone-900/[0.07] dark:border-white/[0.07] pb-2">
                    {pieceTitle || '未载入乐谱'}
                  </div>

                  {/* Layout Switch: Continuous vs Single */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-stone-600 dark:text-slate-400">翻页排版</span>
                    <div className="inline-flex items-center gap-0.5 rounded-lg bg-[#ECE7DC] dark:bg-[#0E1116] p-0.5 border border-stone-900/[0.08] dark:border-white/[0.06]">
                      {(['continuous', 'single'] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setLayoutMode(m)}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap ${
                            layoutMode === m
                              ? 'bg-[#FDFBF7] text-stone-950 shadow-xs dark:bg-[#232B38] dark:text-white dark:shadow-none'
                              : 'text-stone-500 dark:text-slate-400'
                          }`}
                        >
                          {m === 'continuous' ? '连续滚' : '单页翻'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Auto-Scroll Speed Slider */}
                  {layoutMode === 'continuous' && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-stone-600 dark:text-slate-400">滚谱速度</span>
                        <span className="font-mono-tabular text-stone-800 dark:text-slate-200">
                          {autoScrollSpeed} px/s
                        </span>
                      </div>
                      <input
                        type="range"
                        min={6}
                        max={55}
                        step={2}
                        value={autoScrollSpeed}
                        onChange={(e) => onChangeAutoScrollSpeed(Number(e.target.value))}
                        aria-label="自动滚谱速度"
                        className="studio-slider w-full"
                      />
                    </div>
                  )}

                  {/* Quick Camera Preview & Focus Mode Toggles */}
                  <div className="grid grid-cols-2 gap-2 pt-1 border-t border-stone-900/[0.07] dark:border-white/[0.07]">
                    {onToggleCamera && (
                      <button
                        type="button"
                        disabled={isRecordingLocked}
                        onClick={() => {
                          onToggleCamera();
                          setMobileMoreOpen(false);
                        }}
                        className="min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#F5F2EB] dark:bg-[#0E1116] border border-stone-900/[0.1] dark:border-white/[0.08] px-2 text-xs font-medium text-stone-800 dark:text-slate-200 disabled:opacity-40 whitespace-nowrap"
                      >
                        {cameraActive ? (
                          <>
                            <CameraOff className="h-3.5 w-3.5 text-stone-500 dark:text-slate-400" />
                            <span>关镜头</span>
                          </>
                        ) : (
                          <>
                            <Camera className="h-3.5 w-3.5 text-[#3B5BDB] dark:text-[#7C96FF]" />
                            <span>开镜头</span>
                          </>
                        )}
                      </button>
                    )}
                    {onToggleFocusMode && (
                      <button
                        type="button"
                        onClick={() => {
                          onToggleFocusMode();
                          setMobileMoreOpen(false);
                        }}
                        className="min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#F5F2EB] dark:bg-[#0E1116] border border-stone-900/[0.1] dark:border-white/[0.08] px-2 text-xs font-medium text-stone-800 dark:text-slate-200 whitespace-nowrap"
                      >
                        <Maximize2 className="h-3.5 w-3.5 text-[#3B5BDB] dark:text-[#7C96FF]" />
                        <span>专注看谱</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* TABLET PORTRAIT, TABLET LANDSCAPE & DESKTOP: Strict 44px Single-Row Non-Wrapping Score Toolbar */
            <div className="h-11 px-3 flex flex-nowrap items-center justify-between gap-2">
              {/* Left: Truncated Song Title + Page Stepper (Never wraps) */}
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                <span
                  title={pieceTitle || '未载入乐谱'}
                  className="text-[13px] font-semibold text-stone-900 dark:text-slate-100 truncate min-w-0"
                >
                  {pieceTitle || '未载入乐谱'}
                </span>
                {numPages > 0 && (
                  <>
                    <span className="text-stone-400 dark:text-slate-600 shrink-0" aria-hidden="true">
                      ·
                    </span>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => jumpToPage(currentPage - (layoutMode === 'spread' ? 2 : 1))}
                        disabled={currentPage <= 1}
                        aria-label="上一页"
                        className="h-8 w-7 inline-flex items-center justify-center rounded-md text-stone-700 hover:bg-stone-900/[0.06] dark:text-slate-300 dark:hover:bg-white/[0.07] disabled:opacity-30 transition-colors"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <span className="text-xs font-mono-tabular text-stone-700 dark:text-slate-300 px-0.5 whitespace-nowrap">
                        {currentPage}/{numPages}
                      </span>
                      <button
                        type="button"
                        onClick={() => jumpToPage(currentPage + (layoutMode === 'spread' ? 2 : 1))}
                        disabled={currentPage >= numPages}
                        aria-label="下一页"
                        className="h-8 w-7 inline-flex items-center justify-center rounded-md text-stone-700 hover:bg-stone-900/[0.06] dark:text-slate-300 dark:hover:bg-white/[0.07] disabled:opacity-30 transition-colors"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  </>
                )}
              </div>

              {/* Right: Compact Non-Wrapping Controls (Layout, Zoom, Auto-Scroll Popover, Annotate, Focus) */}
              <div className="flex flex-nowrap items-center gap-1.5 shrink-0">
                {/* Layout Segmented Switch (Icons on iPad 768–1279px to guarantee zero wrapping; Icon+Label on 1280px+) */}
                <div className="inline-flex items-center rounded-lg bg-[#ECE7DC] dark:bg-[#0E1116] p-0.5 border border-stone-900/[0.08] dark:border-white/[0.07] shrink-0">
                  {(
                    [
                      { id: 'continuous', label: '连续', title: '连续滚动模式', icon: ScrollText },
                      { id: 'single', label: '单页', title: '单页翻页模式', icon: BookOpen },
                      { id: 'spread', label: '双页', title: '双页对开模式', icon: Columns2 },
                    ] as const
                  ).map(({ id, label, title, icon: Icon }) => (
                    <button
                      key={id}
                      type="button"
                      title={title}
                      aria-label={title}
                      onClick={() => setLayoutMode(id)}
                      className={`h-7 inline-flex items-center justify-center gap-1 rounded-md px-2 text-xs font-medium transition-colors whitespace-nowrap ${
                        layoutMode === id
                          ? 'bg-[#FDFBF7] text-stone-950 shadow-xs dark:bg-[#232B38] dark:text-white dark:shadow-none'
                          : 'text-stone-600 hover:text-stone-900 dark:text-slate-400 dark:hover:text-slate-200'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="hidden xl:inline">{label}</span>
                    </button>
                  ))}
                </div>

                {/* Zoom Stepper (Tapping % fits viewport width cleanly) */}
                <div className="inline-flex items-center gap-0.5 rounded-lg bg-[#F5F2EB] dark:bg-[#0E1116] px-1 py-0.5 border border-stone-900/[0.08] dark:border-white/[0.07] shrink-0">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.12).toFixed(2))))}
                    aria-label="缩小谱面"
                    title="缩小谱面"
                    className="h-7 w-6 inline-flex items-center justify-center text-stone-700 hover:text-stone-950 dark:text-slate-300 dark:hover:text-white rounded"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={fitToWidth}
                    title="点击一键适配当前视口宽度"
                    className="text-[11px] font-mono-tabular text-stone-700 hover:text-stone-950 dark:text-slate-300 dark:hover:text-white px-1 whitespace-nowrap"
                  >
                    {Math.round(zoom * 100)}%
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(2.0, Number((z + 0.12).toFixed(2))))}
                    aria-label="放大谱面"
                    title="放大谱面"
                    className="h-7 w-6 inline-flex items-center justify-center text-stone-700 hover:text-stone-950 dark:text-slate-300 dark:hover:text-white rounded"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Auto-Scroll Compact Popover Trigger (Zero horizontal slider bloat) */}
                {layoutMode === 'continuous' && (
                  <div className="relative shrink-0">
                    <button
                      type="button"
                      onClick={() => setScrollPopoverOpen((v) => !v)}
                      title="自动滚谱与速度设置"
                      className={`h-8 inline-flex items-center gap-1 rounded-lg border px-2 text-xs font-medium transition-colors whitespace-nowrap ${
                        autoScrollEnabled
                          ? 'bg-[#3B5BDB]/10 border-[#3B5BDB]/35 text-[#2B46B5] dark:bg-[#4F6DF5]/18 dark:border-[#4F6DF5]/40 dark:text-[#9CB0FF]'
                          : 'bg-[#F5F2EB] border-stone-900/[0.09] text-stone-600 hover:text-stone-950 dark:bg-[#0E1116] dark:border-white/[0.08] dark:text-slate-400 dark:hover:text-slate-200'
                      }`}
                    >
                      <Play className="h-3 w-3 shrink-0" />
                      <span>滚谱</span>
                      {autoScrollEnabled && (
                        <span className="hidden lg:inline text-[11px] font-mono-tabular opacity-85">
                          {autoScrollSpeed}
                        </span>
                      )}
                      <ChevronDown className="h-3 w-3 opacity-70 shrink-0" />
                    </button>

                    {scrollPopoverOpen && (
                      <div className="absolute right-0 top-[calc(100%+6px)] z-40 w-56 rounded-xl border border-stone-900/[0.12] dark:border-white/[0.12] bg-[#FDFBF7] dark:bg-[#161B22] p-3 shadow-2xl space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-stone-900 dark:text-white">
                            播放时自动滚谱
                          </span>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={autoScrollEnabled}
                            onClick={() => setAutoScrollEnabled((v) => !v)}
                            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                              autoScrollEnabled
                                ? 'bg-[#3B5BDB] dark:bg-[#4F6DF5]'
                                : 'bg-stone-300 dark:bg-slate-700'
                            }`}
                          >
                            <span
                              className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                                autoScrollEnabled ? 'translate-x-[18px]' : 'translate-x-[3px]'
                              }`}
                            />
                          </button>
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-stone-500 dark:text-slate-400">滚动速度</span>
                            <span className="font-mono-tabular text-stone-800 dark:text-slate-200">
                              {autoScrollSpeed} px/s
                            </span>
                          </div>
                          <input
                            type="range"
                            min={6}
                            max={55}
                            step={2}
                            disabled={!autoScrollEnabled}
                            value={autoScrollSpeed}
                            onChange={(e) => onChangeAutoScrollSpeed(Number(e.target.value))}
                            aria-label="自动滚谱速度"
                            className="studio-slider w-full disabled:opacity-40"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* On-Demand Annotation Toggle */}
                <button
                  type="button"
                  onClick={handleToggleAnnotationBar}
                  title="展开或收起谱面标注工具（画笔 / 荧光 / 换气V）"
                  className={`h-8 inline-flex items-center gap-1 rounded-lg border px-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    annotationBarOpen || annotationTool !== 'none'
                      ? 'bg-[#3B5BDB]/12 border-[#3B5BDB]/40 text-[#2B46B5] dark:bg-[#4F6DF5]/20 dark:border-[#4F6DF5]/45 dark:text-[#9CB0FF]'
                      : 'bg-[#F5F2EB] border-stone-900/[0.09] text-stone-700 hover:text-stone-950 dark:bg-[#0E1116] dark:border-white/[0.08] dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <PenTool className="h-3.5 w-3.5 shrink-0" />
                  <span>{activeToolLabel}</span>
                </button>

                {/* Focus / Full-Score Mode Toggle (Hides TopBar + Collapses Side Panel on Landscape) */}
                {onToggleFocusMode && (
                  <button
                    type="button"
                    onClick={onToggleFocusMode}
                    title={focusMode ? '退出专注看谱模式' : '专注看谱（最大化谱面空间）'}
                    aria-label={focusMode ? '退出专注看谱模式' : '进入专注看谱模式'}
                    className={`h-8 inline-flex items-center gap-1 rounded-lg border px-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      focusMode
                        ? 'bg-[#3B5BDB]/12 border-[#3B5BDB]/40 text-[#2B46B5] dark:bg-[#4F6DF5]/20 dark:border-[#4F6DF5]/45 dark:text-[#9CB0FF]'
                        : 'bg-[#F5F2EB] border-stone-900/[0.09] text-stone-700 hover:text-stone-950 dark:bg-[#0E1116] dark:border-white/[0.08] dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    {focusMode ? (
                      <>
                        <Minimize2 className="h-3.5 w-3.5 shrink-0" />
                        <span>退出专注</span>
                      </>
                    ) : (
                      <>
                        <Maximize2 className="h-3.5 w-3.5 shrink-0" />
                        <span className="hidden md:inline">专注</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* On-Demand Collapsible Annotation Ribbon (Hidden by default across ALL devices to maximize score height!) */}
          {annotationBarOpen && (
            <div className="border-t border-stone-900/[0.07] dark:border-white/[0.06] bg-[#F5F2EB] dark:bg-[#131820] px-2.5 sm:px-3 py-1.5 flex items-center justify-between gap-2 overflow-x-auto">
              <div className="flex items-center gap-1 shrink-0">
                {(
                  [
                    { id: 'none', label: '浏览', icon: MousePointer2 },
                    { id: 'pen', label: '画笔', icon: PenTool },
                    { id: 'highlighter', label: '荧光', icon: Highlighter },
                    { id: 'breath', label: '换气V', icon: null },
                    { id: 'text', label: '文字', icon: Type },
                    { id: 'eraser', label: '擦除', icon: Eraser },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = annotationTool === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setAnnotationTool(item.id)}
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-[#3B5BDB]/14 text-[#2B46B5] border border-[#3B5BDB]/35 dark:bg-[#4F6DF5]/22 dark:text-[#9CB0FF] dark:border-[#4F6DF5]/40'
                          : 'text-stone-600 hover:text-stone-950 hover:bg-stone-900/[0.05] dark:text-slate-400 dark:hover:text-slate-200 dark:hover:bg-white/[0.05] border border-transparent'
                      }`}
                    >
                      {Icon ? (
                        <Icon className="h-3.5 w-3.5" />
                      ) : (
                        <span className="font-bold text-red-600 dark:text-red-400 leading-none">
                          V
                        </span>
                      )}
                      <span>{item.label}</span>
                    </button>
                  );
                })}

                {(annotationTool === 'pen' || annotationTool === 'text') && (
                  <div className="flex items-center gap-1.5 ml-1.5 pl-2 border-l border-stone-900/[0.1] dark:border-white/[0.08]">
                    {[
                      { hex: '#DC2626', label: '红笔' },
                      { hex: '#2563EB', label: '蓝笔' },
                      { hex: '#111827', label: '墨黑' },
                    ].map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        aria-label={c.label}
                        onClick={() => setPenColor(c.hex)}
                        className={`h-4 w-4 rounded-full transition-transform ${
                          penColor === c.hex
                            ? 'ring-2 ring-stone-900 dark:ring-white ring-offset-1 ring-offset-[#F5F2EB] dark:ring-offset-[#131820] scale-110'
                            : ''
                        }`}
                        style={{ backgroundColor: c.hex }}
                      />
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleUndoPage}
                  disabled={currentPageStrokeCount === 0}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-stone-600 hover:text-stone-950 dark:text-slate-400 dark:hover:text-slate-100 disabled:opacity-30 transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>撤销</span>
                </button>
                <button
                  type="button"
                  onClick={handleClearPage}
                  disabled={currentPageStrokeCount === 0}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-stone-600 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 disabled:opacity-30 transition-colors whitespace-nowrap"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">清本页</span>
                </button>
                <button
                  type="button"
                  onClick={handleFinishAnnotations}
                  className="inline-flex items-center gap-1 rounded-md bg-[#E4DDD0] hover:bg-[#DBD3C3] text-stone-900 dark:bg-[#232B38] dark:text-slate-100 dark:hover:bg-[#2F394B] px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>完成</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Main PDF Canvas Viewport */}
        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          className={`flex-1 overflow-auto bg-[#EAE4D7] dark:bg-[#0B0E13] transition-colors duration-150 ${
            isPhone ? 'px-2 py-3' : 'px-5 py-5'
          }`}
        >
          {isLoadingPdf && (
            <div className="flex h-full min-h-[320px] flex-col items-center justify-center gap-3 text-stone-500 dark:text-slate-400">
              <div className="h-7 w-7 animate-spin rounded-full border-2 border-stone-300 dark:border-slate-700 border-t-[#3B5BDB] dark:border-t-[#4F6DF5]" />
              <p className="text-sm">正在高清渲染 PDF 乐谱...</p>
            </div>
          )}

          {!isLoadingPdf && pdfError && (
            <div className="flex h-full min-h-[320px] flex-col items-center justify-center gap-4 text-center px-6">
              <p className="text-sm text-red-600 dark:text-red-400 max-w-sm leading-relaxed">
                {pdfError}
              </p>
              <button
                type="button"
                onClick={onOpenImport}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-stone-900/[0.14] dark:border-white/[0.16] bg-[#FDFBF7] dark:bg-[#161B22] px-4 py-2 text-xs font-medium text-stone-800 dark:text-slate-100 hover:bg-[#F5F2EB] dark:hover:bg-[#1E2532] transition-colors"
              >
                <Upload className="h-4 w-4 stroke-[1.75]" />
                <span>重新选择 PDF 乐谱</span>
              </button>
            </div>
          )}

          {!isLoadingPdf && !pdfError && !pdfDoc && (
            <div className="flex h-full min-h-[340px] flex-col items-center justify-center text-center px-6">
              <button
                type="button"
                onClick={onOpenImport}
                aria-label="导入 PDF 乐谱与伴奏音频"
                className="group flex flex-col items-center gap-4 focus-visible:outline-none"
              >
                <span className="h-16 w-16 rounded-2xl border border-dashed border-stone-900/[0.22] dark:border-white/[0.22] bg-[#FDFBF7]/90 dark:bg-[#161B22] text-stone-700 dark:text-slate-200 inline-flex items-center justify-center transition-all duration-150 group-hover:border-stone-900/45 dark:group-hover:border-white/45 group-hover:bg-[#FDFBF7] dark:group-hover:bg-[#1D2430] group-active:scale-95">
                  <Upload className="h-7 w-7 stroke-[1.6]" />
                </span>
                <span className="space-y-1.5">
                  <span className="block text-sm font-semibold text-stone-800 dark:text-slate-100">
                    导入 PDF 乐谱与伴奏
                  </span>
                  <span className="block text-xs text-stone-500 dark:text-slate-400 max-w-xs leading-relaxed">
                    轻触上方图标即可导入，支持高清滚谱与标注，文件仅保存在本机
                  </span>
                </span>
              </button>
            </div>
          )}

          {!isLoadingPdf && !pdfError && pdfDoc && (
            <div
              className={
                layoutMode === 'spread'
                  ? 'flex flex-wrap items-start justify-center gap-4'
                  : 'flex flex-col items-center gap-4'
              }
            >
              {visiblePages.map((pageNum) => (
                <PdfPageCanvas
                  key={`${pdfDoc.fingerprints?.[0] ?? pieceTitle}-${pageNum}`}
                  pdfDoc={pdfDoc}
                  pageNumber={pageNum}
                  scale={zoom}
                  dimScoreInDark={dimScoreInDark}
                  tool={annotationTool}
                  penColor={penColor}
                  strokes={annotationsByPage[pageNum] ?? []}
                  onAddStroke={handleAddStroke}
                  onUpdateStroke={handleUpdateStroke}
                  onDeleteStroke={handleDeleteStroke}
                />
              ))}
            </div>
          )}
        </div>
      </section>
    );
  }
);
