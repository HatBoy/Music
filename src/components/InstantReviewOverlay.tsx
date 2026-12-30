import { Check, Film, RotateCcw } from 'lucide-react';
import type { TakeSegment } from '../types/studio';
import { formatTime } from '../utils/format';

interface InstantReviewOverlayProps {
  segment: TakeSegment | null;
  onKeepPending: () => void;
  onKeepAndContinue: () => void;
  onDiscardPending: () => void;
}

export function InstantReviewOverlay({
  segment,
  onKeepPending,
  onKeepAndContinue,
  onDiscardPending,
}: InstantReviewOverlayProps) {
  if (!segment) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`即时回看 分段 ${segment.index}`}
      className="fixed inset-0 z-50 flex h-dvh w-screen flex-col bg-[#F5F2EB] dark:bg-[#0B0E13] pt-safe pb-safe pl-safe pr-safe no-touch-callout"
    >
      {/* Compact Top Metadata Header */}
      <header className="shrink-0 flex items-center justify-between gap-3 border-b border-stone-900/[0.08] dark:border-white/[0.08] bg-[#FDFBF7] dark:bg-[#131820] px-4 sm:px-6 h-14">
        <div className="min-w-0">
          <h2 className="text-sm sm:text-base font-semibold text-stone-900 dark:text-white truncate">
            即时回看 · 分段 {segment.index}
          </h2>
          <p className="text-xs font-mono-tabular text-stone-500 dark:text-slate-400 truncate">
            伴奏 {formatTime(segment.startSec)} – {formatTime(segment.endSec)} · 第 {segment.pdfPage} 页
          </p>
        </div>
        <span className="shrink-0 text-xs sm:text-sm font-mono-tabular font-medium text-stone-600 dark:text-slate-300">
          {segment.durationSec.toFixed(1)}s
        </span>
      </header>

      {/* Dominant Video Playback Stage (>=65% of screen height on both phones & tablets) */}
      <div className="flex-1 min-h-[65dvh] w-full bg-black flex items-center justify-center overflow-hidden px-2 py-2 sm:px-6 sm:py-4">
        <video
          key={segment.id}
          ref={(el) => {
            if (el) el.setAttribute('webkit-playsinline', 'true');
          }}
          src={segment.url}
          controls
          autoPlay
          playsInline
          className={`h-full w-full max-w-5xl object-contain bg-black rounded-lg ${
            segment.needsMirrorDisplay ? '-scale-x-100' : ''
          }`}
        />
      </div>

      {/* Bottom Ergonomic Decision Dock */}
      <footer className="shrink-0 border-t border-stone-900/[0.08] dark:border-white/[0.08] bg-[#FDFBF7] dark:bg-[#131820] px-4 sm:px-6 py-3">
        <div className="mx-auto max-w-xl space-y-2.5">
          <button
            type="button"
            onClick={onKeepAndContinue}
            className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 active:scale-[0.99] transition-all whitespace-nowrap"
          >
            <Check className="h-4 w-4 shrink-0" />
            <span>满意，保留并继续录下一段</span>
          </button>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onKeepPending}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#E4DDD0] text-stone-900 hover:bg-[#DBD3C3] dark:bg-[#232B38] dark:text-slate-100 dark:hover:bg-[#2F394B] px-3 py-2 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
            >
              <Film className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>仅保留（暂不续录）</span>
            </button>

            <button
              type="button"
              onClick={onDiscardPending}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-600/35 bg-red-500/10 text-red-700 hover:bg-red-500/18 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-300 dark:hover:bg-red-500/20 px-3 py-2 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" />
              <span>不满意，删重录</span>
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
