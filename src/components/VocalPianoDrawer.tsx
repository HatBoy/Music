import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  GripHorizontal,
  Piano,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { resumeAudioContextSafely } from '../utils/mobilePlatform';

interface VocalPianoDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

interface PianoKeyDef {
  midi: number;
  noteName: string; // e.g. "C4"
  solfege: string; // e.g. "Do"
  isBlack: boolean;
  frequency: number;
  whiteIndex: number; // index among white keys (0..21)
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const SOLFEGE_MAP: Record<string, string> = {
  C: 'Do',
  'C#': '#Do',
  D: 'Re',
  'D#': '#Re',
  E: 'Mi',
  F: 'Fa',
  'F#': '#Fa',
  G: 'Sol',
  'G#': '#Sol',
  A: 'La',
  'A#': '#La',
  B: 'Si',
};

function buildVocalKeys(): PianoKeyDef[] {
  // C3 (MIDI 48) through C6 (MIDI 84) -> 3 full vocal octaves (37 keys: 22 white + 15 black)
  const keys: PianoKeyDef[] = [];
  let whiteCount = 0;
  for (let midi = 48; midi <= 84; midi++) {
    const pitchClass = midi % 12;
    const octave = Math.floor(midi / 12) - 1;
    const baseName = NOTE_NAMES[pitchClass];
    const isBlack = baseName.includes('#');
    const freq = 440 * Math.pow(2, (midi - 69) / 12);

    keys.push({
      midi,
      noteName: `${baseName}${octave}`,
      solfege: SOLFEGE_MAP[baseName] || '',
      isBlack,
      frequency: freq,
      whiteIndex: isBlack ? whiteCount - 1 : whiteCount,
    });

    if (!isBlack) {
      whiteCount += 1;
    }
  }
  return keys;
}

interface ActiveVoice {
  stop: (immediate?: boolean) => void;
}

const MIN_KEY_WIDTH = 38;
const MAX_KEY_WIDTH = 92;

export function VocalPianoDrawer({ isOpen, onClose }: VocalPianoDrawerProps) {
  const keys = useMemo(() => buildVocalKeys(), []);
  const whiteKeys = useMemo(() => keys.filter((k) => !k.isBlack), [keys]);
  const blackKeys = useMemo(() => keys.filter((k) => k.isBlack), [keys]);

  // Fixed-height horizontal zoom: default generous 56px per white key on phones (~7 keys visible)
  const [whiteKeyWidth, setWhiteKeyWidth] = useState<number>(() => {
    if (typeof window === 'undefined') return 54;
    if (window.innerWidth < 640) return 56;
    if (window.innerWidth < 1024) return 54;
    return 52;
  });

  const [sustainEnabled, setSustainEnabled] = useState(true);
  const [activeMidis, setActiveMidis] = useState<Set<number>>(() => new Set());
  const [lastPlayed, setLastPlayed] = useState<PianoKeyDef | null>(null);

  // Scroll viewport state for the interactive top octave drag bar
  const [scrollMetrics, setScrollMetrics] = useState({
    scrollLeft: 0,
    clientWidth: 360,
    scrollWidth: 1232,
  });

  const audioCtxRef = useRef<AudioContext | null>(null);
  const activeVoicesRef = useRef<Map<number, ActiveVoice>>(new Map());
  const scrollWrapRef = useRef<HTMLDivElement | null>(null);
  const trackBarRef = useRef<HTMLDivElement | null>(null);
  const scrubberDragRef = useRef<{
    pointerId: number;
    startX: number;
    startScrollLeft: number;
  } | null>(null);

  const totalKeyboardWidth = whiteKeys.length * whiteKeyWidth;

  const syncScrollMetrics = useCallback(() => {
    const wrap = scrollWrapRef.current;
    if (!wrap) return;
    setScrollMetrics({
      scrollLeft: wrap.scrollLeft,
      clientWidth: wrap.clientWidth,
      scrollWidth: wrap.scrollWidth,
    });
  }, []);

  const ensureSynthCtx = useCallback(async () => {
    if (!audioCtxRef.current) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      audioCtxRef.current = new Ctor({ latencyHint: 'interactive' });
    }
    await resumeAudioContextSafely(audioCtxRef.current, 'playback');
    return audioCtxRef.current;
  }, []);

  // Center around C4 (middle C) when drawer first opens
  useEffect(() => {
    if (!isOpen) return;
    const wrap = scrollWrapRef.current;
    if (!wrap) return;
    const raf = requestAnimationFrame(() => {
      const c4Left = 7 * whiteKeyWidth; // C4 is index 7 of 22 white keys
      const targetScroll = Math.max(0, c4Left - wrap.clientWidth * 0.25);
      wrap.scrollLeft = targetScroll;
      syncScrollMetrics();
    });
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Keep scrubber thumb synced when key width or viewport width changes
  useEffect(() => {
    if (!isOpen) return;
    syncScrollMetrics();
    window.addEventListener('resize', syncScrollMetrics, { passive: true });
    return () => window.removeEventListener('resize', syncScrollMetrics);
  }, [isOpen, whiteKeyWidth, syncScrollMetrics]);

  // Zoom horizontally while keeping the center note anchored in place
  const handleZoomKeyWidth = useCallback(
    (deltaPx: number) => {
      const wrap = scrollWrapRef.current;
      const oldW = whiteKeyWidth;
      const nextW = Math.max(MIN_KEY_WIDTH, Math.min(MAX_KEY_WIDTH, oldW + deltaPx));
      if (nextW === oldW) return;

      if (wrap) {
        const centerKeyFloat = (wrap.scrollLeft + wrap.clientWidth / 2) / oldW;
        setWhiteKeyWidth(nextW);
        requestAnimationFrame(() => {
          const nextScroll = Math.max(
            0,
            centerKeyFloat * nextW - wrap.clientWidth / 2
          );
          wrap.scrollLeft = nextScroll;
          syncScrollMetrics();
        });
      } else {
        setWhiteKeyWidth(nextW);
      }
    },
    [whiteKeyWidth, syncScrollMetrics]
  );

  // Jump cleanly to a specific octave (C3 / C4 / C5)
  const scrollToWhiteIndex = useCallback(
    (whiteIdx: number) => {
      const wrap = scrollWrapRef.current;
      if (!wrap) return;
      const target = Math.max(0, whiteIdx * whiteKeyWidth - 16);
      wrap.scrollTo({ left: target, behavior: 'smooth' });
    },
    [whiteKeyWidth]
  );

  const nudgeScroll = useCallback((direction: -1 | 1) => {
    const wrap = scrollWrapRef.current;
    if (!wrap) return;
    wrap.scrollBy({ left: direction * wrap.clientWidth * 0.65, behavior: 'smooth' });
  }, []);

  // Interactive GarageBand-style horizontal drag scrubber above the keys
  const handleScrubberPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const wrap = scrollWrapRef.current;
    const track = trackBarRef.current;
    if (!wrap || !track) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);

    // If clicking directly on track outside thumb, jump smoothly there first
    const rect = track.getBoundingClientRect();
    const clickRatio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const maxScroll = Math.max(0, wrap.scrollWidth - wrap.clientWidth);
    const thumbWidthRatio = Math.min(1, wrap.clientWidth / Math.max(1, wrap.scrollWidth));
    const targetScroll = Math.max(
      0,
      Math.min(maxScroll, (clickRatio - thumbWidthRatio / 2) * wrap.scrollWidth)
    );
    wrap.scrollLeft = targetScroll;
    syncScrollMetrics();

    scrubberDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startScrollLeft: wrap.scrollLeft,
    };
  };

  const handleScrubberPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = scrubberDragRef.current;
    const wrap = scrollWrapRef.current;
    const track = trackBarRef.current;
    if (!drag || drag.pointerId !== e.pointerId || !wrap || !track) return;

    const dx = e.clientX - drag.startX;
    const scrollRatio = wrap.scrollWidth / Math.max(1, track.clientWidth);
    wrap.scrollLeft = drag.startScrollLeft + dx * scrollRatio;
    syncScrollMetrics();
  };

  const handleScrubberPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (scrubberDragRef.current?.pointerId === e.pointerId) {
      scrubberDragRef.current = null;
    }
  };

  const stopAllNotes = useCallback(() => {
    activeVoicesRef.current.forEach((voice) => voice.stop(true));
    activeVoicesRef.current.clear();
    setActiveMidis(new Set());
  }, []);

  useEffect(() => {
    return () => {
      activeVoicesRef.current.forEach((v) => v.stop(true));
      activeVoicesRef.current.clear();
      audioCtxRef.current?.close().catch(() => {});
    };
  }, []);

  const triggerNoteDown = useCallback(
    async (keyDef: PianoKeyDef) => {
      const ctx = await ensureSynthCtx();
      const now = ctx.currentTime;

      const prevVoice = activeVoicesRef.current.get(keyDef.midi);
      if (prevVoice) {
        prevVoice.stop(true);
      }

      const masterGain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(Math.min(5800, keyDef.frequency * 7.5), now);
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(700, keyDef.frequency * 2.2),
        now + 1.8
      );

      const osc1 = ctx.createOscillator();
      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(keyDef.frequency, now);

      const osc2 = ctx.createOscillator();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(keyDef.frequency * 2, now);

      const osc3 = ctx.createOscillator();
      osc3.type = 'sine';
      osc3.frequency.setValueAtTime(keyDef.frequency * 1.0014, now);

      const g1 = ctx.createGain();
      g1.gain.value = 0.56;
      const g2 = ctx.createGain();
      g2.gain.value = 0.24;
      const g3 = ctx.createGain();
      g3.gain.value = 0.28;

      osc1.connect(g1);
      osc2.connect(g2);
      osc3.connect(g3);
      g1.connect(filter);
      g2.connect(filter);
      g3.connect(filter);
      filter.connect(masterGain);
      masterGain.connect(ctx.destination);

      const holdDuration = sustainEnabled ? 2.8 : 0.9;
      masterGain.gain.setValueAtTime(0.0001, now);
      masterGain.gain.linearRampToValueAtTime(0.38, now + 0.012);
      masterGain.gain.exponentialRampToValueAtTime(0.16, now + 0.35);
      masterGain.gain.exponentialRampToValueAtTime(0.0008, now + holdDuration);

      osc1.start(now);
      osc2.start(now);
      osc3.start(now);

      let stopped = false;
      const stopVoice = (immediate = false) => {
        if (stopped) return;
        stopped = true;
        const t = ctx.currentTime;
        const releaseSec = immediate ? 0.04 : sustainEnabled ? 1.45 : 0.14;
        try {
          masterGain.gain.cancelScheduledValues(t);
          masterGain.gain.setValueAtTime(Math.max(0.0008, masterGain.gain.value), t);
          masterGain.gain.exponentialRampToValueAtTime(0.0001, t + releaseSec);
          osc1.stop(t + releaseSec + 0.02);
          osc2.stop(t + releaseSec + 0.02);
          osc3.stop(t + releaseSec + 0.02);
        } catch {
          // ignore if already stopped
        }
      };

      activeVoicesRef.current.set(keyDef.midi, { stop: stopVoice });
      setLastPlayed(keyDef);
      setActiveMidis((prev) => {
        const next = new Set(prev);
        next.add(keyDef.midi);
        return next;
      });
    },
    [ensureSynthCtx, sustainEnabled]
  );

  const triggerNoteUp = useCallback((midi: number) => {
    const voice = activeVoicesRef.current.get(midi);
    if (voice) {
      voice.stop(false);
    }
    setActiveMidis((prev) => {
      if (!prev.has(midi)) return prev;
      const next = new Set(prev);
      next.delete(midi);
      return next;
    });
  }, []);

  if (!isOpen) return null;

  const a4Key = keys.find((k) => k.midi === 69)!;
  const visibleWhiteCount = Math.min(
    whiteKeys.length,
    Math.max(4, Math.round(scrollMetrics.clientWidth / whiteKeyWidth))
  );
  const canScroll = scrollMetrics.scrollWidth > scrollMetrics.clientWidth + 4;
  const thumbWidthPct = Math.min(
    100,
    Math.max(16, (scrollMetrics.clientWidth / Math.max(1, scrollMetrics.scrollWidth)) * 100)
  );
  const thumbLeftPct = Math.min(
    100 - thumbWidthPct,
    (scrollMetrics.scrollLeft / Math.max(1, scrollMetrics.scrollWidth)) * 100
  );

  return (
    <div
      role="region"
      aria-label="人声音域钢琴校音键盘"
      className="fixed inset-x-0 bottom-0 z-40 pb-safe no-touch-callout border-t border-stone-900/[0.12] dark:border-white/[0.14] bg-[#FDFBF7]/98 dark:bg-[#141922]/98 backdrop-blur-md shadow-[0_-16px_48px_rgba(28,25,23,0.18)] dark:shadow-[0_-16px_48px_rgba(0,0,0,0.72)]"
    >
      {/* Row 1: Controls on Left/Middle + Harmonious Top-Right Collapse Button */}
      <div className="flex items-center justify-between gap-2 px-3 sm:px-4 py-2 border-b border-stone-900/[0.08] dark:border-white/[0.08]">
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <div className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-stone-900 dark:text-white whitespace-nowrap">
            <Piano className="h-4 w-4 text-[#3B5BDB] dark:text-[#7C96FF] shrink-0" />
            <span>校音钢琴</span>
          </div>

          {lastPlayed ? (
            <span className="text-xs font-mono-tabular font-semibold text-[#3B5BDB] dark:text-[#9CB0FF] whitespace-nowrap">
              · {lastPlayed.noteName} ({lastPlayed.solfege}) {lastPlayed.frequency.toFixed(1)}Hz
            </span>
          ) : (
            <span className="hidden sm:inline text-xs text-stone-500 dark:text-slate-400 whitespace-nowrap">
              · C3–C6 人声音域
            </span>
          )}

          {/* Fixed-height Horizontal Key-Width Zoom */}
          <div className="inline-flex items-center gap-0.5 rounded-lg bg-[#ECE7DC] dark:bg-[#0E1116] px-1 py-0.5 border border-stone-900/[0.08] dark:border-white/[0.08] ml-0.5">
            <button
              type="button"
              onClick={() => handleZoomKeyWidth(-8)}
              disabled={whiteKeyWidth <= MIN_KEY_WIDTH}
              title="缩小琴键（同屏显示更多键）"
              aria-label="缩小琴键"
              className="p-1.5 text-stone-700 dark:text-slate-300 hover:text-stone-900 dark:hover:text-white disabled:opacity-30"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span
              title="当前屏幕约显示白键数"
              className="px-1 text-[11px] font-mono-tabular text-stone-700 dark:text-slate-300 whitespace-nowrap"
            >
              {visibleWhiteCount}键
            </span>
            <button
              type="button"
              onClick={() => handleZoomKeyWidth(8)}
              disabled={whiteKeyWidth >= MAX_KEY_WIDTH}
              title="放大琴键（高度不变，更防误触）"
              aria-label="放大琴键"
              className="p-1.5 text-stone-700 dark:text-slate-300 hover:text-stone-900 dark:hover:text-white disabled:opacity-30"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Standard A4 & Sustain & Mute */}
          <button
            type="button"
            onPointerDown={() => triggerNoteDown(a4Key)}
            onPointerUp={() => triggerNoteUp(a4Key.midi)}
            onPointerLeave={() => triggerNoteUp(a4Key.midi)}
            className="min-h-[32px] rounded-md bg-[#F5F2EB] dark:bg-[#0E1116] border border-stone-900/[0.12] dark:border-white/[0.1] px-2 py-1 text-[11px] font-mono-tabular text-stone-800 dark:text-slate-200 hover:border-[#3B5BDB]/60 dark:hover:border-[#4F6DF5]/60 hover:text-stone-950 dark:hover:text-white transition-colors whitespace-nowrap"
          >
            A4
          </button>

          <button
            type="button"
            onClick={() => setSustainEnabled((v) => !v)}
            className={`min-h-[32px] rounded-md px-2 py-1 text-[11px] font-medium border transition-colors whitespace-nowrap ${
              sustainEnabled
                ? 'bg-[#3B5BDB]/12 border-[#3B5BDB]/45 text-[#2B46B5] dark:bg-[#4F6DF5]/20 dark:border-[#4F6DF5]/50 dark:text-[#9CB0FF]'
                : 'bg-[#F5F2EB] border-stone-900/[0.12] text-stone-600 hover:text-stone-900 dark:bg-[#0E1116] dark:border-white/[0.1] dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            延音{sustainEnabled ? '开' : '关'}
          </button>

          <button
            type="button"
            onClick={stopAllNotes}
            title="立即止音"
            aria-label="立即止音"
            className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-md bg-[#F5F2EB] dark:bg-[#0E1116] border border-stone-900/[0.12] dark:border-white/[0.1] text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-white transition-colors"
          >
            <VolumeX className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Top-Right Anchored Collapse Button (Aligned cleanly at upper-right of the keyboard) */}
        <button
          type="button"
          onClick={() => {
            stopAllNotes();
            onClose();
          }}
          className="min-h-[34px] inline-flex items-center gap-1 rounded-lg bg-[#E4DDD0] dark:bg-[#232B38] border border-stone-900/[0.08] dark:border-white/[0.08] px-3 py-1 text-xs font-semibold text-stone-900 dark:text-slate-100 hover:bg-[#DBD3C3] dark:hover:bg-[#2F394B] transition-colors whitespace-nowrap shrink-0 self-start"
        >
          <ChevronDown className="h-3.5 w-3.5" />
          <span>收起</span>
        </button>
      </div>

      {/* Row 2: Interactive Horizontal Drag Scrubber & Quick Octave Selector (Zero accidental note presses!) */}
      <div className="px-3 sm:px-4 pt-2 pb-1.5 flex items-center gap-2">
        <button
          type="button"
          onClick={() => nudgeScroll(-1)}
          disabled={!canScroll || scrollMetrics.scrollLeft <= 2}
          aria-label="向左切换低音区"
          className="h-7 w-7 inline-flex items-center justify-center rounded-md bg-[#F5F2EB] dark:bg-[#0E1116] border border-stone-900/[0.1] dark:border-white/[0.08] text-stone-700 dark:text-slate-300 hover:text-stone-900 dark:hover:text-white disabled:opacity-25 shrink-0"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>

        {/* Draggable Octave Overview Bar */}
        <div
          ref={trackBarRef}
          onPointerDown={handleScrubberPointerDown}
          onPointerMove={handleScrubberPointerMove}
          onPointerUp={handleScrubberPointerUp}
          onPointerCancel={handleScrubberPointerUp}
          style={{ touchAction: 'none' }}
          title="左右拖动滑块切换音区"
          className="relative flex-1 h-7 rounded-md bg-[#ECE7DC] dark:bg-[#0B0E13] border border-stone-900/[0.1] dark:border-white/[0.08] overflow-hidden cursor-grab active:cursor-grabbing select-none"
        >
          {/* Octave Reference Markers along the track */}
          <div className="pointer-events-none absolute inset-0 flex items-center justify-between px-2.5 text-[10px] font-mono-tabular text-stone-500 dark:text-slate-500">
            <span>C3 低音</span>
            <span className="text-stone-700 dark:text-slate-400">C4 中央C</span>
            <span>C5 高音</span>
            <span>C6</span>
          </div>

          {/* Draggable Visible Viewport Thumb */}
          <div
            className="pointer-events-none absolute inset-y-0.5 rounded bg-[#3B5BDB]/20 dark:bg-[#4F6DF5]/28 border border-[#3B5BDB]/70 dark:border-[#6382FF]/75 flex items-center justify-center transition-[width] duration-100"
            style={{
              left: `${thumbLeftPct}%`,
              width: `${thumbWidthPct}%`,
            }}
          >
            <GripHorizontal className="h-3.5 w-3.5 text-[#3B5BDB] dark:text-[#C7D2FE]/90" />
          </div>
        </div>

        <button
          type="button"
          onClick={() => nudgeScroll(1)}
          disabled={
            !canScroll ||
            scrollMetrics.scrollLeft >=
              scrollMetrics.scrollWidth - scrollMetrics.clientWidth - 2
          }
          aria-label="向右切换高音区"
          className="h-7 w-7 inline-flex items-center justify-center rounded-md bg-[#F5F2EB] dark:bg-[#0E1116] border border-stone-900/[0.1] dark:border-white/[0.08] text-stone-700 dark:text-slate-300 hover:text-stone-900 dark:hover:text-white disabled:opacity-25 shrink-0"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>

        {/* Quick 1-Tap Octave Jump Buttons (Desktop/Tablet) */}
        <div className="hidden sm:inline-flex items-center gap-0.5 rounded-md bg-[#ECE7DC] dark:bg-[#0E1116] p-0.5 border border-stone-900/[0.08] dark:border-white/[0.08] shrink-0">
          {[
            { label: 'C3', whiteIdx: 0 },
            { label: 'C4', whiteIdx: 7 },
            { label: 'C5', whiteIdx: 14 },
          ].map((oct) => (
            <button
              key={oct.label}
              type="button"
              onClick={() => scrollToWhiteIndex(oct.whiteIdx)}
              className="rounded px-2 py-1 text-[11px] font-mono-tabular text-stone-700 dark:text-slate-300 hover:bg-[#FDFBF7] dark:hover:bg-[#232B38] hover:text-stone-950 dark:hover:text-white transition-colors"
            >
              {oct.label}
            </button>
          ))}
        </div>
      </div>

      {/* Row 3: Fixed-Height Zoomable & Horizontally Scrollable 37-Key Keyboard */}
      <div
        ref={scrollWrapRef}
        onScroll={syncScrollMetrics}
        className="w-full overflow-x-auto px-2 sm:px-4 pt-1 pb-3 select-none"
      >
        <div
          className="relative mx-auto h-[138px] sm:h-[148px] flex shrink-0"
          style={{ width: `${totalKeyboardWidth}px` }}
        >
          {/* 22 White Keys (C3 .. C6) */}
          {whiteKeys.map((wk) => {
            const isPressed = activeMidis.has(wk.midi);
            const isMiddleC = wk.midi === 60;
            const isCKey = wk.noteName.startsWith('C');

            return (
              <button
                key={wk.midi}
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  triggerNoteDown(wk);
                }}
                onPointerUp={() => triggerNoteUp(wk.midi)}
                onPointerLeave={() => triggerNoteUp(wk.midi)}
                onPointerCancel={() => triggerNoteUp(wk.midi)}
                style={{
                  width: `${whiteKeyWidth}px`,
                  touchAction: 'pan-x',
                }}
                className={`relative shrink-0 h-full border border-slate-300/90 rounded-b-md flex flex-col items-center justify-end pb-2 transition-colors duration-75 ${
                  isPressed
                    ? 'bg-[#4F6DF5] text-white border-[#3B59E0]'
                    : isMiddleC
                      ? 'bg-[#EEF2FF] text-slate-900 hover:bg-[#E0E7FF]'
                      : 'bg-[#F8FAFC] text-slate-700 hover:bg-white'
                }`}
              >
                {isMiddleC && !isPressed && (
                  <span className="mb-1 text-[10px] font-semibold text-[#4F6DF5]">中央C</span>
                )}
                <span
                  className={`text-xs font-mono-tabular leading-none ${
                    isPressed
                      ? 'text-white font-bold'
                      : isCKey
                        ? 'text-slate-900 font-bold'
                        : 'text-slate-600 font-medium'
                  }`}
                >
                  {wk.noteName}
                </span>
                <span
                  className={`mt-1 text-[10px] leading-none ${
                    isPressed ? 'text-white/90' : 'text-slate-400'
                  }`}
                >
                  {wk.solfege}
                </span>
              </button>
            );
          })}

          {/* 15 Black Keys Scaled Proportionally with Fixed Height */}
          {blackKeys.map((bk) => {
            const isPressed = activeMidis.has(bk.midi);
            const blackWidth = Math.round(whiteKeyWidth * 0.62);
            const leftPx = (bk.whiteIndex + 1) * whiteKeyWidth - blackWidth / 2;

            return (
              <button
                key={bk.midi}
                type="button"
                aria-label={bk.noteName}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  triggerNoteDown(bk);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  triggerNoteUp(bk.midi);
                }}
                onPointerLeave={() => triggerNoteUp(bk.midi)}
                onPointerCancel={() => triggerNoteUp(bk.midi)}
                style={{
                  left: `${leftPx}px`,
                  width: `${blackWidth}px`,
                  touchAction: 'pan-x',
                }}
                className={`absolute top-0 h-[58%] z-10 rounded-b-md border border-black/80 shadow-md flex items-end justify-center pb-1.5 transition-colors duration-75 ${
                  isPressed
                    ? 'bg-[#4F6DF5] text-white'
                    : 'bg-[#12161E] text-slate-400 hover:bg-[#1E2533]'
                }`}
              >
                <span className="text-[10px] font-mono-tabular leading-none">
                  {bk.noteName.replace(/\d+$/, '')}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
