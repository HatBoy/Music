import React from 'react';
import {
  Camera,
  CameraOff,
  Check,
  Circle,
  Download,
  Film,
  Pause,
  Piano,
  Play,
  RotateCcw,
  Square,
  Timer,
  Trash2,
} from 'lucide-react';
import type {
  AcousticMode,
  AudioDiagnostics,
  AudioRoutingConfig,
  LoopRange,
  MetronomeConfig,
  RecordingPhase,
  TakeSegment,
} from '../types/studio';
import { formatTime } from '../utils/format';
import type { SettingsTabId } from './SettingsModal';

export interface CameraMonitorPanelProps {
  diagnostics: AudioDiagnostics;
  config: AudioRoutingConfig;
  onUpdateMetronome: (patch: Partial<MetronomeConfig>) => void;
  currentBeatIndex: number;
  onInitDevices: () => Promise<boolean>;
  onStopDevices: () => void;

  // Piano drawer & Settings modal triggers
  pianoOpen: boolean;
  onTogglePiano: () => void;
  onOpenSettings: (tab?: SettingsTabId) => void;

  // Accompaniment playback
  audioName: string;
  isPlaying: boolean;
  isDecodingAudio: boolean;
  currentTime: number;
  duration: number;
  waveformPeaks: number[];
  onTogglePlay: () => void;
  onSeek: (sec: number) => void;
  loopRange: LoopRange;

  // Live acoustic meter
  micLevelDb: number;
  isClipping: boolean;

  // Segmented recording state machine
  phase: RecordingPhase;
  countdownValue: number;
  preRollRemainingSec: number;
  activeTakeElapsed: number;
  segments: TakeSegment[];
  pendingReviewSegment: TakeSegment | null;
  onStartOrContinue: () => void;
  onPauseAndReview: () => void;
  onCancelLeadIn: () => void;
  onKeepPending: () => void;
  onKeepAndContinue: () => void;
  onDiscardPending: () => void;
  onDeleteSegmentsFrom: (index: number) => void;
  onClearAllSegments: () => void;
  onOpenExportModal: (initialMode: 'preview' | 'export', previewSegmentId?: string) => void;
}

const ACOUSTIC_MODE_LABELS: Record<AcousticMode, string> = {
  speaker_natural: '外放自然直录',
  speaker_blend: '外放 + 微补',
  headphone_mix: '耳机 / 骨传导',
};

export function CameraMonitorPanel({
  diagnostics,
  config,
  onUpdateMetronome,
  currentBeatIndex,
  onInitDevices,
  onStopDevices,
  pianoOpen,
  onTogglePiano,
  onOpenSettings,
  audioName,
  isPlaying,
  isDecodingAudio,
  currentTime,
  duration,
  waveformPeaks,
  onTogglePlay,
  onSeek,
  loopRange,
  micLevelDb,
  isClipping,
  phase,
  countdownValue,
  preRollRemainingSec,
  activeTakeElapsed,
  segments,
  pendingReviewSegment,
  onStartOrContinue,
  onPauseAndReview,
  onCancelLeadIn,
  onKeepPending,
  onKeepAndContinue,
  onDiscardPending,
  onDeleteSegmentsFrom,
  onClearAllSegments,
  onOpenExportModal,
}: CameraMonitorPanelProps) {
  // Acoustic meter calculations (-60dB .. 0dB -> 0..100%)
  const meterPercent = Math.max(0, Math.min(100, ((micLevelDb + 60) / 60) * 100));
  const meterLabel = !diagnostics.micActive
    ? '未开启麦克风'
    : isClipping || micLevelDb > -2.5
      ? '音量过载，请调低外放或略远离设备'
      : micLevelDb > -22
        ? '声场动态理想'
        : micLevelDb > -45
          ? '拾音偏轻'
          : '环境安静';

  const meterBarColor =
    isClipping || micLevelDb > -2.5
      ? 'bg-red-500'
      : micLevelDb > -22
        ? 'bg-emerald-500'
        : 'bg-[#3B5BDB] dark:bg-[#4F6DF5]';

  const totalApprovedDuration = segments.reduce((sum, s) => sum + s.durationSec, 0);
  const lastApprovedEnd = segments.length > 0 ? segments[segments.length - 1].endSec : 0;

  const handleWaveformClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (duration <= 0 || phase === 'recording' || phase === 'preroll') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek(ratio * duration);
  };

  const metro = config.metronome;
  const hasCustomAccompaniment =
    config.playbackRate !== 1 || (loopRange.aSec !== null && loopRange.bSec !== null);

  return (
    <aside className="flex flex-col h-full min-h-0 bg-[#FDFBF7] dark:bg-[#161B22] overflow-y-auto pb-safe pr-safe transition-colors duration-150">
      {/* 1. Camera Toggle, Settings Entry & Live Acoustic Headroom */}
      <div className="p-4 border-b border-stone-900/[0.08] dark:border-white/[0.08] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-stone-800 dark:text-slate-200">
              悬浮镜头与声场监测
            </div>
            <div className="text-[11px] text-stone-500 dark:text-slate-400 mt-0.5 truncate">
              {diagnostics.cameraActive
                ? '画面已悬浮，可自由拖动至任意位置'
                : '开启后悬浮于右上角，不遮挡乐谱'}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {diagnostics.cameraActive ? (
              <button
                type="button"
                disabled={phase !== 'idle'}
                onClick={onStopDevices}
                className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg bg-[#F5F2EB] dark:bg-[#0E1116] border border-stone-900/[0.1] dark:border-white/[0.1] px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:text-red-600 dark:text-slate-300 dark:hover:text-red-400 disabled:opacity-40 transition-colors whitespace-nowrap"
              >
                <CameraOff className="h-3.5 w-3.5" />
                <span>关镜头</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onInitDevices()}
                className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg bg-[#E4DDD0] hover:bg-[#DBD3C3] text-stone-900 dark:bg-[#232B38] dark:text-white dark:hover:bg-[#2F394B] px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <Camera className="h-3.5 w-3.5 text-[#3B5BDB] dark:text-[#7C96FF]" />
                <span>开镜头</span>
              </button>
            )}
          </div>
        </div>

        {diagnostics.errorMessage && (
          <p className="text-xs text-red-600 dark:text-red-400 leading-relaxed">
            {diagnostics.errorMessage}
          </p>
        )}

        {/* Real-time Acoustic Headroom Meter */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-stone-500 dark:text-slate-400">
              实时拾音 ·{' '}
              <span
                className={
                  isClipping || micLevelDb > -2.5
                    ? 'text-red-600 dark:text-red-400 font-medium'
                    : micLevelDb > -22 && diagnostics.micActive
                      ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                      : 'text-stone-700 dark:text-slate-300'
                }
              >
                {meterLabel}
              </span>
            </span>
            <span className="font-mono-tabular text-stone-500 dark:text-slate-400">
              {diagnostics.micActive ? `${Math.round(micLevelDb)} dB` : '-- dB'}
            </span>
          </div>
          <div className="relative h-2 w-full overflow-hidden rounded-full bg-[#E5DFD3] dark:bg-[#0B0E13]">
            <div
              className="absolute inset-y-0 bg-stone-900/[0.06] dark:bg-white/[0.06] pointer-events-none"
              style={{ left: '66%', width: '28%' }}
            />
            <div
              className={`h-full rounded-full transition-all duration-75 ${meterBarColor}`}
              style={{ width: `${diagnostics.micActive ? meterPercent : 0}%` }}
            />
          </div>
          <button
            type="button"
            onClick={() => onOpenSettings('acoustic')}
            className="w-full text-left flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-stone-500 hover:text-stone-800 dark:text-slate-500 dark:hover:text-slate-300 transition-colors"
          >
            <span>{ACOUSTIC_MODE_LABELS[config.mode]}</span>
            <span aria-hidden="true">·</span>
            <span>
              {diagnostics.micActive
                ? diagnostics.echoCancellation === false
                  ? '回声消除已关闭'
                  : '系统回声消除开启'
                : '待初始化声卡'}
            </span>
            {diagnostics.sampleRate && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">
                  {(diagnostics.sampleRate / 1000).toFixed(1)} kHz
                </span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* 2. Instant Pause & Review Panel OR Primary Record Controls + Quick Utilities */}
      {phase === 'reviewing' && pendingReviewSegment ? (
        <div className="p-4 border-b border-stone-900/[0.08] dark:border-white/[0.08] bg-[#F5F2EB] dark:bg-[#1A202B] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-stone-900 dark:text-white">
              即时回看 · 分段 {pendingReviewSegment.index}
            </h3>
            <span className="text-xs font-mono-tabular text-stone-500 dark:text-slate-400">
              {formatTime(pendingReviewSegment.startSec)} – {formatTime(pendingReviewSegment.endSec)} · 第 {pendingReviewSegment.pdfPage} 页
            </span>
          </div>

          <div className="overflow-hidden rounded-lg bg-black border border-stone-900/[0.14] dark:border-white/[0.1]">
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

          <p className="text-xs text-stone-600 dark:text-slate-400 leading-relaxed">
            试听音准与伴奏比例：满意即可保留并从断点续录，不满意将自动把伴奏和乐谱退回本段起点重录。
          </p>

          <div className="grid grid-cols-1 gap-2">
            <button
              type="button"
              onClick={onKeepAndContinue}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 active:scale-[0.99] transition-all whitespace-nowrap"
            >
              <Check className="h-4 w-4 shrink-0" />
              <span>满意，保留并继续录下一段</span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onKeepPending}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#E4DDD0] hover:bg-[#DBD3C3] text-stone-900 dark:bg-[#252D3B] dark:text-slate-100 dark:hover:bg-[#2F394B] px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>仅保留（结束本轮）</span>
              </button>

              <button
                type="button"
                onClick={onDiscardPending}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-600/35 bg-red-500/10 text-red-700 hover:bg-red-500/18 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-300 dark:hover:bg-red-500/20 px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>不满意，删重录</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="p-4 border-b border-stone-900/[0.08] dark:border-white/[0.08] space-y-2.5">
          {phase === 'idle' && (
            <button
              type="button"
              onClick={onStartOrContinue}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2.5 rounded-lg bg-[#DC2626] px-4 py-3 text-sm font-semibold text-white hover:bg-[#B91C1C] active:scale-[0.99] transition-all whitespace-nowrap"
            >
              <Circle className="h-4 w-4 fill-current shrink-0" />
              <span>
                {segments.length === 0
                  ? '开启录制'
                  : `从 ${formatTime(lastApprovedEnd)} 继续录制分段 ${segments.length + 1}`}
              </span>
            </button>
          )}

          {phase === 'recording' && (
            <button
              type="button"
              onClick={onPauseAndReview}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2.5 rounded-lg bg-stone-900 text-white hover:bg-stone-800 dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-white px-4 py-3 text-sm font-semibold active:scale-[0.99] transition-all whitespace-nowrap"
            >
              <Square className="h-4 w-4 fill-current text-red-500 dark:text-red-600 shrink-0" />
              <span>暂停并立即回看 · {formatTime(activeTakeElapsed, true)}</span>
            </button>
          )}

          {(phase === 'countdown' || phase === 'preroll') && (
            <button
              type="button"
              onClick={onCancelLeadIn}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#E4DDD0] text-stone-900 hover:bg-[#DBD3C3] dark:bg-[#232B38] dark:text-slate-200 dark:hover:bg-[#2C3647] px-4 py-3 text-sm font-semibold transition-colors whitespace-nowrap"
            >
              <span>
                {phase === 'countdown'
                  ? `取消倒计时 (${countdownValue})`
                  : `取消前奏预听 (${preRollRemainingSec.toFixed(1)}s)`}
              </span>
            </button>
          )}

          {/* Quick Rehearsal Utilities: Piano Drawer + Metronome Toggle */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onTogglePiano}
              className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                pianoOpen
                  ? 'bg-[#3B5BDB]/12 border-[#3B5BDB]/45 text-[#2B46B5] dark:bg-[#4F6DF5]/20 dark:border-[#4F6DF5]/50 dark:text-[#9CB0FF]'
                  : 'bg-[#F5F2EB] border-stone-900/[0.1] text-stone-800 hover:border-stone-900/[0.2] hover:text-stone-950 dark:bg-[#0E1116] dark:border-white/[0.1] dark:text-slate-200 dark:hover:border-white/[0.2] dark:hover:text-white'
              }`}
            >
              <Piano className="h-3.5 w-3.5 text-[#3B5BDB] dark:text-[#7C96FF] shrink-0" />
              <span>{pianoOpen ? '收起校音钢琴' : '校音钢琴'}</span>
            </button>

            <button
              type="button"
              onClick={() => onUpdateMetronome({ enabled: !metro.enabled })}
              className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                metro.enabled
                  ? 'bg-[#3B5BDB]/12 border-[#3B5BDB]/45 text-[#2B46B5] dark:bg-[#4F6DF5]/20 dark:border-[#4F6DF5]/50 dark:text-[#9CB0FF]'
                  : 'bg-[#F5F2EB] border-stone-900/[0.1] text-stone-800 hover:border-stone-900/[0.2] hover:text-stone-950 dark:bg-[#0E1116] dark:border-white/[0.1] dark:text-slate-200 dark:hover:border-white/[0.2] dark:hover:text-white'
              }`}
            >
              <Timer className="h-3.5 w-3.5 shrink-0" />
              <span className="font-mono-tabular">
                节拍 {metro.enabled ? `${metro.bpm}` : '关'}
              </span>
              {metro.enabled && currentBeatIndex >= 0 && (
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 rounded-full ${
                    currentBeatIndex === 0
                      ? 'bg-amber-500 dark:bg-amber-400'
                      : 'bg-[#3B5BDB] dark:bg-[#7C96FF]'
                  }`}
                />
              )}
            </button>
          </div>
        </div>
      )}

      {/* 3. Accompaniment Waveform & Practice Transport */}
      <div className="p-4 border-b border-stone-900/[0.08] dark:border-white/[0.08] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-stone-800 dark:text-slate-200 truncate">
            {audioName || '未载入伴奏音频'}
          </span>
          <span className="text-xs font-mono-tabular text-stone-500 dark:text-slate-400 whitespace-nowrap shrink-0">
            {formatTime(currentTime)} / {formatTime(duration)}
          </span>
        </div>

        {/* Clickable Waveform Scrubber */}
        <div
          role="slider"
          aria-label="伴奏进度条"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          onClick={handleWaveformClick}
          className="relative h-11 w-full rounded-md bg-[#EFEBE0] dark:bg-[#0E1116] px-1.5 py-1.5 flex items-center gap-[2px] cursor-pointer select-none border border-stone-900/[0.08] dark:border-white/[0.06] overflow-hidden"
        >
          {duration > 0 &&
            segments.map((seg) => {
              const leftPct = (seg.startSec / duration) * 100;
              const widthPct = Math.max(0.8, ((seg.endSec - seg.startSec) / duration) * 100);
              return (
                <div
                  key={seg.id}
                  className="pointer-events-none absolute inset-y-0 bg-emerald-500/18 border-x border-emerald-600/45 dark:border-emerald-500/40"
                  style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                />
              );
            })}

          {duration > 0 && loopRange.aSec !== null && loopRange.bSec !== null && (
            <div
              className="pointer-events-none absolute inset-y-0 bg-[#3B5BDB]/15 dark:bg-[#4F6DF5]/18 border-x border-[#3B5BDB]/55 dark:border-[#4F6DF5]/60"
              style={{
                left: `${(loopRange.aSec / duration) * 100}%`,
                width: `${((loopRange.bSec - loopRange.aSec) / duration) * 100}%`,
              }}
            />
          )}

          {isDecodingAudio ? (
            <span className="w-full text-center text-xs text-stone-500 dark:text-slate-500">
              正在解析伴奏波形...
            </span>
          ) : waveformPeaks.length === 0 ? (
            <span className="w-full text-center text-xs text-stone-500 dark:text-slate-500">
              暂无伴奏音频
            </span>
          ) : (
            waveformPeaks.map((peak, idx) => {
              const barRatio = idx / waveformPeaks.length;
              const played = duration > 0 && barRatio <= currentTime / duration;
              return (
                <div
                  key={idx}
                  className={`flex-1 rounded-full transition-colors ${
                    played
                      ? 'bg-[#3B5BDB] dark:bg-[#6382FF]'
                      : 'bg-stone-400/55 dark:bg-slate-600/55'
                  }`}
                  style={{ height: `${Math.round(peak * 100)}%` }}
                />
              );
            })
          )}
        </div>

        {/* Transport buttons */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onTogglePlay}
              disabled={duration <= 0 || phase !== 'idle'}
              aria-label={isPlaying ? '暂停伴奏' : '试听伴奏'}
              className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg bg-[#E4DDD0] text-stone-900 hover:bg-[#DBD3C3] dark:bg-[#232B38] dark:text-white dark:hover:bg-[#2F394B] disabled:opacity-40 transition-colors"
            >
              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
            </button>
            <button
              type="button"
              onClick={() => onSeek(0)}
              disabled={duration <= 0 || phase !== 'idle'}
              title="回到伴奏开头"
              className="min-h-[38px] px-2.5 inline-flex items-center justify-center rounded-lg text-xs text-stone-700 hover:bg-stone-900/[0.06] dark:text-slate-300 dark:hover:bg-white/[0.06] disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              归零
            </button>
          </div>

          <span className="text-[11px] text-stone-500 dark:text-slate-500">
            点击波形可快速定位
          </span>
        </div>

        {/* Quiet status hint if speed / A-B loop is customized in Settings */}
        {hasCustomAccompaniment && (
          <button
            type="button"
            onClick={() => onOpenSettings('accompaniment')}
            className="w-full text-left text-[11px] text-[#3B5BDB] hover:text-[#2B46B5] dark:text-[#9CB0FF] dark:hover:text-white transition-colors font-mono-tabular"
          >
            {config.playbackRate !== 1 ? `练习倍速 ${config.playbackRate.toFixed(2)}x` : ''}
            {config.playbackRate !== 1 && loopRange.aSec !== null && loopRange.bSec !== null
              ? ' · '
              : ''}
            {loopRange.aSec !== null && loopRange.bSec !== null
              ? `A-B 循环 ${formatTime(loopRange.aSec)}–${formatTime(loopRange.bSec)}`
              : ''}
            <span className="text-stone-500 dark:text-slate-500 ml-1.5">前往设置调整</span>
          </button>
        )}
      </div>

      {/* 4. Approved Segments Timeline & Export */}
      <div className="p-4 space-y-3 flex-1">
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-semibold text-stone-800 dark:text-slate-200">
            已保留分段 ({segments.length})
          </div>
          {segments.length > 0 && (
            <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-slate-400">
              <span className="font-mono-tabular">总计 {formatTime(totalApprovedDuration)}</span>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={onClearAllSegments}
                disabled={phase !== 'idle'}
                className="text-stone-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 disabled:opacity-40 transition-colors"
              >
                清空重来
              </button>
            </div>
          )}
        </div>

        {segments.length === 0 ? (
          <p className="text-xs text-stone-500 dark:text-slate-500 leading-relaxed py-1">
            尚未保留分段。开启录制后，可随时点击“暂停并立即回看”，逐段确认效果并最终合并导出。
          </p>
        ) : (
          <div className="space-y-1.5">
            {segments.map((seg, idx) => (
              <div
                key={seg.id}
                className="flex items-center justify-between gap-2 rounded-lg bg-[#F5F2EB] dark:bg-[#0E1116] px-3 py-2 border border-stone-900/[0.08] dark:border-white/[0.06]"
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-stone-800 dark:text-slate-200">
                    分段 {idx + 1}
                    <span className="mx-1.5 text-stone-400 dark:text-slate-600">·</span>
                    <span className="font-mono-tabular text-stone-500 dark:text-slate-400">
                      {formatTime(seg.startSec)} – {formatTime(seg.endSec)}
                    </span>
                  </div>
                  <div className="text-[11px] text-stone-500 dark:text-slate-500 font-mono-tabular">
                    时长 {seg.durationSec.toFixed(1)}s · 起始第 {seg.pdfPage} 页
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenExportModal('preview', seg.id)}
                    title="播放此分段"
                    className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-md text-stone-600 hover:bg-stone-900/[0.07] hover:text-stone-950 dark:text-slate-300 dark:hover:bg-white/[0.08] dark:hover:text-white transition-colors"
                  >
                    <Play className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={phase !== 'idle'}
                    onClick={() => onDeleteSegmentsFrom(idx)}
                    title="删除此段及后续分段并退回此处"
                    className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-md text-stone-500 hover:bg-red-500/12 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-500/15 dark:hover:text-red-400 disabled:opacity-35 transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}

            <div className="grid grid-cols-2 gap-2 pt-2">
              <button
                type="button"
                disabled={phase !== 'idle'}
                onClick={() => onOpenExportModal('preview')}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#E4DDD0] text-stone-900 hover:bg-[#DBD3C3] dark:bg-[#232B38] dark:text-slate-100 dark:hover:bg-[#2F394B] px-3 py-2 text-xs font-semibold disabled:opacity-40 transition-colors whitespace-nowrap"
              >
                <Film className="h-3.5 w-3.5" />
                <span>连播预览全曲</span>
              </button>
              <button
                type="button"
                disabled={phase !== 'idle'}
                onClick={() => onOpenExportModal('export')}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#3B5BDB] hover:bg-[#324EC2] dark:bg-[#4F6DF5] dark:hover:bg-[#3F5DE5] px-3 py-2 text-xs font-semibold text-white disabled:opacity-40 transition-colors whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>合并导出视频</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
