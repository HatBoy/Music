import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  FlipHorizontal2,
  Maximize2,
  Minimize2,
  X,
} from 'lucide-react';
import type { AudioDiagnostics, RecordingPhase } from '../types/studio';
import type { DeviceLayoutMode } from '../hooks/useDeviceLayout';
import { formatTime } from '../utils/format';
import { readSafeAreaInsets } from '../utils/mobilePlatform';

interface FloatingCameraPiPProps {
  deviceLayout: DeviceLayoutMode;
  previewStream: MediaStream | null;
  diagnostics: AudioDiagnostics;
  mirrorPreview: boolean;
  onToggleMirror: () => void;
  onCloseCamera: () => void;
  onBlockedClose?: () => void;
  phase: RecordingPhase;
  countdownValue: number;
  preRollRemainingSec: number;
  activeTakeElapsed: number;
  activeSegmentNumber: number;
  micLevelDb: number;
  isClipping: boolean;
}

const SAFE_MARGIN = 10;
const TOP_OFFSET = 60;
const EDGE_SNAP_THRESHOLD = 22;
const DOCKED_TAB_HEIGHT = 60;

function getPipDimensions(deviceLayout: DeviceLayoutMode, expanded: boolean) {
  if (deviceLayout === 'phone') {
    return expanded ? { width: 162, height: 216 } : { width: 120, height: 160 };
  }
  return expanded ? { width: 288, height: 174 } : { width: 216, height: 132 };
}

export function FloatingCameraPiP({
  deviceLayout,
  previewStream,
  diagnostics,
  mirrorPreview,
  onToggleMirror,
  onCloseCamera,
  onBlockedClose,
  phase,
  countdownValue,
  preRollRemainingSec,
  activeTakeElapsed,
  activeSegmentNumber,
  micLevelDb,
  isClipping,
}: FloatingCameraPiPProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const keepAliveVideoRef = useRef<HTMLVideoElement | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [dockedEdge, setDockedEdge] = useState<'left' | 'right' | null>(null);
  const [pendingEdgeSnap, setPendingEdgeSnap] = useState<'left' | 'right' | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const dims = getPipDimensions(deviceLayout, expanded);
  const [safeInsets, setSafeInsets] = useState(() => readSafeAreaInsets());

  // Default anchored cleanly at Top-Right corner respecting notch / safe-area insets
  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    if (typeof window === 'undefined') return { x: 1000, y: TOP_OFFSET };
    const insets = readSafeAreaInsets();
    const vw = window.visualViewport?.width ?? window.innerWidth;
    const initDims = getPipDimensions(deviceLayout, false);
    return {
      x: Math.max(SAFE_MARGIN + insets.left, vw - initDims.width - 14 - insets.right),
      y: TOP_OFFSET + insets.top,
    };
  });

  const dragRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  const tabDragRef = useRef<{
    pointerId: number;
    startClientY: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  const clampPosition = useCallback((x: number, y: number, w: number, h: number) => {
    if (typeof window === 'undefined') return { x, y };
    const insets = readSafeAreaInsets();
    const vw = window.visualViewport?.width ?? window.innerWidth;
    const vh = window.visualViewport?.height ?? window.innerHeight;
    const minX = SAFE_MARGIN + insets.left;
    const maxX = Math.max(minX, vw - w - SAFE_MARGIN - insets.right);
    const minY = TOP_OFFSET - 8 + insets.top;
    const maxY = Math.max(minY, vh - h - SAFE_MARGIN - insets.bottom);
    return {
      x: Math.max(minX, Math.min(maxX, x)),
      y: Math.max(minY, Math.min(maxY, y)),
    };
  }, []);

  // Re-clamp safely on viewport resize / visualViewport / orientation change / size toggle
  useEffect(() => {
    const syncClamp = () => {
      setSafeInsets(readSafeAreaInsets());
      setPos((prev) => clampPosition(prev.x, prev.y, dims.width, dims.height));
    };
    syncClamp();
    window.addEventListener('resize', syncClamp, { passive: true });
    window.addEventListener('orientationchange', syncClamp, { passive: true });
    window.visualViewport?.addEventListener('resize', syncClamp);
    return () => {
      window.removeEventListener('resize', syncClamp);
      window.removeEventListener('orientationchange', syncClamp);
      window.visualViewport?.removeEventListener('resize', syncClamp);
    };
  }, [dims.width, dims.height, clampPosition]);

  // Reset docked state when camera is turned off so reopening starts cleanly visible
  useEffect(() => {
    if (!diagnostics.cameraActive && phase === 'idle') {
      setDockedEdge(null);
      setPendingEdgeSnap(null);
    }
  }, [diagnostics.cameraActive, phase]);

  // Auto-unfold when countdown or pre-roll starts so user sees framing & countdown clearly
  useEffect(() => {
    if (phase === 'countdown' || phase === 'preroll') {
      setDockedEdge(null);
    }
  }, [phase]);

  // Persistent hidden frame-keeper <video>: prevents Android WebView & iOS WKWebView from
  // suspending hardware camera frames when PiP is edge-folded or hidden behind Pause & Review.
  useEffect(() => {
    const el = keepAliveVideoRef.current;
    if (!el) return;
    el.setAttribute('webkit-playsinline', 'true');
    if (previewStream && diagnostics.cameraActive) {
      el.srcObject = previewStream;
      el.play().catch(() => {});
    } else {
      el.srcObject = null;
    }
  }, [previewStream, diagnostics.cameraActive]);

  // Attach live camera MediaStream to visible PiP <video>
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.setAttribute('webkit-playsinline', 'true');
    if (previewStream) {
      el.srcObject = previewStream;
      el.play().catch(() => {});
    } else {
      el.srcObject = null;
    }
  }, [previewStream, dockedEdge, diagnostics.cameraActive, phase]);

  const isCameraSessionAlive =
    diagnostics.cameraActive ||
    phase === 'recording' ||
    phase === 'countdown' ||
    phase === 'preroll';

  const shouldRenderVisibleUi = isCameraSessionAlive && phase !== 'reviewing';
  const isRecordingLocked = phase !== 'idle';

  const detectNearestEdge = useCallback(
    (x: number): 'left' | 'right' => {
      if (typeof window === 'undefined') return 'right';
      const vw = window.visualViewport?.width ?? window.innerWidth;
      const centerX = x + dims.width / 2;
      return centerX < vw / 2 ? 'left' : 'right';
    },
    [dims.width]
  );

  const handleCollapseToNearestEdge = () => {
    setDockedEdge(detectNearestEdge(pos.x));
    setPendingEdgeSnap(null);
  };

  const handleCloseClick = () => {
    if (isRecordingLocked) {
      onBlockedClose?.();
      return;
    }
    setDockedEdge(null);
    setPendingEdgeSnap(null);
    onCloseCamera();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: pos.x,
      originY: pos.y,
      moved: false,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const dx = e.clientX - d.startClientX;
    const dy = e.clientY - d.startClientY;
    if (!d.moved && Math.hypot(dx, dy) > 6) {
      d.moved = true;
    }
    if (d.moved) {
      const rawX = d.originX + dx;
      const rawY = d.originY + dy;
      const clamped = clampPosition(rawX, rawY, dims.width, dims.height);
      setPos(clamped);

      const vw = window.visualViewport?.width ?? window.innerWidth;
      const insets = readSafeAreaInsets();
      if (rawX <= insets.left - 8 || e.clientX <= insets.left + EDGE_SNAP_THRESHOLD) {
        setPendingEdgeSnap('left');
      } else if (
        rawX + dims.width >= vw - insets.right + 8 ||
        e.clientX >= vw - insets.right - EDGE_SNAP_THRESHOLD
      ) {
        setPendingEdgeSnap('right');
      } else {
        setPendingEdgeSnap(null);
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setIsDragging(false);

    if (pendingEdgeSnap) {
      setDockedEdge(pendingEdgeSnap);
      setPendingEdgeSnap(null);
    }
  };

  // Vertical drag along screen edge when folded into WeChat-style side tab; tap to unfold
  const handleTabPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    tabDragRef.current = {
      pointerId: e.pointerId,
      startClientY: e.clientY,
      originY: pos.y,
      moved: false,
    };
  };

  const handleTabPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = tabDragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const dy = e.clientY - d.startClientY;
    if (!d.moved && Math.abs(dy) > 8) {
      d.moved = true;
    }
    if (d.moved) {
      const vh = window.visualViewport?.height ?? window.innerHeight;
      const minY = TOP_OFFSET + safeInsets.top;
      const maxY = Math.max(minY, vh - DOCKED_TAB_HEIGHT - 84 - safeInsets.bottom);
      setPos((prev) => ({
        ...prev,
        y: Math.max(minY, Math.min(maxY, d.originY + dy)),
      }));
    }
  };

  const handleTabPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = tabDragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const wasMoved = d.moved;
    tabDragRef.current = null;
    if (!wasMoved) {
      // Unfold smoothly onto the same side edge the user tapped
      const insets = readSafeAreaInsets();
      const vw = window.visualViewport?.width ?? window.innerWidth;
      const unfoldX =
        dockedEdge === 'left'
          ? SAFE_MARGIN + insets.left
          : Math.max(SAFE_MARGIN + insets.left, vw - dims.width - SAFE_MARGIN - insets.right);
      setPos((prev) => clampPosition(unfoldX, prev.y, dims.width, dims.height));
      setDockedEdge(null);
    }
  };

  const meterPercent = Math.max(0, Math.min(100, ((micLevelDb + 60) / 60) * 100));
  const meterBarColor =
    isClipping || micLevelDb > -2.5
      ? 'bg-red-500'
      : micLevelDb > -22
        ? 'bg-emerald-500'
        : 'bg-[#4F6DF5]';

  const nearestEdge = detectNearestEdge(pos.x);

  return (
    <>
      {/* Always-mounted 1x1 off-screen frame-keeper prevents OS camera sleep while folded or reviewing */}
      {isCameraSessionAlive && (
        <video
          ref={keepAliveVideoRef}
          muted
          playsInline
          autoPlay
          aria-hidden="true"
          className="fixed -left-[9999px] top-0 h-px w-px opacity-0 pointer-events-none"
        />
      )}

      {shouldRenderVisibleUi && dockedEdge && (
        /* WeChat-style magnetic side-edge folded handle (tap to unfold, drag vertically along edge) */
        <button
          type="button"
          aria-label="展开镜头小窗"
          title="点击展开镜头小窗，上下拖动可调整位置"
          onPointerDown={handleTabPointerDown}
          onPointerMove={handleTabPointerMove}
          onPointerUp={handleTabPointerUp}
          onPointerCancel={handleTabPointerUp}
          style={{
            top: Math.round(pos.y),
            touchAction: 'none',
            ...(dockedEdge === 'left'
              ? { left: safeInsets.left }
              : { right: safeInsets.right }),
          }}
          className={`fixed z-40 flex flex-col items-center justify-center gap-1 min-h-[60px] w-[42px] bg-[#FDFBF7]/95 dark:bg-[#161B22]/95 border border-stone-900/[0.15] dark:border-white/[0.18] shadow-xl backdrop-blur-md text-stone-800 dark:text-slate-100 select-none no-touch-callout transition-colors ${
            dockedEdge === 'left'
              ? 'rounded-r-2xl border-l-0 pl-0.5 pr-1'
              : 'rounded-l-2xl border-r-0 pl-1 pr-0.5'
          } ${phase === 'recording' ? 'border-red-500/70' : ''}`}
        >
          {phase === 'recording' ? (
            <span className="h-2 w-2 rounded-full bg-red-500 animate-pulse" />
          ) : (
            <Camera className="h-4 w-4 text-[#3B5BDB] dark:text-[#7C96FF]" />
          )}
          <div className="flex items-center text-[10px] font-mono-tabular text-stone-600 dark:text-slate-300 leading-none">
            {dockedEdge === 'left' ? (
              <ChevronRight className="h-3.5 w-3.5" />
            ) : (
              <ChevronLeft className="h-3.5 w-3.5" />
            )}
          </div>
          {phase === 'recording' && (
            <span className="text-[9px] font-mono-tabular font-semibold text-red-600 dark:text-red-400 leading-none">
              {formatTime(activeTakeElapsed)}
            </span>
          )}
        </button>
      )}

      {shouldRenderVisibleUi && !dockedEdge && (
        <div
          role="region"
          aria-label="可拖动前置摄像头悬浮窗"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          style={{
            transform: `translate3d(${Math.round(pos.x)}px, ${Math.round(pos.y)}px, 0)`,
            width: dims.width,
            height: dims.height,
            touchAction: 'none',
          }}
          className={`fixed top-0 left-0 z-40 rounded-xl overflow-hidden bg-[#0B0E13] border shadow-[0_14px_36px_rgba(28,25,23,0.3)] dark:shadow-[0_14px_40px_rgba(0,0,0,0.65)] select-none no-touch-callout ${
            pendingEdgeSnap
              ? 'border-[#3B5BDB] dark:border-[#6382FF] ring-2 ring-[#3B5BDB]/50'
              : phase === 'recording'
                ? 'border-red-500/75'
                : isDragging
                  ? 'border-[#3B5BDB] dark:border-[#6382FF] cursor-grabbing'
                  : 'border-stone-900/25 dark:border-white/[0.2] cursor-grab'
          }`}
        >
          {/* Live Camera Video */}
          <video
            ref={videoRef}
            muted
            playsInline
            autoPlay
            className={`h-full w-full object-cover pointer-events-none ${
              mirrorPreview ? '-scale-x-100' : ''
            }`}
          />

          {/* Top Gradient Scrim + Compact Collapse & Close Controls */}
          <div className="absolute inset-x-0 top-0 bg-gradient-to-b from-black/80 via-black/40 to-transparent px-1.5 pt-1.5 pb-4 flex items-center justify-between gap-1">
            <button
              type="button"
              onClick={handleCollapseToNearestEdge}
              title="贴边折叠小窗"
              aria-label="贴边折叠小窗"
              className="h-7 min-w-[28px] px-1 inline-flex items-center justify-center rounded-md bg-black/55 text-slate-100 hover:bg-black/80 transition-colors"
            >
              {nearestEdge === 'left' ? (
                <ChevronLeft className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
            </button>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onToggleMirror}
                title="切换预览镜像"
                aria-label="切换预览镜像"
                className="h-7 w-7 inline-flex items-center justify-center rounded-md bg-black/55 text-slate-100 hover:bg-black/80 transition-colors"
              >
                <FlipHorizontal2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                title={expanded ? '缩小悬浮窗' : '放大悬浮窗'}
                aria-label={expanded ? '缩小悬浮窗' : '放大悬浮窗'}
                className="h-7 w-7 inline-flex items-center justify-center rounded-md bg-black/55 text-slate-100 hover:bg-black/80 transition-colors"
              >
                {expanded ? (
                  <Minimize2 className="h-3.5 w-3.5" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={handleCloseClick}
                title={isRecordingLocked ? '录制中无法关闭镜头，可点击折叠贴边收起' : '关闭摄像头'}
                aria-label="关闭摄像头"
                className={`h-7 w-7 inline-flex items-center justify-center rounded-md transition-colors ${
                  isRecordingLocked
                    ? 'bg-black/40 text-slate-400/70'
                    : 'bg-black/55 text-slate-100 hover:bg-red-600/85 hover:text-white'
                }`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Live Recording Badge at bottom-left when recording */}
          {phase === 'recording' && (
            <div className="absolute bottom-2 left-1.5 inline-flex items-center gap-1 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-mono-tabular text-white pointer-events-none">
              <span className="h-1.5 w-1.5 rounded-full bg-red-500 animate-pulse" />
              <span>#{activeSegmentNumber}</span>
              <span>{formatTime(activeTakeElapsed, true)}</span>
            </div>
          )}

          {/* Magnetic Edge-Dock Hint while dragging near left/right edge */}
          {pendingEdgeSnap && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/55 backdrop-blur-[1px] pointer-events-none px-2 text-center">
              <span className="rounded-md bg-[#3B5BDB] px-2 py-1 text-[11px] font-semibold text-white shadow">
                松手贴边收起
              </span>
            </div>
          )}

          {/* Countdown Scrim */}
          {phase === 'countdown' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/68 backdrop-blur-[1px] pointer-events-none">
              <span className="text-4xl font-bold font-mono-tabular text-white">
                {countdownValue}
              </span>
              <span className="mt-1 text-[11px] text-slate-200">准备开唱</span>
            </div>
          )}

          {/* Pre-Roll Lead-In Scrim */}
          {phase === 'preroll' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/68 backdrop-blur-[1px] px-2 text-center pointer-events-none">
              <span className="text-2xl font-bold font-mono-tabular text-white">
                {preRollRemainingSec.toFixed(1)}s
              </span>
              <span className="mt-0.5 text-[10px] text-[#9CB0FF]">前奏预听 · 即将续录</span>
            </div>
          )}

          {/* Real-time bottom acoustic headroom bar */}
          {diagnostics.micActive && (
            <div className="absolute bottom-0 inset-x-0 h-1 bg-black/75 pointer-events-none">
              <div
                className={`h-full transition-all duration-75 ${meterBarColor}`}
                style={{ width: `${meterPercent}%` }}
              />
            </div>
          )}
        </div>
      )}
    </>
  );
}
