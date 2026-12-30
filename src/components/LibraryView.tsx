import { FileMusic, Play, Trash2, Upload } from 'lucide-react';
import type { RehearsalPiece } from '../types/studio';
import { formatDateShort, formatFileSize } from '../utils/format';

interface LibraryViewProps {
  pieces: RehearsalPiece[];
  activePieceId: string | null;
  onSelectPiece: (pieceId: string) => void;
  onDeletePiece: (pieceId: string) => void;
  onOpenImport: () => void;
}

export function LibraryView({
  pieces,
  activePieceId,
  onSelectPiece,
  onDeletePiece,
  onOpenImport,
}: LibraryViewProps) {
  return (
    <main className="flex-1 overflow-y-auto bg-[#F5F2EB] dark:bg-[#0E1116]">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-7 sm:py-8 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-stone-900/[0.08] dark:border-white/[0.08] pb-5">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-stone-900 dark:text-white">
              本地排练曲目库
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-stone-500 dark:text-slate-400">
              共 {pieces.length} 首曲目 · PDF 乐谱、伴奏与谱面标注保存在本机，可批量导入后在此任选曲目进入排练。
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenImport}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B5BDB] dark:bg-[#4F6DF5] px-3.5 py-2 text-xs sm:text-sm font-semibold text-white transition-colors duration-150 hover:bg-[#324EC2] dark:hover:bg-[#3F5DE5] active:scale-[0.98] whitespace-nowrap shrink-0 min-h-[38px]"
          >
            <Upload className="h-4 w-4 shrink-0" />
            <span>导入曲目</span>
          </button>
        </div>

        {pieces.length === 0 ? (
          <div className="rounded-xl border border-stone-900/[0.08] dark:border-white/[0.08] bg-[#FDFBF7] dark:bg-[#161B22] py-16 px-6 text-center space-y-4">
            <FileMusic className="h-10 w-10 text-stone-400 dark:text-slate-500 mx-auto" />
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-stone-800 dark:text-slate-200">曲目库暂无文件</h2>
              <p className="text-xs text-stone-500 dark:text-slate-400">
                导入 PDF 乐谱与伴奏音频保存至本地曲目库，随后点击列表即可进入排练录制。
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenImport}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B5BDB] dark:bg-[#4F6DF5] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#324EC2] dark:hover:bg-[#3F5DE5]"
            >
              <Upload className="h-4 w-4" />
              <span>导入曲目</span>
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
                      <div className="text-xs text-stone-600 dark:text-slate-300 truncate">{piece.composer}</div>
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
                      className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                        isCurrent
                          ? 'bg-[#E4DDD0] text-stone-900 hover:bg-[#DBD3C3] dark:bg-[#232B38] dark:text-slate-100 dark:hover:bg-[#2E3849]'
                          : 'bg-[#3B5BDB] text-white hover:bg-[#324EC2] dark:bg-[#4F6DF5] dark:hover:bg-[#3F5DE5]'
                      }`}
                    >
                      <Play className="h-3.5 w-3.5" />
                      <span>{isCurrent ? '继续排练' : '进入排练'}</span>
                    </button>
                    {pieces.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeletePiece(piece.id)}
                        aria-label={`删除 ${piece.title}`}
                        className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-stone-500 dark:text-slate-400 hover:bg-red-500/15 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
