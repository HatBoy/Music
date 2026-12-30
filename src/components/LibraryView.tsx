import { useState } from 'react';
import { AlertTriangle, Pencil, Play, Trash2, Upload, X } from 'lucide-react';
import type { RehearsalPiece } from '../types/studio';
import { formatDateShort, formatFileSize } from '../utils/format';

interface LibraryViewProps {
  pieces: RehearsalPiece[];
  activePieceId: string | null;
  isRecordingLocked: boolean;
  onSelectPiece: (pieceId: string) => void;
  onEditPiece: (piece: RehearsalPiece) => void;
  onDeletePiece: (pieceId: string) => void | Promise<void>;
  onBlockedDelete: () => void;
  onOpenImport: () => void;
}

export function LibraryView({
  pieces,
  activePieceId,
  isRecordingLocked,
  onSelectPiece,
  onEditPiece,
  onDeletePiece,
  onBlockedDelete,
  onOpenImport,
}: LibraryViewProps) {
  const [pendingDeletePiece, setPendingDeletePiece] = useState<RehearsalPiece | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const handleRequestDelete = (piece: RehearsalPiece) => {
    if (isRecordingLocked) {
      onBlockedDelete();
      return;
    }
    setPendingDeletePiece(piece);
  };

  const handleConfirmDelete = async () => {
    if (!pendingDeletePiece || isDeleting) return;
    if (isRecordingLocked) {
      setPendingDeletePiece(null);
      onBlockedDelete();
      return;
    }
    setIsDeleting(true);
    try {
      await onDeletePiece(pendingDeletePiece.id);
      setPendingDeletePiece(null);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <main className="flex-1 overflow-y-auto bg-[#F5F2EB] dark:bg-[#0E1116]">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-5">
        <div className="border-b border-stone-900/[0.08] dark:border-white/[0.08] pb-4 space-y-1">
          <div className="flex items-center justify-between gap-3 flex-nowrap">
            <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-stone-900 dark:text-white truncate">
              本地排练曲目库
            </h1>
            <button
              type="button"
              onClick={onOpenImport}
              aria-label="导入曲目"
              title="导入曲目"
              className="min-h-[44px] min-w-[44px] -mr-1.5 inline-flex items-center justify-center rounded-xl text-stone-700 hover:bg-stone-900/[0.06] hover:text-stone-950 dark:text-slate-300 dark:hover:bg-white/[0.08] dark:hover:text-white active:scale-95 transition-colors shrink-0"
            >
              <Upload className="h-5 w-5 stroke-[1.75] shrink-0" />
            </button>
          </div>
          <p className="text-xs sm:text-sm text-stone-500 dark:text-slate-400">
            共 {pieces.length} 首曲目 · 乐谱、伴奏与标注保存在本机，可随时编辑替换或删除。
          </p>
        </div>

        {pieces.length === 0 ? (
          <div className="rounded-xl border border-stone-900/[0.07] dark:border-white/[0.07] bg-[#FDFBF7] dark:bg-[#161B22] py-14 px-6 flex flex-col items-center justify-center text-center">
            <button
              type="button"
              onClick={onOpenImport}
              aria-label="导入曲目"
              className="group flex flex-col items-center gap-3.5 focus-visible:outline-none"
            >
              <span className="h-14 w-14 rounded-2xl border border-dashed border-stone-900/[0.2] dark:border-white/[0.22] bg-[#F5F2EB] dark:bg-[#1C222D] text-stone-700 dark:text-slate-200 inline-flex items-center justify-center transition-all duration-150 group-hover:border-stone-900/40 dark:group-hover:border-white/40 group-hover:bg-[#EAE4D7] dark:group-hover:bg-[#232B3A] group-active:scale-95">
                <Upload className="h-6 w-6 stroke-[1.65]" />
              </span>
              <span className="space-y-1">
                <span className="block text-sm font-semibold text-stone-800 dark:text-slate-100">
                  点击导入曲目
                </span>
                <span className="block text-xs text-stone-500 dark:text-slate-400 max-w-xs leading-relaxed">
                  导入 PDF 乐谱与伴奏音频保存至本机，随时进入排练录制
                </span>
              </span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-stone-900/[0.07] dark:divide-white/[0.07] rounded-xl border border-stone-900/[0.08] dark:border-white/[0.08] bg-[#FDFBF7] dark:bg-[#161B22] overflow-hidden shadow-xs dark:shadow-none">
            {pieces.map((piece) => {
              const isCurrent = piece.id === activePieceId;
              const strokeCount = Object.values(piece.annotationsByPage || {}).reduce(
                (acc, list) => acc + list.length,
                0
              );
              const totalBytes = piece.pdfData.byteLength + piece.audioData.byteLength;

              return (
                <div
                  key={piece.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-5 py-4 hover:bg-stone-900/[0.025] dark:hover:bg-white/[0.02] transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                      <h3 className="text-sm sm:text-base font-semibold text-stone-900 dark:text-white truncate">
                        {piece.title}
                      </h3>
                      {isCurrent && (
                        <span className="text-xs font-medium text-[#3B5BDB] dark:text-[#7C96FF] whitespace-nowrap">
                          · 当前排练中
                        </span>
                      )}
                    </div>
                    {piece.composer && (
                      <div className="text-xs text-stone-600 dark:text-slate-300 truncate">
                        {piece.composer}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-stone-500 dark:text-slate-400">
                      <span className="truncate max-w-[200px]">{piece.pdfName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate max-w-[200px]">{piece.audioName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{piece.pageCount} 页</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{strokeCount} 处标注</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{formatFileSize(totalBytes)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">
                        更新于 {formatDateShort(piece.updatedAt)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSelectPiece(piece.id)}
                      className={`min-h-[44px] inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                        isCurrent
                          ? 'bg-[#E4DDD0] text-stone-900 hover:bg-[#DBD3C3] dark:bg-[#232B38] dark:text-slate-100 dark:hover:bg-[#2E3849]'
                          : 'bg-stone-900 text-stone-50 hover:bg-stone-800 dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-white'
                      }`}
                    >
                      <Play className="h-3.5 w-3.5 shrink-0" />
                      <span>{isCurrent ? '继续排练' : '进入排练'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onEditPiece(piece)}
                      aria-label={`编辑 ${piece.title}`}
                      title="编辑曲目名称、替换乐谱或伴奏"
                      className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1 rounded-lg border border-stone-900/[0.1] dark:border-white/[0.1] bg-[#F5F2EB] dark:bg-[#1B222C] px-2.5 text-xs font-medium text-stone-700 dark:text-slate-200 hover:bg-[#EAE4D7] dark:hover:bg-[#252E3C] transition-colors whitespace-nowrap"
                    >
                      <Pencil className="h-3.5 w-3.5 shrink-0" />
                      <span className="hidden md:inline">编辑</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleRequestDelete(piece)}
                      aria-label={`删除 ${piece.title}`}
                      title="删除曲目"
                      className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-stone-500 dark:text-slate-400 hover:bg-red-500/15 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                    >
                      <Trash2 className="h-4 w-4 shrink-0" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Delete Confirmation Dialog */}
      {pendingDeletePiece && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
          onClick={() => {
            if (!isDeleting) setPendingDeletePiece(null);
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-piece-dialog-title"
            className="w-full max-w-md rounded-xl border border-stone-900/[0.12] dark:border-white/[0.12] bg-[#FDFBF7] dark:bg-[#161B22] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-stone-900/[0.08] dark:border-white/[0.08] px-5 py-4">
              <div className="flex items-center gap-2 text-red-600 dark:text-red-400">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <h2
                  id="delete-piece-dialog-title"
                  className="text-sm font-semibold text-stone-900 dark:text-white"
                >
                  确认删除曲目
                </h2>
              </div>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setPendingDeletePiece(null)}
                aria-label="关闭弹窗"
                className="min-h-[44px] min-w-[44px] -mr-2 inline-flex items-center justify-center rounded-lg text-stone-500 dark:text-slate-400 hover:bg-stone-900/[0.06] dark:hover:bg-white/[0.06] hover:text-stone-900 dark:hover:text-white transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="px-5 py-4 space-y-2.5 text-sm text-stone-700 dark:text-slate-300">
              <p className="leading-relaxed">
                确定要从本机删除曲目
                <span className="mx-1 font-semibold text-stone-900 dark:text-white">
                  《{pendingDeletePiece.title}》
                </span>
                吗？
              </p>
              <p className="text-xs leading-relaxed text-stone-500 dark:text-slate-400">
                {pendingDeletePiece.id === activePieceId
                  ? '该曲目当前正在排练台中加载，删除后将清空当前未导出的录制分段，并永久移除本机保存的乐谱、伴奏与谱面标注。'
                  : '删除后将永久移除本机保存的 PDF 乐谱、伴奏音频与谱面手写标注，操作不可撤销。'}
              </p>
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-stone-900/[0.08] dark:border-white/[0.08] px-5 py-3.5 bg-[#F5F2EB] dark:bg-[#131820]">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setPendingDeletePiece(null)}
                className="min-h-[44px] rounded-lg px-4 py-2 text-xs font-medium text-stone-600 dark:text-slate-300 hover:text-stone-950 dark:hover:text-white transition-colors"
              >
                取消
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="min-h-[44px] rounded-lg bg-[#DC2626] px-4 py-2 text-xs font-semibold text-white hover:bg-[#B91C1C] disabled:opacity-50 transition-colors"
              >
                {isDeleting ? '正在删除...' : '确认删除'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
