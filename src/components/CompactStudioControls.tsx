import React from 'react';
import {
  Camera,
  CameraOff,
  Check,
  Circle,
  Film,
  Pause,
  Piano,
  Play,
  RotateCcw,
  Square,
  Timer,
} from 'lucide-react';
import type { DeviceLayoutMode } from '../hooks/useDeviceLayout';
import type {
  AudioDiagnostics,
  AudioRoutingConfig,
  MetronomeConfig,
  RecordingPhase,
  TakeSegment,
} from '../types/studio';
import { formatTime } from '../utils/format';

interface CompactStudioControlsProps {
  layout: Extract<DeviceLayoutMode, 'phone' | 'tablet-portrait'>;
  diagnostics: AudioDiagnostics;
  config: AudioRoutingConfig;
  onUpdateMetronome: (patch: Partial<MetronomeConfig>) => void;
  onInitDevices: () => Promise<boolean>;
  onStopDevices: () => void;

  pianoOpen: boolean;
  onTogglePiano: () => void;
  onOpenSegments: () => void;

  isPlaying: boolean;
  currentTime: number;
  duration: number;
  waveformPeaks: number[];
  onTogglePlay: () => void;
  onSeek: (sec: number) => void;

  phase: RecordingPhase;
  countdownValue: number;
  preRollRemainingSec: number;
  segments: TakeSegment[];
  pendingReviewSegment: TakeSegment | null;
  onStartOrContinue: () => void;
  onPauseAndReview: () => void;
  onCancelLeadIn: () => void;
  onKeepPending: () => void;
  onKeepAndContinue: () => void;
  onDiscardPending: () => void;
}

export function CompactStudioControls({
  layout,
  diagnostics,
  config,
  onUpdateMetronome,
  onInitDevices,
  onStopDevices,
  pianoOpen,
  onTogglePiano,
  onOpenSegments,
  isPlaying,
  currentTime,
  duration,
  waveformPeaks,
  onTogglePlay,
  onSeek,
  phase,
  countdownValue,
  preRollRemainingSec,
  segments,
  pendingReviewSegment,
  onStartOrContinue,
  onPauseAndReview,
  onCancelLeadIn,
  onKeepPending,
  onKeepAndContinue,
  onDiscardPending,
}: CompactStudioControlsProps) {
  const handleMiniWaveformClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (duration <= 0 || phase === 'recording' || phase === 'preroll') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek(ratio * duration);
  };

  const primaryBtnLabel =
    phase === 'recording'
      ? '暂停回看'
      : phase === 'countdown'
        ? `准备 ${countdownValue}`
        : phase === 'preroll'
          ? `预听 ${preRollRemainingSec.toFixed(1)}s`
          : segments.length === 0
            ? '开启录制'
            : `续录 #${segments.length + 1}`;

  return (
    <>
      {/* PHONE MODE: Ultra-clean 4px Accompaniment Progress Rail + 5-Slot Ergonomic Thumb Bar (No Duplicate Settings) */}
      {layout === 'phone' && (
        <div className="shrink-0 bg-[#FDFBF7]/95 dark:bg-[#161B22]/95 backdrop-blur-md pb-safe pl-safe pr-safe no-touch-callout z-30 transition-colors duration-150">
          {/* Interactive top-edge accompaniment & recorded-segment progress rail */}
          <div
            role="slider"
            aria-label="伴奏进度条"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            aria-valuenow={Math.round(currentTime)}
            tabIndex={0}
            onClick={handleMiniWaveformClick}
            className="relative h-1.5 w-full bg-stone-900/[0.08] dark:bg-white/[0.08] cursor-pointer overflow-hidden"
          >
            {duration > 0 &&
              segments.map((seg) => (
                <div
                  key={seg.id}
                  className="pointer-events-none absolute inset-y-0 bg-emerald-500/45"
                  style={{
                    left: `${(seg.startSec / duration) * 100}%`,
                    width: `${Math.max(1.2, ((seg.endSec - seg.startSec) / duration) * 100)}%`,
                  }}
                />
              ))}
            <div
              className="pointer-events-none absolute inset-y-0 left-0 bg-[#3B5BDB] dark:bg-[#6382FF] transition-[width] duration-75"
              style={{
                width: `${duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0}%`,
              }}
            />
          </div>

          <div className="h-[62px] px-2.5 flex items-center justify-between gap-1.5">
            {/* Left: Play/Pause + Quick Metronome Toggle */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onTogglePlay}
                disabled={duration <= 0 || phase !== 'idle'}
                aria-label={isPlaying ? '暂停伴奏' : '播放伴奏'}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl bg-[#E4DDD0] text-stone-900 dark:bg-[#232B38] dark:text-white active:scale-95 disabled:opacity-40 transition-transform shrink-0"
              >
                {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
              </button>
              <button
                type="button"
                onClick={() => onUpdateMetronome({ enabled: !config.metronome.enabled })}
                title="开关伴奏同步节拍器"
                aria-label="开关伴奏同步节拍器"
                className={`min-h-[44px] min-w-[44px] inline-flex flex-col items-center justify-center rounded-xl border transition-colors shrink-0 ${
                  config.metronome.enabled
                    ? 'bg-[#3B5BDB]/12 border-[#3B5BDB]/45 text-[#2B46B5] dark:bg-[#4F6DF5]/20 dark:border-[#4F6DF5]/50 dark:text-[#9CB0FF]'
                    : 'bg-[#F5F2EB] border-stone-900/[0.1] text-stone-600 dark:bg-[#0E1116] dark:border-white/[0.08] dark:text-slate-400'
                }`}
              >
                <Timer className="h-3.5 w-3.5" />
                <span className="text-[10px] font-mono-tabular leading-none mt-0.5">
                  {config.metronome.bpm}
                </span>
              </button>
            </div>

            {/* Center: Focal Primary Record / Pause-Review CTA */}
            {phase === 'recording' ? (
              <button
                type="button"
                onClick={onPauseAndReview}
                className="flex-1 max-w-[152px] min-h-[46px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-stone-900 text-white dark:bg-slate-100 dark:text-slate-950 px-3 py-2 text-xs font-bold active:scale-95 transition-transform whitespace-nowrap"
              >
                <Square className="h-3.5 w-3.5 fill-current text-red-500 dark:text-red-600" />
                <span>暂停回看</span>
              </button>
            ) : phase === 'countdown' || phase === 'preroll' ? (
              <button
                type="button"
                onClick={onCancelLeadIn}
                className="flex-1 max-w-[152px] min-h-[46px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#E4DDD0] text-stone-900 dark:bg-[#232B38] dark:text-slate-100 px-3 py-2 text-xs font-semibold whitespace-nowrap"
              >
                <span>取消 · {primaryBtnLabel}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onStartOrContinue}
                className="flex-1 max-w-[152px] min-h-[46px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#DC2626] px-3 py-2 text-xs font-bold text-white active:scale-95 transition-transform whitespace-nowrap"
              >
                <Circle className="h-3.5 w-3.5 fill-current" />
                <span>{primaryBtnLabel}</span>
              </button>
            )}

            {/* Right: Vocal Piano + Dedicated Segments Drawer */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onTogglePiano}
                title="呼出人声校音钢琴"
                aria-label="呼出人声校音钢琴"
                className={`min-h-[44px] min-w-[44px] inline-flex flex-col items-center justify-center rounded-xl border transition-colors shrink-0 ${
                  pianoOpen
                    ? 'bg-[#3B5BDB]/12 border-[#3B5BDB]/45 text-[#2B46B5] dark:bg-[#4F6DF5]/20 dark:border-[#4F6DF5]/50 dark:text-[#9CB0FF]'
                    : 'bg-[#F5F2EB] border-stone-900/[0.1] text-stone-700 dark:bg-[#0E1116] dark:border-white/[0.1] dark:text-slate-300'
                }`}
              >
                <Piano className="h-3.5 w-3.5" />
                <span className="text-[10px] leading-none mt-0.5">校音</span>
              </button>

              <button
                type="button"
                onClick={onOpenSegments}
                title="管理已录分段与合并导出"
                aria-label="管理已录分段"
                className={`min-h-[44px] min-w-[44px] inline-flex flex-col items-center justify-center rounded-xl border transition-colors shrink-0 ${
                  segments.length > 0
                    ? 'bg-emerald-600/12 border-emerald-600/35 text-emerald-800 dark:bg-emerald-500/15 dark:border-emerald-500/40 dark:text-emerald-300'
                    : 'bg-[#F5F2EB] border-stone-900/[0.1] text-stone-700 dark:bg-[#0E1116] dark:border-white/[0.1] dark:text-slate-300'
                }`}
              >
                <Film className="h-3.5 w-3.5" />
                <span className="text-[10px] font-mono-tabular leading-none mt-0.5">
                  {segments.length > 0 ? `分段${segments.length}` : '分段'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TABLET PORTRAIT MODE (768px–1023px): Full-Width Score Above + Clean 2-Row Dock Below (No Duplicate Settings) */}
      {layout === 'tablet-portrait' && (
        <div className="shrink-0 border-t border-stone-900/[0.1] dark:border-white/[0.1] bg-[#FDFBF7] dark:bg-[#161B22] pb-safe pl-safe pr-safe no-touch-callout z-30 transition-colors duration-150">
          <div className="px-4 py-2.5 space-y-2">
            {/* Row 1: Audio Track Waveform Scrubber horizontally aligned with Primary Record CTA */}
            <div className="grid grid-cols-[minmax(0,1fr)_180px] items-center gap-3">
              <div
                role="slider"
                aria-label="伴奏进度条"
                aria-valuemin={0}
                aria-valuemax={Math.round(duration)}
                aria-valuenow={Math.round(currentTime)}
                tabIndex={0}
                onClick={handleMiniWaveformClick}
                className="relative h-11 w-full min-w-0 rounded-lg bg-[#EFEBE0] dark:bg-[#0E1116] px-2 py-1.5 flex items-center gap-[2px] cursor-pointer border border-stone-900/[0.08] dark:border-white/[0.08] overflow-hidden"
              >
                {duration > 0 &&
                  segments.map((seg) => (
                    <div
                      key={seg.id}
                      className="pointer-events-none absolute inset-y-0 bg-emerald-500/20 border-x border-emerald-600/45 dark:border-emerald-500/40"
                      style={{
                        left: `${(seg.startSec / duration) * 100}%`,
                        width: `${Math.max(1, ((seg.endSec - seg.startSec) / duration) * 100)}%`,
                      }}
                    />
                  ))}
                {waveformPeaks.map((peak, idx) => {
                  const played =
                    duration > 0 && idx / waveformPeaks.length <= currentTime / duration;
                  return (
                    <div
                      key={idx}
                      className={`flex-1 rounded-full ${
                        played
                          ? 'bg-[#3B5BDB] dark:bg-[#6382FF]'
                          : 'bg-stone-400/55 dark:bg-slate-600/55'
                      }`}
                      style={{ height: `${Math.round(peak * 100)}%` }}
                    />
                  );
                })}
              </div>

              <div className="w-full">
                {phase === 'recording' ? (
                  <button
                    type="button"
                    onClick={onPauseAndReview}
                    className="h-11 w-full inline-flex items-center justify-center gap-2 rounded-lg bg-stone-900 text-white hover:bg-stone-800 dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-white px-3 text-xs font-bold active:scale-[0.99] transition-all whitespace-nowrap"
                  >
                    <Square className="h-3.5 w-3.5 fill-current text-red-500 dark:text-red-600" />
                    <span>暂停并回看此段</span>
                  </button>
                ) : phase === 'countdown' || phase === 'preroll' ? (
                  <button
                    type="button"
                    onClick={onCancelLeadIn}
                    className="h-11 w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#E4DDD0] text-stone-900 hover:bg-[#DBD3C3] dark:bg-[#232B38] dark:text-slate-100 dark:hover:bg-[#2C3647] px-3 text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    <span>取消准备</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onStartOrContinue}
                    className="h-11 w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#DC2626] px-3 text-xs font-bold text-white hover:bg-[#B91C1C] active:scale-[0.99] transition-all whitespace-nowrap"
                  >
                    <Circle className="h-3.5 w-3.5 fill-current" />
                    <span>{segments.length === 0 ? '开启录制' : `继续录制 #${segments.length + 1}`}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Row 2: Utility buttons aligned left; Dedicated Segments & Export aligned 1:1 beneath Record CTA */}
            <div className="grid grid-cols-[minmax(0,1fr)_180px] items-center gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={onTogglePlay}
                  disabled={duration <= 0 || phase !== 'idle'}
                  aria-label={isPlaying ? '暂停伴奏' : '播放伴奏'}
                  className="h-9 w-9 inline-flex items-center justify-center rounded-lg bg-[#E4DDD0] text-stone-900 hover:bg-[#DBD3C3] dark:bg-[#232B38] dark:text-white dark:hover:bg-[#2F394B] disabled:opacity-40 transition-colors shrink-0"
                >
                  {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
                </button>
                <span className="text-xs font-mono-tabular text-stone-700 dark:text-slate-300 whitespace-nowrap mr-1">
                  {formatTime(currentTime)} / {formatTime(duration)}
                </span>

                <button
                  type="button"
                  onClick={() => onUpdateMetronome({ enabled: !config.metronome.enabled })}
                  className={`h-9 inline-flex items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    config.metronome.enabled
                      ? 'bg-[#3B5BDB]/12 border-[#3B5BDB]/45 text-[#2B46B5] dark:bg-[#4F6DF5]/20 dark:border-[#4F6DF5]/50 dark:text-[#9CB0FF]'
                      : 'bg-[#F5F2EB] border-stone-900/[0.1] text-stone-700 hover:text-stone-950 dark:bg-[#0E1116] dark:border-white/[0.08] dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <Timer className="h-3.5 w-3.5 shrink-0" />
                  <span className="font-mono-tabular">
                    节拍 {config.metronome.enabled ? `${config.metronome.bpm}` : '关'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onTogglePiano}
                  className={`h-9 inline-flex items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    pianoOpen
                      ? 'bg-[#3B5BDB]/12 border-[#3B5BDB]/45 text-[#2B46B5] dark:bg-[#4F6DF5]/20 dark:border-[#4F6DF5]/50 dark:text-[#9CB0FF]'
                      : 'bg-[#F5F2EB] border-stone-900/[0.1] text-stone-700 hover:text-stone-950 dark:bg-[#0E1116] dark:border-white/[0.08] dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <Piano className="h-3.5 w-3.5 text-[#3B5BDB] dark:text-[#7C96FF] shrink-0" />
                  <span>校音钢琴</span>
                </button>

                <button
                  type="button"
                  disabled={phase !== 'idle'}
                  onClick={() => (diagnostics.cameraActive ? onStopDevices() : onInitDevices())}
                  className="h-9 inline-flex items-center gap-1.5 rounded-lg bg-[#F5F2EB] border border-stone-900/[0.1] text-stone-700 hover:text-stone-950 dark:bg-[#0E1116] dark:border-white/[0.08] dark:text-slate-300 dark:hover:text-white px-2.5 text-xs font-medium disabled:opacity-40 transition-colors whitespace-nowrap"
                >
                  {diagnostics.cameraActive ? (
                    <>
                      <CameraOff className="h-3.5 w-3.5 text-stone-500 dark:text-slate-400 shrink-0" />
                      <span>关镜头</span>
                    </>
                  ) : (
                    <>
                      <Camera className="h-3.5 w-3.5 text-[#3B5BDB] dark:text-[#7C96FF] shrink-0" />
                      <span>开镜头</span>
                    </>
                  )}
                </button>
              </div>

              <button
                type="button"
                onClick={onOpenSegments}
                className={`h-9 w-full inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                  segments.length > 0
                    ? 'bg-emerald-600/12 border-emerald-600/35 text-emerald-800 hover:bg-emerald-600/20 dark:bg-emerald-500/15 dark:border-emerald-500/40 dark:text-emerald-300 dark:hover:bg-emerald-500/25'
                    : 'bg-[#F5F2EB] border-stone-900/[0.1] text-stone-700 hover:bg-[#ECE7DC] dark:bg-[#0E1116] dark:border-white/[0.1] dark:text-slate-300 dark:hover:bg-[#1D242E]'
                }`}
              >
                <Film className="h-3.5 w-3.5 shrink-0" />
                <span className="font-mono-tabular">
                  {segments.length > 0 ? `已录分段 (${segments.length}) · 导出` : '已录分段 / 导出'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* INSTANT REVIEW SHEET / OVERLAY (Phone & Tablet Portrait) */}
      {phase === 'reviewing' && pendingReviewSegment && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 dark:bg-black/75 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-xl bg-[#FDFBF7] dark:bg-[#161B22] border-t sm:border border-stone-900/[0.1] dark:border-white/[0.12] shadow-2xl overflow-hidden max-h-[90dvh] flex flex-col pb-safe">
            <div className="sm:hidden flex justify-center pt-2.5 pb-1">
              <div className="w-10 h-1 rounded-full bg-stone-300 dark:bg-slate-600" />
            </div>
            <div className="px-4 py-3 border-b border-stone-900/[0.08] dark:border-white/[0.08] flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-stone-900 dark:text-white">
                  即时回看 · 分段 {pendingReviewSegment.index}
                </h3>
                <p className="text-[11px] font-mono-tabular text-stone-500 dark:text-slate-400">
                  伴奏 {formatTime(pendingReviewSegment.startSec)} –{' '}
                  {formatTime(pendingReviewSegment.endSec)} · 第 {pendingReviewSegment.pdfPage} 页
                </p>
              </div>
              <span className="text-xs font-mono-tabular text-stone-500 dark:text-slate-400">
                {pendingReviewSegment.durationSec.toFixed(1)}s
              </span>
            </div>

            <div className="p-4 space-y-3 overflow-y-auto">
              <div className="overflow-hidden rounded-lg bg-black border border-stone-900/[0.12] dark:border-white/[0.1]">
                <video
                  key={pendingReviewSegment.id}
                  ref={(el) => {
                    if (el) el.setAttribute('webkit-playsinline', 'true');
                  }}
                  src={pendingReviewSegment.url}
                  controls
                  autoPlay
                  playsInline
                  className="aspect-video w-full object-contain bg-black"
                />
              </div>

              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={onKeepAndContinue}
                  className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 active:scale-[0.99] transition-all"
                >
                  <Check className="h-4 w-4" />
                  <span>满意，保留并继续录下一段</span>
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={onKeepPending}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#E4DDD0] text-stone-900 hover:bg-[#DBD3C3] dark:bg-[#232B38] dark:text-slate-100 dark:hover:bg-[#2F394B] px-3 py-2 text-xs font-semibold"
                  >
                    <Film className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>仅保留（暂不续录）</span>
                  </button>
                  <button
                    type="button"
                    onClick={onDiscardPending}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-600/35 bg-red-500/10 text-red-700 hover:bg-red-500/18 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-300 dark:hover:bg-red-500/20 px-3 py-2 text-xs font-semibold"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>不满意，删重录</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
