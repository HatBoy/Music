import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Film,
  ImagePlus,
  Loader2,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  X,
} from 'lucide-react';
import type { TakeSegment } from '../types/studio';
import { formatFileSize, formatTime } from '../utils/format';
import {
  primeMobileAudioPlayback,
  saveVideoToDeviceAlbum,
} from '../utils/mobilePlatform';
import { cleanupNativeTempFiles, isNativeApp } from '../utils/nativeBridge';
import {
  stitchTakeSegments,
  type StitchedVideoResult,
  type StitchProgress,
} from '../utils/videoStitcher';

interface ExportStitchModalProps {
  isOpen: boolean;
  initialMode: 'preview' | 'export';
  initialSegmentId?: string;
  pieceTitle: string;
  segments: TakeSegment[];
  onClose: () => void;
}

export function ExportStitchModal({
  isOpen,
  initialMode,
  initialSegmentId,
  pieceTitle,
  segments,
  onClose,
}: ExportStitchModalProps) {
  const [mode, setMode] = useState<'preview' | 'export'>(initialMode);
  const [activeSegIdx, setActiveSegIdx] = useState(0);
  const [autoAdvance, setAutoAdvance] = useState(true);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);

  const [isStitching, setIsStitching] = useState(false);
  const [stitchProgress, setStitchProgress] = useState<StitchProgress | null>(null);
  const [stitchedResult, setStitchedResult] = useState<StitchedVideoResult | null>(null);
  const [stitchError, setStitchError] = useState<string | null>(null);
  const [isSavingAlbum, setIsSavingAlbum] = useState(false);
  const [saveHint, setSaveHint] = useState<string | null>(null);

  const stitchRunIdRef = useRef(0);

  // Sync mode & initial segment when modal opens
  useEffect(() => {
    if (!isOpen) return;
    setMode(initialMode);
    setStitchError(null);
    setSaveHint(null);
    if (initialSegmentId) {
      const idx = segments.findIndex((s) => s.id === initialSegmentId);
      setActiveSegIdx(idx >= 0 ? idx : 0);
    } else {
      setActiveSegIdx(0);
    }
  }, [isOpen, initialMode, initialSegmentId, segments]);

  const releaseStitchedResource = useCallback((res: StitchedVideoResult | null) => {
    if (!res) return;
    if (res.url.startsWith('blob:')) {
      URL.revokeObjectURL(res.url);
    }
    if (res.nativeFilePath) {
      void cleanupNativeTempFiles([res.nativeFilePath]);
    }
  }, []);

  // Release stitched blob URL or native cache file when replaced or modal unmounts
  useEffect(() => {
    return () => {
      releaseStitchedResource(stitchedResult);
    };
  }, [stitchedResult, releaseStitchedResource]);

  // Reset cached stitched result if segments list changes
  useEffect(() => {
    if (stitchedResult) {
      releaseStitchedResource(stitchedResult);
      setStitchedResult(null);
      setStitchProgress(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [segments]);

  const startStitch = useCallback(async () => {
    if (segments.length === 0 || isStitching) return;

    // Synchronously unlock AudioContext inside user gesture when triggered via tap (critical for iOS Safari)
    primeMobileAudioPlayback('playback');
    let gestureAudioCtx: AudioContext | null = null;
    if (segments.length > 1) {
      try {
        const AudioCtxCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        gestureAudioCtx = new AudioCtxCtor();
        if (gestureAudioCtx.state !== 'running') {
          await gestureAudioCtx.resume().catch(() => {});
        }
      } catch {
        gestureAudioCtx = null;
      }
    }

    const runId = ++stitchRunIdRef.current;
    setIsStitching(true);
    setStitchError(null);
    setSaveHint(null);

    try {
      const res = await stitchTakeSegments(
        segments,
        (prog) => {
          if (stitchRunIdRef.current === runId) {
            setStitchProgress(prog);
          }
        },
        gestureAudioCtx
      );

      if (stitchRunIdRef.current === runId) {
        setStitchedResult(res);
      } else {
        releaseStitchedResource(res);
      }
    } catch (err) {
      if (stitchRunIdRef.current === runId) {
        setStitchError(
          err instanceof Error ? err.message : '合并视频失败，请尝试重新合并或逐段保存。'
        );
      }
    } finally {
      if (gestureAudioCtx) {
        gestureAudioCtx.close().catch(() => {});
      }
      if (stitchRunIdRef.current === runId) {
        setIsStitching(false);
      }
    }
  }, [segments, isStitching]);

  // Auto-trigger stitch when opened directly in export mode (and clean up runId on close)
  useEffect(() => {
    if (!isOpen) {
      stitchRunIdRef.current += 1;
      setIsStitching(false);
      return;
    }
    if (mode === 'export' && segments.length > 0 && !stitchedResult && !isStitching && !stitchError) {
      startStitch();
    }
  }, [isOpen, mode, segments.length, stitchedResult, isStitching, stitchError, startStitch]);

  if (!isOpen || segments.length === 0) return null;

  const currentSegment = segments[Math.min(activeSegIdx, segments.length - 1)];
  const totalDuration = segments.reduce((sum, s) => sum + s.durationSec, 0);

  const handleSegmentEnded = () => {
    if (autoAdvance && activeSegIdx < segments.length - 1) {
      setActiveSegIdx((i) => i + 1);
    }
  };

  const triggerDownload = (url: string, filename: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const safeFileBase = (pieceTitle || '录唱视频')
    .replace(/[\\/:*?"<>|]/g, '_')
    .slice(0, 40);

  const handleSaveToAlbum = async (opts: {
    blob?: Blob | null;
    nativeFilePath?: string;
    url: string;
    ext: string;
    rawMime: string;
  }) => {
    setIsSavingAlbum(true);
    setSaveHint(null);
    try {
      const outcome = await saveVideoToDeviceAlbum({
        blob: opts.blob ?? undefined,
        nativeFilePath: opts.nativeFilePath,
        url: opts.url,
        filename: `${safeFileBase}_完整版.${opts.ext}`,
        title: safeFileBase,
        rawMimeType: opts.rawMime,
      });
      setSaveHint(outcome.message);
    } finally {
      setIsSavingAlbum(false);
    }
  };

  const handleSwitchToExport = () => {
    setMode('export');
    if (!stitchedResult && !isStitching) {
      // Trigger inside click gesture so iOS Safari permits offscreen audio decode!
      startStitch();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 dark:bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl rounded-t-2xl sm:rounded-xl bg-[#FDFBF7] dark:bg-[#161B22] border-t sm:border border-stone-900/[0.12] dark:border-white/[0.1] shadow-2xl overflow-hidden flex flex-col max-h-[92dvh] pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden flex justify-center pt-2.5 pb-0.5">
          <div className="w-10 h-1 rounded-full bg-stone-300 dark:bg-slate-600" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-stone-900/[0.08] dark:border-white/[0.08]">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-stone-900 dark:text-white truncate">
              {mode === 'preview' ? '全曲分段连播预览' : '合并导出完整视频'}
            </h2>
            <p className="text-xs text-stone-500 dark:text-slate-400 mt-0.5 font-mono-tabular">
              共 {segments.length} 个已确认分段 · 合计 {formatTime(totalDuration)}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex rounded-lg bg-[#ECE7DC] dark:bg-[#0E1116] p-0.5 border border-stone-900/[0.08] dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => setMode('preview')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  mode === 'preview'
                    ? 'bg-[#FDFBF7] text-stone-900 shadow-xs dark:bg-[#232B38] dark:text-white dark:shadow-none'
                    : 'text-stone-600 hover:text-stone-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                连播预览
              </button>
              <button
                type="button"
                onClick={handleSwitchToExport}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  mode === 'export'
                    ? 'bg-[#3B5BDB] dark:bg-[#4F6DF5] text-white'
                    : 'text-stone-600 hover:text-stone-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                合并导出
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭导出窗口"
              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-stone-500 dark:text-slate-400 hover:bg-stone-900/[0.06] dark:hover:bg-white/[0.06] hover:text-stone-900 dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {mode === 'preview' ? (
            <>
              <div className="relative overflow-hidden rounded-lg bg-black border border-stone-900/[0.14] dark:border-white/[0.08]">
                <video
                  ref={previewVideoRef}
                  key={currentSegment.id}
                  src={currentSegment.url}
                  controls
                  autoPlay
                  playsInline
                  onEnded={handleSegmentEnded}
                  className={`aspect-video w-full object-contain bg-black ${
                    currentSegment.needsMirrorDisplay ? '-scale-x-100' : ''
                  }`}
                />
                <div className="pointer-events-none absolute top-3 left-3 rounded-md bg-black/70 px-2.5 py-1 text-xs font-mono-tabular text-slate-100">
                  正在播放：分段 {activeSegIdx + 1} / {segments.length} ·{' '}
                  {formatTime(currentSegment.startSec)} – {formatTime(currentSegment.endSec)}
                </div>
              </div>

              {/* Segment Jumper Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={activeSegIdx <= 0}
                    onClick={() => setActiveSegIdx((i) => Math.max(0, i - 1))}
                    className="min-h-[38px] inline-flex items-center gap-1 rounded-lg bg-[#E4DDD0] dark:bg-[#232B38] px-3 py-1.5 text-xs text-stone-800 dark:text-slate-200 hover:bg-[#DBD3C3] dark:hover:bg-[#2F394B] disabled:opacity-35"
                  >
                    <SkipBack className="h-3.5 w-3.5" />
                    <span>上一段</span>
                  </button>
                  <button
                    type="button"
                    disabled={activeSegIdx >= segments.length - 1}
                    onClick={() => setActiveSegIdx((i) => Math.min(segments.length - 1, i + 1))}
                    className="min-h-[38px] inline-flex items-center gap-1 rounded-lg bg-[#E4DDD0] dark:bg-[#232B38] px-3 py-1.5 text-xs text-stone-800 dark:text-slate-200 hover:bg-[#DBD3C3] dark:hover:bg-[#2F394B] disabled:opacity-35"
                  >
                    <span>下一段</span>
                    <SkipForward className="h-3.5 w-3.5" />
                  </button>
                  <label className="ml-2 inline-flex items-center gap-1.5 text-xs text-stone-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoAdvance}
                      onChange={(e) => setAutoAdvance(e.target.checked)}
                      className="accent-[#3B5BDB] dark:accent-[#4F6DF5]"
                    />
                    <span>自动顺序连播</span>
                  </label>
                </div>

                <button
                  type="button"
                  onClick={handleSwitchToExport}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-[#3B5BDB] dark:bg-[#4F6DF5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#324EC2] dark:hover:bg-[#3F5DE5]"
                >
                  <Film className="h-3.5 w-3.5" />
                  <span>确认无误，合并导出</span>
                </button>
              </div>

              {/* Segment Quick List */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                {segments.map((seg, idx) => (
                  <button
                    key={seg.id}
                    type="button"
                    onClick={() => setActiveSegIdx(idx)}
                    className={`flex items-center justify-between rounded-lg px-3 py-2 text-left border transition-colors ${
                      idx === activeSegIdx
                        ? 'bg-[#3B5BDB]/12 border-[#3B5BDB]/45 text-[#2B46B5] dark:bg-[#4F6DF5]/15 dark:border-[#4F6DF5]/50 dark:text-white'
                        : 'bg-[#F5F2EB] border-stone-900/[0.08] text-stone-700 hover:border-stone-900/[0.18] dark:bg-[#0E1116] dark:border-white/[0.06] dark:text-slate-300 dark:hover:border-white/[0.15]'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-medium">分段 {idx + 1}</div>
                      <div className="text-[11px] font-mono-tabular text-stone-500 dark:text-slate-400">
                        {seg.durationSec.toFixed(1)}s
                      </div>
                    </div>
                    <Play className="h-3.5 w-3.5 text-stone-500 dark:text-slate-400" />
                  </button>
                ))}
              </div>
            </>
          ) : (
            /* Export & Stitch Mode */
            <div className="space-y-4">
              {isStitching && (
                <div className="rounded-lg bg-[#F5F2EB] dark:bg-[#0E1116] border border-stone-900/[0.08] dark:border-white/[0.08] p-6 text-center space-y-4">
                  <Loader2 className="h-8 w-8 animate-spin text-[#3B5BDB] dark:text-[#4F6DF5] mx-auto" />
                  <div className="space-y-1">
                    <div className="text-sm font-semibold text-stone-900 dark:text-white">
                      {stitchProgress?.stageLabel || '正在准备无缝合并视频分段...'}
                    </div>
                    <p className="text-xs text-stone-500 dark:text-slate-400">
                      本机正在按序重封装视频与音频时间戳，无需上传服务器，请勿锁屏或关闭窗口
                    </p>
                  </div>
                  <div className="w-full max-w-md mx-auto space-y-1.5">
                    <div className="h-2 w-full rounded-full bg-stone-900/[0.1] dark:bg-white/[0.08] overflow-hidden">
                      <div
                        className="h-full bg-[#3B5BDB] dark:bg-[#4F6DF5] transition-all duration-200"
                        style={{ width: `${stitchProgress?.percent ?? 8}%` }}
                      />
                    </div>
                    <div className="text-xs font-mono-tabular text-stone-500 dark:text-slate-400">
                      {stitchProgress?.percent ?? 0}%
                    </div>
                  </div>
                </div>
              )}

              {stitchError && !isStitching && (
                <div className="rounded-lg bg-red-500/10 border border-red-500/30 p-4 space-y-3">
                  <p className="text-xs text-red-700 dark:text-red-200 leading-relaxed">{stitchError}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => startStitch()}
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg bg-[#3B5BDB] dark:bg-[#4F6DF5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#324EC2] dark:hover:bg-[#3F5DE5]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>点击开始合并视频</span>
                    </button>
                    {segments.map((seg, idx) => (
                      <button
                        key={seg.id}
                        type="button"
                        onClick={() =>
                          handleSaveToAlbum({
                            blob: seg.blob,
                            url: seg.url,
                            ext: seg.mimeType.includes('mp4') ? 'mp4' : 'webm',
                            rawMime: seg.mimeType,
                          })
                        }
                        className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg bg-[#E4DDD0] dark:bg-[#232B38] px-3 py-1.5 text-xs text-stone-800 dark:text-slate-200 hover:bg-[#DBD3C3] dark:hover:bg-[#2F394B]"
                      >
                        <ImagePlus className="h-3.5 w-3.5" />
                        <span>单独保存分段 {idx + 1}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {stitchedResult && !isStitching && (
                <div className="space-y-4">
                  <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 text-sm font-medium">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>
                      {stitchedResult.usedNativeEngine
                        ? '原生无损合并已完成，可直接试看或一键存入系统相册'
                        : '完整视频已生成，可直接试看或存入相册'}
                    </span>
                  </div>

                  <div className="overflow-hidden rounded-lg bg-black border border-stone-900/[0.14] dark:border-white/[0.1]">
                    <video
                      ref={(el) => {
                        if (el) el.setAttribute('webkit-playsinline', 'true');
                      }}
                      src={stitchedResult.url}
                      controls
                      playsInline
                      className="aspect-video w-full object-contain bg-black"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="text-xs text-stone-500 dark:text-slate-400 font-mono-tabular">
                      格式 {stitchedResult.extension.toUpperCase()} · 大小{' '}
                      {formatFileSize(stitchedResult.sizeBytes)} · 时长{' '}
                      {formatTime(stitchedResult.totalDurationSec)}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {!isNativeApp() && (
                        <button
                          type="button"
                          onClick={() => {
                            triggerDownload(
                              stitchedResult.url,
                              `${safeFileBase}_完整版.${stitchedResult.extension}`
                            );
                            setSaveHint('视频文件已开始下载到本地。');
                          }}
                          className="min-h-[44px] inline-flex items-center gap-1.5 rounded-lg bg-[#E4DDD0] dark:bg-[#232B38] px-4 py-2.5 text-xs sm:text-sm font-medium text-stone-900 dark:text-slate-100 hover:bg-[#DBD3C3] dark:hover:bg-[#2F394B] transition-colors whitespace-nowrap"
                        >
                          <Download className="h-4 w-4" />
                          <span>下载文件</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isSavingAlbum}
                        onClick={() =>
                          handleSaveToAlbum({
                            blob: stitchedResult.blob,
                            nativeFilePath: stitchedResult.nativeFilePath,
                            url: stitchedResult.url,
                            ext: stitchedResult.extension,
                            rawMime: stitchedResult.mimeType,
                          })
                        }
                        className="min-h-[44px] inline-flex items-center gap-2 rounded-lg bg-[#3B5BDB] dark:bg-[#4F6DF5] px-5 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-[#324EC2] dark:hover:bg-[#3F5DE5] disabled:opacity-50 transition-colors whitespace-nowrap"
                      >
                        {isSavingAlbum ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <ImagePlus className="h-4 w-4" />
                        )}
                        <span>{isNativeApp() ? '一键保存到相册' : '保存到相册'}</span>
                      </button>
                    </div>
                  </div>

                  {saveHint && (
                    <p className="text-xs text-stone-700 dark:text-slate-300 bg-[#F5F2EB] dark:bg-[#0E1116] border border-stone-900/[0.08] dark:border-white/[0.08] rounded-lg px-3.5 py-2.5 leading-relaxed">
                      {saveHint}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
