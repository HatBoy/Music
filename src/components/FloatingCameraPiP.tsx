import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Maximize2,
  Minimize2,
  Move,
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
  phase: RecordingPhase;
  countdownValue: number;
  preRollRemainingSec: number;
  activeTakeElapsed: number;
  activeSegmentNumber: number;
  micLevelDb: number;
  isClipping: boolean;
}

const SAFE_MARGIN = 12;
const TOP_OFFSET = 64;

function getPipDimensions(deviceLayout: DeviceLayoutMode, expanded: boolean) {
  if (deviceLayout === 'phone') {
    return expanded ? { width: 148, height: 196 } : { width: 108, height: 144 };
  }
  return expanded ? { width: 288, height: 172 } : { width: 212, height: 128 };
}

export function FloatingCameraPiP({
  deviceLayout,
  previewStream,
  diagnostics,
  mirrorPreview,
  onToggleMirror,
  phase,
  countdownValue,
  preRollRemainingSec,
  activeTakeElapsed,
  activeSegmentNumber,
  micLevelDb,
  isClipping,
}: FloatingCameraPiPProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [minimized, setMinimized] = useState(false);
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
      x: Math.max(SAFE_MARGIN + insets.left, vw - initDims.width - 16 - insets.right),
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

  const clampPosition = useCallback(
    (x: number, y: number, w: number, h: number) => {
      if (typeof window === 'undefined') return { x, y };
      const insets = readSafeAreaInsets();
      const vw = window.visualViewport?.width ?? window.innerWidth;
      const vh = window.visualViewport?.height ?? window.innerHeight;
      const minX = SAFE_MARGIN + insets.left;
      const maxX = Math.max(minX, vw - w - SAFE_MARGIN - insets.right);
      const minY = TOP_OFFSET - 12 + insets.top;
      const maxY = Math.max(minY, vh - h - SAFE_MARGIN - insets.bottom);
      return {
        x: Math.max(minX, Math.min(maxX, x)),
        y: Math.max(minY, Math.min(maxY, y)),
      };
    },
    []
  );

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

  // Auto-unminimize when recording, countdown, or pre-roll begins
  useEffect(() => {
    if (phase === 'recording' || phase === 'countdown' || phase === 'preroll') {
      setMinimized(false);
    }
  }, [phase]);

  // Attach live camera MediaStream with iOS webkit-playsinline support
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
  }, [previewStream, minimized, diagnostics.cameraActive]);

  // Only render floating PiP when camera is active or a take is underway (and not covered by review overlay)
  const shouldShow =
    (diagnostics.cameraActive ||
      phase === 'recording' ||
      phase === 'countdown' ||
      phase === 'preroll') &&
    phase !== 'reviewing';

  if (!shouldShow) return null;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Ignore pointer starts on interactive buttons inside the PiP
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
      setPos(clampPosition(d.originX + dx, d.originY + dy, dims.width, dims.height));
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setIsDragging(false);
  };

  const meterPercent = Math.max(0, Math.min(100, ((micLevelDb + 60) / 60) * 100));
  const meterBarColor =
    isClipping || micLevelDb > -2.5
      ? 'bg-red-500'
      : micLevelDb > -22
        ? 'bg-emerald-500'
        : 'bg-[#4F6DF5]';

  if (minimized) {
    return (
      <button
        type="button"
        onClick={() => setMinimized(false)}
        style={{ top: TOP_OFFSET + safeInsets.top, right: 16 + safeInsets.right }}
        className="fixed z-40 inline-flex items-center gap-2 rounded-xl bg-[#FDFBF7]/95 dark:bg-[#161B22]/95 border border-stone-900/[0.14] dark:border-white/[0.16] px-3 py-2 text-xs font-medium text-stone-800 dark:text-slate-100 shadow-xl dark:shadow-2xl backdrop-blur-md hover:bg-[#F5F2EB] dark:hover:bg-[#1E2633] transition-colors min-h-[40px] no-touch-callout"
      >
        <Camera className="h-3.5 w-3.5 text-[#3B5BDB] dark:text-[#7C96FF]" />
        <span>展开镜头小窗</span>
        <Eye className="h-3.5 w-3.5 text-stone-500 dark:text-slate-400" />
      </button>
    );
  }

  return (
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
        phase === 'recording'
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

      {/* Subtle Top Gradient Scrim + Controls */}
      <div className="absolute inset-x-0 top-0 bg-gradient-to-b from-black/75 via-black/35 to-transparent px-2 pt-1.5 pb-4 flex items-center justify-between gap-1">
        {phase === 'recording' ? (
          <div className="inline-flex items-center gap-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-mono-tabular text-white">
            <span className="h-1.5 w-1.5 rounded-full bg-red-500 animate-pulse" />
            <span>#{activeSegmentNumber}</span>
            <span>{formatTime(activeTakeElapsed, true)}</span>
          </div>
        ) : (
          <div className="inline-flex items-center gap-1 text-[10px] text-white/80">
            <Move className="h-3 w-3 opacity-80" />
            <span className="hidden sm:inline">可拖动</span>
          </div>
        )}

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleMirror}
            title="切换预览镜像"
            aria-label="切换预览镜像"
            className="h-7 w-7 inline-flex items-center justify-center rounded-md bg-black/55 text-slate-200 hover:bg-black/80 transition-colors"
          >
            <FlipHorizontal2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            title={expanded ? '缩小悬浮窗' : '放大悬浮窗'}
            aria-label={expanded ? '缩小悬浮窗' : '放大悬浮窗'}
            className="h-7 w-7 inline-flex items-center justify-center rounded-md bg-black/55 text-slate-200 hover:bg-black/80 transition-colors"
          >
            {expanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => setMinimized(true)}
            title="收起镜头小窗"
            aria-label="收起镜头小窗"
            className="h-7 w-7 inline-flex items-center justify-center rounded-md bg-black/55 text-slate-200 hover:bg-black/80 transition-colors"
          >
            <EyeOff className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Countdown Scrim */}
      {phase === 'countdown' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/68 backdrop-blur-[1px] pointer-events-none">
          <span className="text-4xl font-bold font-mono-tabular text-white">{countdownValue}</span>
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
  );
}
