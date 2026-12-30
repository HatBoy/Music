import { Download, Film, Play, Trash2, X } from 'lucide-react';
import type { TakeSegment } from '../types/studio';
import { formatTime } from '../utils/format';

interface SegmentsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  segments: TakeSegment[];
  isRecordingLocked: boolean;
  onDeleteSegmentsFrom: (index: number) => void;
  onClearAllSegments: () => void;
  onOpenExportModal: (mode: 'preview' | 'export', segmentId?: string) => void;
}

export function SegmentsDrawer({
  isOpen,
  onClose,
  segments,
  isRecordingLocked,
  onDeleteSegmentsFrom,
  onClearAllSegments,
  onOpenExportModal,
}: SegmentsDrawerProps) {
  if (!isOpen) return null;

  const totalDuration = segments.reduce((sum, s) => sum + s.durationSec, 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 dark:bg-black/70 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="已录分段管理"
        className="w-full sm:max-w-md rounded-t-2xl sm:rounded-xl bg-[#FDFBF7] dark:bg-[#161B22] border-t sm:border border-stone-900/[0.12] dark:border-white/[0.12] shadow-2xl overflow-hidden flex flex-col max-h-[82dvh] pb-safe no-touch-callout"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden flex justify-center pt-2.5 pb-0.5">
          <div className="w-10 h-1 rounded-full bg-stone-300 dark:bg-slate-600" />
        </div>

        {/* Header */}
        <div className="shrink-0 flex items-center justify-between px-5 py-3.5 border-b border-stone-900/[0.08] dark:border-white/[0.08]">
          <div>
            <h2 className="text-base font-semibold text-stone-900 dark:text-white">
              已录分段 ({segments.length})
            </h2>
            {segments.length > 0 && (
              <p className="text-xs font-mono-tabular text-stone-500 dark:text-slate-400 mt-0.5">
                累计有效时长 {formatTime(totalDuration)}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            {segments.length > 0 && (
              <button
                type="button"
                disabled={isRecordingLocked}
                onClick={onClearAllSegments}
                className="text-xs text-stone-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 disabled:opacity-40 transition-colors px-2 py-1"
              >
                清空重来
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭分段管理"
              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-stone-500 dark:text-slate-400 hover:bg-stone-900/[0.06] dark:hover:bg-white/[0.06] hover:text-stone-900 dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {segments.length === 0 ? (
            <div className="py-10 text-center space-y-1.5">
              <p className="text-sm font-medium text-stone-700 dark:text-slate-300">暂无已保留的视频分段</p>
              <p className="text-xs text-stone-500 dark:text-slate-500">
                在主界面点击「开启录制」并暂停确认后，每一段录像将按顺序汇总到这里。
              </p>
            </div>
          ) : (
            segments.map((seg, idx) => (
              <div
                key={seg.id}
                className="flex items-center justify-between gap-2 rounded-lg bg-[#F5F2EB] dark:bg-[#0E1116] px-3.5 py-2.5 border border-stone-900/[0.08] dark:border-white/[0.07]"
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-stone-900 dark:text-slate-100">
                    分段 {idx + 1}
                    <span className="mx-1.5 text-stone-400 dark:text-slate-600">·</span>
                    <span className="font-mono-tabular text-stone-600 dark:text-slate-400">
                      {formatTime(seg.startSec)} – {formatTime(seg.endSec)}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono-tabular text-stone-500 dark:text-slate-500 mt-0.5">
                    时长 {seg.durationSec.toFixed(1)}s · 起始第 {seg.pdfPage} 页
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenExportModal('preview', seg.id);
                    }}
                    title="试看此分段"
                    className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg text-stone-600 dark:text-slate-300 hover:bg-stone-900/[0.07] dark:hover:bg-white/[0.08] hover:text-stone-900 dark:hover:text-white transition-colors"
                  >
                    <Play className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={isRecordingLocked}
                    onClick={() => onDeleteSegmentsFrom(idx)}
                    title="删除此段及后续分段并退回此处"
                    className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg text-stone-500 dark:text-slate-400 hover:bg-red-500/15 hover:text-red-600 dark:hover:text-red-400 disabled:opacity-35 transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer Actions */}
        {segments.length > 0 && (
          <div className="shrink-0 p-4 border-t border-stone-900/[0.08] dark:border-white/[0.08] grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={isRecordingLocked}
              onClick={() => {
                onClose();
                onOpenExportModal('preview');
              }}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#E4DDD0] dark:bg-[#232B38] px-3 py-2 text-xs font-semibold text-stone-900 dark:text-slate-100 hover:bg-[#DBD3C3] dark:hover:bg-[#2F394B] disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <Film className="h-4 w-4" />
              <span>连播预览全曲</span>
            </button>
            <button
              type="button"
              disabled={isRecordingLocked}
              onClick={() => {
                onClose();
                onOpenExportModal('export');
              }}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#3B5BDB] dark:bg-[#4F6DF5] px-3 py-2 text-xs font-semibold text-white hover:bg-[#324EC2] dark:hover:bg-[#3F5DE5] disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <Download className="h-4 w-4" />
              <span>合并导出视频</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
