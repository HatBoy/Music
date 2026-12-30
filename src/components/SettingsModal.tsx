import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  Headphones,
  Minus,
  Moon,
  Music2,
  Palette,
  Plus,
  SlidersHorizontal,
  Smartphone,
  Sun,
  Timer,
  Volume2,
} from 'lucide-react';
import type { ResolvedTheme, ThemeMode } from '../hooks/useTheme';
import type {
  AcousticMode,
  AudioDiagnostics,
  AudioRoutingConfig,
  LoopRange,
  MetronomeConfig,
} from '../types/studio';
import { formatTime } from '../utils/format';

export type SettingsTabId = 'appearance' | 'metronome' | 'acoustic' | 'accompaniment';

interface SettingsModalProps {
  isOpen: boolean;
  initialTab?: SettingsTabId;
  onClose: () => void;
  themeMode: ThemeMode;
  resolvedTheme: ResolvedTheme;
  dimScoreInDark: boolean;
  onChangeThemeMode: (mode: ThemeMode) => void;
  onChangeDimScoreInDark: (enabled: boolean) => void;
  config: AudioRoutingConfig;
  diagnostics: AudioDiagnostics;
  onUpdateConfig: (patch: Partial<AudioRoutingConfig>) => void;
  onUpdateMetronome: (patch: Partial<MetronomeConfig>) => void;
  onTapTempo: () => void;
  metronomeSolo: boolean;
  onToggleMetronomeSolo: () => void;
  onStopMetronomeSolo: () => void;
  currentBeatIndex: number;
  micLevelDb: number;
  isClipping: boolean;
  currentTime: number;
  duration: number;
  onSeek: (sec: number) => void;
  loopRange: LoopRange;
  onChangeLoopRange: (range: LoopRange) => void;
  isRecordingLocked: boolean;
}

const ACOUSTIC_MODE_OPTIONS: {
  id: AcousticMode;
  label: string;
  desc: string;
}[] = [
  {
    id: 'speaker_natural',
    label: '外放自然直录',
    desc: '推荐无耳机使用：扬声器播放伴奏，麦克风原声直录空间混合声场，0ms 听感延迟、零相位回声。',
  },
  {
    id: 'speaker_blend',
    label: '外放 + 微补',
    desc: '扬声器外放的同时，向视频轨低比例混入带延迟校准的数字伴奏，适合扬声器低频偏薄的设备。',
  },
  {
    id: 'headphone_mix',
    label: '耳机 / 骨传导',
    desc: '佩戴有线或骨传导耳机时使用：伴奏纯数字直混进视频轨，默认关闭耳返避免延迟干扰。',
  },
];

const THEME_OPTIONS: {
  id: ThemeMode;
  label: string;
  caption: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: 'light',
    label: '浅色模式',
    caption: '暖白护眼纸感',
    icon: Sun,
  },
  {
    id: 'dark',
    label: '深色模式',
    caption: '剧场沉稳暗炭',
    icon: Moon,
  },
  {
    id: 'system',
    label: '跟随系统',
    caption: '自动适配设备',
    icon: Smartphone,
  },
];

const SETTINGS_TABS: { id: SettingsTabId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'appearance', label: '外观', icon: Palette },
  { id: 'metronome', label: '节拍器', icon: Timer },
  { id: 'acoustic', label: '声学录制', icon: SlidersHorizontal },
  { id: 'accompaniment', label: '伴奏微调', icon: Music2 },
];

export function SettingsModal({
  isOpen,
  initialTab = 'appearance',
  onClose,
  themeMode,
  resolvedTheme,
  dimScoreInDark,
  onChangeThemeMode,
  onChangeDimScoreInDark,
  config,
  diagnostics,
  onUpdateConfig,
  onUpdateMetronome,
  onTapTempo,
  metronomeSolo,
  onToggleMetronomeSolo,
  onStopMetronomeSolo,
  currentBeatIndex,
  micLevelDb,
  isClipping,
  currentTime,
  duration,
  onSeek,
  loopRange,
  onChangeLoopRange,
  isRecordingLocked,
}: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsTabId>(initialTab);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  // Guaranteed cleanup: stop metronome audition whenever settings modal closes or unmounts
  useEffect(() => {
    if (!isOpen) {
      onStopMetronomeSolo();
    }
  }, [isOpen, onStopMetronomeSolo]);

  useEffect(() => {
    return () => {
      onStopMetronomeSolo();
    };
  }, [onStopMetronomeSolo]);

  // Esc key closes settings cleanly and stops audition
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onStopMetronomeSolo();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose, onStopMetronomeSolo]);

  if (!isOpen) return null;

  const handleClose = () => {
    onStopMetronomeSolo();
    onClose();
  };

  const metro = config.metronome;
  const activeModeMeta =
    ACOUSTIC_MODE_OPTIONS.find((m) => m.id === config.mode) ?? ACOUSTIC_MODE_OPTIONS[0];

  const meterPercent = Math.max(0, Math.min(100, ((micLevelDb + 60) / 60) * 100));
  const meterBarColor =
    isClipping || micLevelDb > -2.5
      ? 'bg-red-500'
      : micLevelDb > -22
        ? 'bg-emerald-500'
        : 'bg-[#3B5BDB] dark:bg-[#4F6DF5]';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="应用与参数设置"
      className="fixed inset-0 z-50 flex h-dvh w-screen flex-col bg-[#F5F2EB] dark:bg-[#0E1116] text-stone-900 dark:text-slate-100 pt-safe pb-safe pl-safe pr-safe no-touch-callout"
    >
      {/* Unified Seamless Top Header & Underline Tabs (same canvas surface as body below) */}
      <header className="shrink-0 bg-[#F5F2EB] dark:bg-[#0E1116]">
        <div className="mx-auto flex h-13 max-w-2xl items-center justify-between px-3 sm:px-6">
          <button
            type="button"
            onClick={handleClose}
            aria-label="返回排练工作台"
            className="min-h-[44px] -ml-1 inline-flex items-center gap-0.5 rounded-lg px-2 text-sm font-medium text-stone-700 hover:bg-stone-900/[0.05] hover:text-stone-950 dark:text-slate-300 dark:hover:bg-white/[0.06] dark:hover:text-white transition-colors whitespace-nowrap"
          >
            <ChevronLeft className="h-5 w-5 shrink-0" />
            <span>返回</span>
          </button>

          <h2 className="text-base font-semibold tracking-tight text-stone-900 dark:text-white">
            设置
          </h2>

          <div className="w-[64px]" aria-hidden="true" />
        </div>

        {/* Clean Minimalist Underline Tab Strip directly integrated with page body */}
        <div className="mx-auto max-w-2xl px-4 sm:px-6">
          <div className="grid grid-cols-4 border-b border-stone-900/[0.08] dark:border-white/[0.08]">
            {SETTINGS_TABS.map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`relative min-h-[42px] inline-flex items-center justify-center gap-1.5 px-1 pb-2.5 pt-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'text-stone-950 dark:text-white font-semibold'
                      : 'text-stone-500 hover:text-stone-800 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{label}</span>
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-3 bottom-0 h-[2px] rounded-full bg-stone-900 dark:bg-white"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Independent Scrollable Content Area on the exact same seamless canvas */}
      <div className="flex-1 overflow-y-auto bg-[#F5F2EB] dark:bg-[#0E1116]">
        <div className="mx-auto max-w-2xl px-4 sm:px-6 py-4 space-y-4">
          {/* TAB 0: APPEARANCE & THEME */}
          {activeTab === 'appearance' && (
            <div className="space-y-4">
              {/* 3-Way Theme Mode Picker */}
              <div className="rounded-xl bg-[#FDFBF7] dark:bg-[#161B22] border border-stone-900/[0.07] dark:border-white/[0.07] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-stone-900 dark:text-white">
                    外观主题
                  </span>
                  <span className="text-xs text-stone-500 dark:text-slate-400">
                    {themeMode === 'system'
                      ? `当前跟随系统 · ${resolvedTheme === 'dark' ? '深色' : '浅色'}`
                      : resolvedTheme === 'dark'
                        ? '已锁定深色模式'
                        : '已锁定浅色模式'}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2.5" role="radiogroup" aria-label="外观主题选择">
                  {THEME_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const selected = themeMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => onChangeThemeMode(opt.id)}
                        className={`relative flex flex-col items-start rounded-xl p-3 text-left border transition-all duration-150 ${
                          selected
                            ? 'bg-[#F5F2EB] dark:bg-[#1E2533] border-stone-900/70 dark:border-white/70'
                            : 'bg-[#F5F2EB]/60 dark:bg-[#0E1116]/70 border-stone-900/[0.08] dark:border-white/[0.08] hover:border-stone-900/[0.2] dark:hover:border-white/[0.18]'
                        }`}
                      >
                        {/* Mini Visual Preview Swatch */}
                        <div className="w-full h-11 rounded-lg overflow-hidden border border-stone-900/[0.1] dark:border-white/[0.1] mb-2.5 relative flex">
                          {opt.id === 'light' && (
                            <div className="w-full h-full bg-[#F5F2EB] p-1.5 flex flex-col justify-between">
                              <div className="h-1.5 w-8 rounded-full bg-stone-800/75" />
                              <div className="flex items-center gap-1">
                                <div className="h-3.5 flex-1 rounded bg-[#FDFBF7] border border-stone-900/10" />
                                <div className="h-3.5 w-4 rounded bg-[#3B5BDB]" />
                              </div>
                            </div>
                          )}
                          {opt.id === 'dark' && (
                            <div className="w-full h-full bg-[#0E1116] p-1.5 flex flex-col justify-between">
                              <div className="h-1.5 w-8 rounded-full bg-slate-200/80" />
                              <div className="flex items-center gap-1">
                                <div className="h-3.5 flex-1 rounded bg-[#161B22] border border-white/10" />
                                <div className="h-3.5 w-4 rounded bg-[#4F6DF5]" />
                              </div>
                            </div>
                          )}
                          {opt.id === 'system' && (
                            <>
                              <div className="w-1/2 h-full bg-[#F5F2EB] p-1.5 flex flex-col justify-between">
                                <div className="h-1.5 w-5 rounded-full bg-stone-800/75" />
                                <div className="h-3.5 w-full rounded bg-[#FDFBF7] border border-stone-900/10" />
                              </div>
                              <div className="w-1/2 h-full bg-[#0E1116] p-1.5 flex flex-col justify-between">
                                <div className="h-1.5 w-5 rounded-full bg-slate-200/80" />
                                <div className="h-3.5 w-full rounded bg-[#161B22] border border-white/10" />
                              </div>
                            </>
                          )}
                          {selected && (
                            <span className="absolute top-1 right-1 h-4 w-4 rounded-full bg-[#3B5BDB] dark:bg-[#4F6DF5] text-white flex items-center justify-center shadow-xs">
                              <Check className="h-2.5 w-2.5 stroke-[3]" />
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-900 dark:text-white whitespace-nowrap">
                          <Icon className="h-3.5 w-3.5 text-[#3B5BDB] dark:text-[#7C96FF] shrink-0" />
                          <span>{opt.label}</span>
                        </div>
                        <span className="text-[11px] text-stone-500 dark:text-slate-400 mt-0.5 whitespace-nowrap">
                          {opt.caption}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <p className="text-[11px] text-stone-500 dark:text-slate-400 leading-relaxed">
                  默认跟随 iOS、iPadOS 与安卓系统外观自动切换，顶部状态栏与系统栏色调同步联动，切换时不会中断当前排练与已录分段。
                </p>
              </div>

              {/* Independent Dark Mode Sheet Music Dimmer Switch */}
              <div className="rounded-xl bg-[#FDFBF7] dark:bg-[#161B22] border border-stone-900/[0.07] dark:border-white/[0.07] px-4 py-3.5 space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-medium text-stone-900 dark:text-white">
                      深色模式乐谱护眼调暗
                    </div>
                    <div className="text-xs text-stone-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                      开启后，在深色模式下柔和降低白底 PDF 乐谱亮度并添加微暖纸感，减轻夜间看谱眩光。
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={dimScoreInDark}
                    onClick={() => onChangeDimScoreInDark(!dimScoreInDark)}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                      dimScoreInDark
                        ? 'bg-[#3B5BDB] dark:bg-[#4F6DF5]'
                        : 'bg-stone-300 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                        dimScoreInDark ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
                {dimScoreInDark && resolvedTheme === 'light' && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-300">
                    当前正在使用浅色模式，护眼调暗将在切换至深色模式时自动生效。
                  </p>
                )}
              </div>
            </div>
          )}

          {/* TAB 1: METRONOME */}
          {activeTab === 'metronome' && (
            <div className="space-y-4">
              {/* Sync with accompaniment toggle */}
              <div className="flex items-center justify-between gap-3 rounded-xl bg-[#FDFBF7] dark:bg-[#161B22] border border-stone-900/[0.07] dark:border-white/[0.07] px-4 py-3.5">
                <div>
                  <div className="text-sm font-medium text-stone-900 dark:text-white">
                    随伴奏同步打拍
                  </div>
                  <div className="text-xs text-stone-500 dark:text-slate-400 mt-0.5">
                    开启后，播放伴奏时将按当前倍速同步发出木鱼节拍声
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={metro.enabled}
                  onClick={() => onUpdateMetronome({ enabled: !metro.enabled })}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                    metro.enabled
                      ? 'bg-[#3B5BDB] dark:bg-[#4F6DF5]'
                      : 'bg-stone-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                      metro.enabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {/* BPM Speed & Tap Tempo */}
              <div className="rounded-xl bg-[#FDFBF7] dark:bg-[#161B22] border border-stone-900/[0.07] dark:border-white/[0.07] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs text-stone-500 dark:text-slate-400">节拍速度</div>
                    <div className="text-2xl font-bold font-mono-tabular text-stone-900 dark:text-white leading-tight mt-0.5">
                      {metro.bpm}{' '}
                      <span className="text-xs font-normal text-stone-500 dark:text-slate-400">
                        BPM
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onUpdateMetronome({ bpm: Math.max(40, metro.bpm - 1) })}
                      aria-label="降低 BPM"
                      className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg bg-[#F5F2EB] dark:bg-[#0E1116] border border-stone-900/[0.09] dark:border-white/[0.08] text-stone-700 hover:text-stone-950 dark:text-slate-200 dark:hover:text-white"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateMetronome({ bpm: Math.min(208, metro.bpm + 1) })}
                      aria-label="提高 BPM"
                      className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg bg-[#F5F2EB] dark:bg-[#0E1116] border border-stone-900/[0.09] dark:border-white/[0.08] text-stone-700 hover:text-stone-950 dark:text-slate-200 dark:hover:text-white"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={onTapTempo}
                      className="min-h-[38px] rounded-lg bg-[#E4DDD0] hover:bg-[#DBD3C3] text-stone-900 dark:bg-[#232B38] dark:text-slate-100 dark:hover:bg-[#2F394B] px-3 text-xs font-semibold active:scale-95 transition-all whitespace-nowrap"
                    >
                      轻点测速
                    </button>
                  </div>
                </div>

                <input
                  type="range"
                  min={40}
                  max={208}
                  step={1}
                  value={metro.bpm}
                  onChange={(e) => onUpdateMetronome({ bpm: Number(e.target.value) })}
                  aria-label="节拍器 BPM"
                  className="studio-slider w-full"
                />

                {/* Time Signature & Volume */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="space-y-1.5">
                    <span className="text-xs text-stone-500 dark:text-slate-400">
                      拍号（首拍重音）
                    </span>
                    <div className="grid grid-cols-4 gap-1 rounded-lg bg-[#F5F2EB] dark:bg-[#0E1116] p-1 border border-stone-900/[0.07] dark:border-white/[0.06]">
                      {([2, 3, 4, 6] as const).map((beats) => (
                        <button
                          key={beats}
                          type="button"
                          onClick={() => onUpdateMetronome({ beatsPerMeasure: beats })}
                          className={`rounded-md py-1.5 text-xs font-mono-tabular transition-colors ${
                            metro.beatsPerMeasure === beats
                              ? 'bg-[#3B5BDB] dark:bg-[#4F6DF5] text-white font-semibold'
                              : 'text-stone-600 hover:text-stone-950 dark:text-slate-400 dark:hover:text-slate-200'
                          }`}
                        >
                          {beats === 6 ? '6/8' : `${beats}/4`}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-stone-500 dark:text-slate-400">
                      <span>节拍音量</span>
                      <span className="font-mono-tabular text-stone-700 dark:text-slate-300">
                        {Math.round(metro.volume * 100)}%
                      </span>
                    </div>
                    <div className="h-[34px] flex items-center">
                      <input
                        type="range"
                        min={0.1}
                        max={1.0}
                        step={0.05}
                        value={metro.volume}
                        onChange={(e) => onUpdateMetronome({ volume: Number(e.target.value) })}
                        aria-label="节拍器音量"
                        className="studio-slider w-full"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Audition Calibration Row */}
              <div className="rounded-xl bg-[#FDFBF7] dark:bg-[#161B22] border border-stone-900/[0.07] dark:border-white/[0.07] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="text-xs font-medium text-stone-800 dark:text-slate-200">
                      节拍试听
                    </span>
                    <div className="flex items-center gap-1.5" aria-hidden="true">
                      {Array.from({ length: metro.beatsPerMeasure }).map((_, idx) => {
                        const active = currentBeatIndex === idx;
                        return (
                          <span
                            key={idx}
                            className={`h-2.5 w-2.5 rounded-full transition-transform duration-75 ${
                              active
                                ? idx === 0
                                  ? 'bg-amber-500 dark:bg-amber-400 scale-125'
                                  : 'bg-[#3B5BDB] dark:bg-[#6382FF] scale-110'
                                : 'bg-stone-300 dark:bg-white/[0.14]'
                            }`}
                          />
                        );
                      })}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isRecordingLocked}
                    onClick={onToggleMetronomeSolo}
                    className={`min-h-[38px] rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-40 ${
                      metronomeSolo
                        ? 'bg-amber-500/15 text-amber-800 border border-amber-600/35 dark:bg-amber-500/20 dark:text-amber-200 dark:border-amber-500/40'
                        : 'bg-[#E4DDD0] text-stone-900 hover:bg-[#DBD3C3] dark:bg-[#232B38] dark:text-slate-100 dark:hover:bg-[#2F394B]'
                    }`}
                  >
                    {metronomeSolo ? '停止试听' : '试听当前节拍'}
                  </button>
                </div>
                <p className="text-[11px] text-stone-500 dark:text-slate-500">
                  关闭设置窗口时将自动结束试听，不会残留节拍声。
                </p>
              </div>

              {/* Explicit Recording Behavior Checkbox */}
              <label className="flex items-center justify-between gap-3 rounded-xl bg-[#FDFBF7] dark:bg-[#161B22] border border-stone-900/[0.07] dark:border-white/[0.07] px-4 py-3.5 cursor-pointer">
                <div>
                  <div className="text-xs font-medium text-stone-800 dark:text-slate-200">
                    录制时保留节拍声
                  </div>
                  <div className="text-[11px] text-stone-500 dark:text-slate-500 mt-0.5">
                    默认关闭以防止节拍声串入成品视频；勾选后在录制期间照常发声
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={metro.keepDuringRecording}
                  onChange={(e) =>
                    onUpdateMetronome({ keepDuringRecording: e.target.checked })
                  }
                  className="accent-[#3B5BDB] dark:accent-[#4F6DF5] h-4 w-4 shrink-0"
                />
              </label>
            </div>
          )}

          {/* TAB 2: ACOUSTIC & RECORDING PARAMETERS */}
          {activeTab === 'acoustic' && (
            <div className="space-y-4">
              {/* 3 Acoustic Modes */}
              <div className="rounded-xl bg-[#FDFBF7] dark:bg-[#161B22] border border-stone-900/[0.07] dark:border-white/[0.07] p-4 space-y-2.5">
                <div className="text-xs font-medium text-stone-700 dark:text-slate-300">
                  声学路由模式
                </div>
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#F5F2EB] dark:bg-[#0E1116] p-1 border border-stone-900/[0.07] dark:border-white/[0.07]">
                  {ACOUSTIC_MODE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateConfig({ mode: opt.id })}
                      className={`min-h-[36px] rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        config.mode === opt.id
                          ? 'bg-[#FDFBF7] text-stone-950 shadow-xs dark:bg-[#232B38] dark:text-white dark:shadow-none'
                          : 'text-stone-600 hover:text-stone-900 dark:text-slate-400 dark:hover:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-stone-500 dark:text-slate-400 leading-relaxed">
                  {activeModeMeta.desc}
                </p>
              </div>

              {/* Mode-specific calibration */}
              {config.mode === 'speaker_blend' && (
                <div className="space-y-3 rounded-xl bg-[#FDFBF7] dark:bg-[#161B22] p-4 border border-stone-900/[0.07] dark:border-white/[0.07]">
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs text-stone-700 dark:text-slate-300">
                      <span>伴奏低频微补比例</span>
                      <span className="font-mono-tabular">
                        {Math.round(config.blendRatio * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.05}
                      max={0.45}
                      step={0.01}
                      value={config.blendRatio}
                      onChange={(e) => onUpdateConfig({ blendRatio: Number(e.target.value) })}
                      className="studio-slider w-full"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs text-stone-700 dark:text-slate-300">
                      <span>空间声学延迟对齐</span>
                      <span className="font-mono-tabular">{config.blendDelayMs} ms</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={150}
                      step={2}
                      value={config.blendDelayMs}
                      onChange={(e) => onUpdateConfig({ blendDelayMs: Number(e.target.value) })}
                      className="studio-slider w-full"
                    />
                  </div>
                </div>
              )}

              {config.mode === 'headphone_mix' && (
                <div className="rounded-xl bg-[#FDFBF7] dark:bg-[#161B22] p-4 border border-stone-900/[0.07] dark:border-white/[0.07] space-y-2">
                  <label className="flex items-center justify-between gap-2 text-xs text-stone-800 dark:text-slate-200 cursor-pointer">
                    <span className="inline-flex items-center gap-1.5">
                      <Headphones className="h-3.5 w-3.5 text-stone-500 dark:text-slate-400" />
                      <span>开启软件耳返（默认关闭）</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={config.headphoneMonitorEnabled}
                      onChange={(e) =>
                        onUpdateConfig({ headphoneMonitorEnabled: e.target.checked })
                      }
                      className="accent-[#3B5BDB] dark:accent-[#4F6DF5] h-4 w-4"
                    />
                  </label>
                  <p className="text-[11px] text-stone-500 dark:text-slate-500">
                    骨传导耳机无需耳返；普通有线耳机在浏览器下开启耳返约有 20–40ms 延迟。
                  </p>
                </div>
              )}

              {/* Mic Gain + Read-only Headroom Preview */}
              <div className="rounded-xl bg-[#FDFBF7] dark:bg-[#161B22] p-4 border border-stone-900/[0.07] dark:border-white/[0.07] space-y-2.5">
                <div className="flex justify-between text-xs text-stone-700 dark:text-slate-300">
                  <span>麦克风拾音增益</span>
                  <span className="font-mono-tabular">{Math.round(config.micGain * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.3}
                  max={2.0}
                  step={0.05}
                  value={config.micGain}
                  onChange={(e) => onUpdateConfig({ micGain: Number(e.target.value) })}
                  className="studio-slider w-full"
                />
                {diagnostics.micActive && (
                  <div className="space-y-1 pt-1">
                    <div className="flex justify-between text-[11px] text-stone-500 dark:text-slate-500 font-mono-tabular">
                      <span>当前实时电平</span>
                      <span>{Math.round(micLevelDb)} dB</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-stone-200 dark:bg-[#161B22] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-75 ${meterBarColor}`}
                        style={{ width: `${meterPercent}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Studio Protection & Pre-recording Switches */}
              <div className="rounded-xl bg-[#FDFBF7] dark:bg-[#161B22] border border-stone-900/[0.07] dark:border-white/[0.07] divide-y divide-stone-900/[0.06] dark:divide-white/[0.06] text-xs text-stone-800 dark:text-slate-200">
                <label className="flex items-center justify-between px-4 py-3 cursor-pointer">
                  <span>80Hz 低切滤波（消除谱架/桌面共振）</span>
                  <input
                    type="checkbox"
                    checked={config.highPassEnabled}
                    onChange={(e) => onUpdateConfig({ highPassEnabled: e.target.checked })}
                    className="accent-[#3B5BDB] dark:accent-[#4F6DF5] h-4 w-4"
                  />
                </label>
                <label className="flex items-center justify-between px-4 py-3 cursor-pointer">
                  <span>高音防爆音柔限幅器</span>
                  <input
                    type="checkbox"
                    checked={config.limiterEnabled}
                    onChange={(e) => onUpdateConfig({ limiterEnabled: e.target.checked })}
                    className="accent-[#3B5BDB] dark:accent-[#4F6DF5] h-4 w-4"
                  />
                </label>
                <label className="flex items-center justify-between px-4 py-3 cursor-pointer">
                  <span>开录前 3 秒倒计时</span>
                  <input
                    type="checkbox"
                    checked={config.countdownEnabled}
                    onChange={(e) => onUpdateConfig({ countdownEnabled: e.target.checked })}
                    className="accent-[#3B5BDB] dark:accent-[#4F6DF5] h-4 w-4"
                  />
                </label>
                <label className="flex items-center justify-between px-4 py-3 cursor-pointer">
                  <span>分段续录 2 秒前奏预听（Pre-Roll）</span>
                  <input
                    type="checkbox"
                    checked={config.preRollEnabled}
                    onChange={(e) => onUpdateConfig({ preRollEnabled: e.target.checked })}
                    className="accent-[#3B5BDB] dark:accent-[#4F6DF5] h-4 w-4"
                  />
                </label>
                <label className="flex items-center justify-between px-4 py-3 cursor-pointer">
                  <span>前置摄像头镜像反转（预览、回看与导出同步镜像）</span>
                  <input
                    type="checkbox"
                    checked={config.mirrorPreview}
                    onChange={(e) => onUpdateConfig({ mirrorPreview: e.target.checked })}
                    className="accent-[#3B5BDB] dark:accent-[#4F6DF5] h-4 w-4"
                  />
                </label>
              </div>

              {diagnostics.echoCancellation === true && (
                <div className="flex items-start gap-2 rounded-lg bg-amber-500/12 border border-amber-600/30 dark:bg-amber-500/10 dark:border-amber-500/30 p-3 text-xs text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <span>
                    当前设备系统强制开启了回声消除，若伴奏被削弱，请在系统控制中心将麦克风模式改为“标准”或“宽谱”。
                  </span>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: ACCOMPANIMENT FINE-TUNING */}
          {activeTab === 'accompaniment' && (
            <div className="space-y-4">
              {/* Practice Speed */}
              <div className="rounded-xl bg-[#FDFBF7] dark:bg-[#161B22] border border-stone-900/[0.07] dark:border-white/[0.07] p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-stone-800 dark:text-slate-200">
                    练唱伴奏倍速
                  </span>
                  <span className="text-[11px] text-stone-500 dark:text-slate-500">
                    节拍器将同步按比例变速
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {[0.75, 0.85, 1.0].map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => onUpdateConfig({ playbackRate: rate })}
                      className={`min-h-[38px] rounded-lg font-mono-tabular text-xs font-semibold transition-colors border ${
                        config.playbackRate === rate
                          ? 'bg-[#3B5BDB]/12 border-[#3B5BDB]/45 text-[#2B46B5] dark:bg-[#4F6DF5]/20 dark:border-[#4F6DF5]/50 dark:text-[#9CB0FF]'
                          : 'bg-[#F5F2EB] border-stone-900/[0.08] text-stone-700 hover:text-stone-950 dark:bg-[#0E1116] dark:border-white/[0.07] dark:text-slate-300 dark:hover:text-white'
                      }`}
                    >
                      {rate === 1 ? '1.0x 原速' : `${rate.toFixed(2)}x 慢练`}
                    </button>
                  ))}
                </div>
              </div>

              {/* Accompaniment Speaker Volume */}
              <div className="rounded-xl bg-[#FDFBF7] dark:bg-[#161B22] border border-stone-900/[0.07] dark:border-white/[0.07] p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs text-stone-800 dark:text-slate-200">
                  <span className="inline-flex items-center gap-1.5">
                    <Volume2 className="h-3.5 w-3.5 text-stone-500 dark:text-slate-400" />
                    <span>外放伴奏音量</span>
                  </span>
                  <span className="font-mono-tabular text-stone-700 dark:text-slate-300">
                    {Math.round(config.speakerVolume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.02}
                  value={config.speakerVolume}
                  onChange={(e) => onUpdateConfig({ speakerVolume: Number(e.target.value) })}
                  aria-label="外放伴奏音量"
                  className="studio-slider w-full"
                />
                <p className="text-[11px] text-stone-500 dark:text-slate-500">
                  无耳机录制时建议保持在 60%–75%，使人声与伴奏在空气中自然均衡。
                </p>
              </div>

              {/* A-B Loop Practice Markers */}
              <div className="rounded-xl bg-[#FDFBF7] dark:bg-[#161B22] border border-stone-900/[0.07] dark:border-white/[0.07] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-stone-800 dark:text-slate-200">
                    A–B 难点段落循环
                  </span>
                  <span className="text-xs font-mono-tabular text-stone-500 dark:text-slate-400">
                    当前 {formatTime(currentTime)} / {formatTime(duration)}
                  </span>
                </div>

                <input
                  type="range"
                  min={0}
                  max={Math.max(1, duration)}
                  step={0.1}
                  disabled={duration <= 0 || isRecordingLocked}
                  value={Math.min(currentTime, duration)}
                  onChange={(e) => onSeek(Number(e.target.value))}
                  aria-label="伴奏时间定位"
                  className="studio-slider w-full"
                />

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={duration <= 0 || isRecordingLocked}
                    onClick={() =>
                      onChangeLoopRange({
                        enabled: loopRange.bSec !== null && loopRange.bSec > currentTime,
                        aSec: currentTime,
                        bSec:
                          loopRange.bSec !== null && loopRange.bSec > currentTime
                            ? loopRange.bSec
                            : null,
                      })
                    }
                    className={`min-h-[38px] rounded-lg border text-xs font-medium transition-colors disabled:opacity-35 ${
                      loopRange.aSec !== null
                        ? 'bg-[#3B5BDB]/12 border-[#3B5BDB]/45 text-[#2B46B5] dark:bg-[#4F6DF5]/20 dark:border-[#4F6DF5]/50 dark:text-[#9CB0FF]'
                        : 'bg-[#F5F2EB] border-stone-900/[0.09] text-stone-700 hover:text-stone-950 dark:bg-[#0E1116] dark:border-white/[0.08] dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    {loopRange.aSec !== null ? `A · ${formatTime(loopRange.aSec)}` : '设 A 起点'}
                  </button>

                  <button
                    type="button"
                    disabled={duration <= 0 || loopRange.aSec === null || isRecordingLocked}
                    onClick={() => {
                      if (loopRange.aSec !== null && currentTime > loopRange.aSec + 0.5) {
                        onChangeLoopRange({
                          enabled: true,
                          aSec: loopRange.aSec,
                          bSec: currentTime,
                        });
                      }
                    }}
                    className={`min-h-[38px] rounded-lg border text-xs font-medium transition-colors disabled:opacity-35 ${
                      loopRange.bSec !== null
                        ? 'bg-[#3B5BDB]/12 border-[#3B5BDB]/45 text-[#2B46B5] dark:bg-[#4F6DF5]/20 dark:border-[#4F6DF5]/50 dark:text-[#9CB0FF]'
                        : 'bg-[#F5F2EB] border-stone-900/[0.09] text-stone-700 hover:text-stone-950 dark:bg-[#0E1116] dark:border-white/[0.08] dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    {loopRange.bSec !== null ? `B · ${formatTime(loopRange.bSec)}` : '设 B 终点'}
                  </button>

                  <button
                    type="button"
                    disabled={loopRange.aSec === null && loopRange.bSec === null}
                    onClick={() => onChangeLoopRange({ enabled: false, aSec: null, bSec: null })}
                    className="min-h-[38px] rounded-lg bg-[#F5F2EB] border border-stone-900/[0.09] text-xs font-medium text-stone-700 hover:text-red-600 dark:bg-[#0E1116] dark:border-white/[0.08] dark:text-slate-300 dark:hover:text-red-400 disabled:opacity-35 transition-colors"
                  >
                    清除循环
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
