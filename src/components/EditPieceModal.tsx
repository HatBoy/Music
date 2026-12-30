import React, { useEffect, useState } from 'react';
import { Check, FileMusic, FileText, RefreshCw, X } from 'lucide-react';
import type { RehearsalPiece } from '../types/studio';
import { formatFileSize } from '../utils/format';

export interface PieceEditPayload {
  id: string;
  title: string;
  composer?: string;
  newPdf?: {
    name: string;
    data: ArrayBuffer;
  };
  clearAnnotationsOnPdfReplace: boolean;
  newAudio?: {
    name: string;
    data: ArrayBuffer;
    mimeType: string;
  };
}

interface EditPieceModalProps {
  piece: RehearsalPiece | null;
  isOpen: boolean;
  isCurrentActive: boolean;
  onClose: () => void;
  onSaveEdit: (payload: PieceEditPayload) => Promise<void>;
}

export function EditPieceModal({
  piece,
  isOpen,
  isCurrentActive,
  onClose,
  onSaveEdit,
}: EditPieceModalProps) {
  const [title, setTitle] = useState('');
  const [composer, setComposer] = useState('');
  const [newPdfFile, setNewPdfFile] = useState<File | null>(null);
  const [newAudioFile, setNewAudioFile] = useState<File | null>(null);
  const [clearAnnotations, setClearAnnotations] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && piece) {
      setTitle(piece.title);
      setComposer(piece.composer ?? '');
      setNewPdfFile(null);
      setNewAudioFile(null);
      setClearAnnotations(true);
      setError(null);
    }
  }, [isOpen, piece]);

  if (!isOpen || !piece) return null;

  const existingStrokeCount = Object.values(piece.annotationsByPage || {}).reduce(
    (acc, list) => acc + list.length,
    0
  );

  const handlePdfChange = (file: File | null) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setError('请选择 PDF 格式的乐谱文件。');
      return;
    }
    setError(null);
    setNewPdfFile(file);
  };

  const handleAudioChange = (file: File | null) => {
    if (!file) return;
    setError(null);
    setNewAudioFile(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('请填写曲目名称。');
      return;
    }

    setIsSaving(true);
    setError(null);
    try {
      const [newPdfBuf, newAudioBuf] = await Promise.all([
        newPdfFile ? newPdfFile.arrayBuffer() : Promise.resolve(null),
        newAudioFile ? newAudioFile.arrayBuffer() : Promise.resolve(null),
      ]);

      await onSaveEdit({
        id: piece.id,
        title: trimmedTitle,
        composer: composer.trim() || undefined,
        newPdf:
          newPdfFile && newPdfBuf
            ? { name: newPdfFile.name, data: newPdfBuf }
            : undefined,
        clearAnnotationsOnPdfReplace: Boolean(newPdfFile && clearAnnotations),
        newAudio:
          newAudioFile && newAudioBuf
            ? {
                name: newAudioFile.name,
                data: newAudioBuf,
                mimeType: newAudioFile.type || 'audio/mpeg',
              }
            : undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存修改失败，请重试。');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 dark:bg-black/70 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl bg-[#FDFBF7] dark:bg-[#161B22] border border-stone-900/[0.12] dark:border-white/[0.1] shadow-2xl overflow-y-auto max-h-[90dvh] pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-900/[0.08] dark:border-white/[0.08]">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-stone-900 dark:text-white truncate">
              编辑曲目信息
            </h2>
            <p className="text-xs text-stone-500 dark:text-slate-400 mt-0.5">
              可修改名称备注，或单独替换 PDF 乐谱与伴奏音频
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭编辑窗口"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-stone-500 dark:text-slate-400 hover:bg-stone-900/[0.06] dark:hover:bg-white/[0.06] hover:text-stone-900 dark:hover:text-white shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-stone-700 dark:text-slate-300">曲目名称</span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="输入曲目名称"
                className="w-full rounded-lg bg-[#F5F2EB] dark:bg-[#0E1116] border border-stone-900/[0.14] dark:border-white/[0.1] px-3 py-2.5 text-sm text-stone-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-slate-500 focus:border-[#3B5BDB] dark:focus:border-[#4F6DF5] focus:outline-none"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-stone-700 dark:text-slate-300">作曲 / 声部备注（可选）</span>
              <input
                type="text"
                value={composer}
                onChange={(e) => setComposer(e.target.value)}
                placeholder="例如：Soprano / 钢琴伴奏版"
                className="w-full rounded-lg bg-[#F5F2EB] dark:bg-[#0E1116] border border-stone-900/[0.14] dark:border-white/[0.1] px-3 py-2.5 text-sm text-stone-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-slate-500 focus:border-[#3B5BDB] dark:focus:border-[#4F6DF5] focus:outline-none"
              />
            </label>
          </div>

          {/* Optional PDF Replacement */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-stone-700 dark:text-slate-300">
                PDF 乐谱（不选则保持原文件）
              </span>
              {newPdfFile && (
                <button
                  type="button"
                  onClick={() => setNewPdfFile(null)}
                  className="text-xs text-stone-500 hover:text-stone-900 dark:text-slate-400 dark:hover:text-white whitespace-nowrap"
                >
                  撤销替换
                </button>
              )}
            </div>
            <label className="flex items-center gap-3.5 rounded-lg border border-dashed border-stone-900/[0.2] dark:border-white/[0.16] bg-[#F5F2EB] dark:bg-[#0E1116] p-3.5 cursor-pointer hover:border-[#3B5BDB]/70 dark:hover:border-[#4F6DF5]/70 transition-colors">
              <div className="h-10 w-10 rounded-lg bg-[#ECE7DC] dark:bg-[#1A2130] flex items-center justify-center shrink-0">
                <FileText className="h-5 w-5 text-[#3B5BDB] dark:text-[#7C96FF]" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-stone-900 dark:text-slate-100 truncate">
                  {newPdfFile ? `将替换为：${newPdfFile.name}` : piece.pdfName}
                </div>
                <div className="text-xs text-stone-500 dark:text-slate-400 mt-0.5 font-mono-tabular">
                  {newPdfFile
                    ? `新文件 ${formatFileSize(newPdfFile.size)}`
                    : `当前 ${formatFileSize(piece.pdfData.byteLength)} · 点击选择新 PDF 替换`}
                </div>
              </div>
              <RefreshCw className="h-4 w-4 text-stone-400 dark:text-slate-500 shrink-0" />
              <input
                type="file"
                accept="application/pdf,.pdf"
                onChange={(e) => handlePdfChange(e.target.files?.[0] ?? null)}
                className="hidden"
              />
            </label>

            {newPdfFile && existingStrokeCount > 0 && (
              <label className="flex items-start gap-2.5 rounded-lg bg-[#ECE7DC]/70 dark:bg-[#1D242E] px-3.5 py-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={clearAnnotations}
                  onChange={(e) => setClearAnnotations(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-stone-400 text-[#3B5BDB] focus:ring-[#3B5BDB] shrink-0"
                />
                <span className="text-xs text-stone-700 dark:text-slate-200 leading-relaxed">
                  同时清空原有 {existingStrokeCount} 处谱面手写标注（推荐勾选，避免新旧谱页码错位；取消勾选则保留原标注）
                </span>
              </label>
            )}
          </div>

          {/* Optional Audio Replacement */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-stone-700 dark:text-slate-300">
                伴奏音频（不选则保持原文件）
              </span>
              {newAudioFile && (
                <button
                  type="button"
                  onClick={() => setNewAudioFile(null)}
                  className="text-xs text-stone-500 hover:text-stone-900 dark:text-slate-400 dark:hover:text-white whitespace-nowrap"
                >
                  撤销替换
                </button>
              )}
            </div>
            <label className="flex items-center gap-3.5 rounded-lg border border-dashed border-stone-900/[0.2] dark:border-white/[0.16] bg-[#F5F2EB] dark:bg-[#0E1116] p-3.5 cursor-pointer hover:border-[#3B5BDB]/70 dark:hover:border-[#4F6DF5]/70 transition-colors">
              <div className="h-10 w-10 rounded-lg bg-[#ECE7DC] dark:bg-[#1A2130] flex items-center justify-center shrink-0">
                <FileMusic className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-stone-900 dark:text-slate-100 truncate">
                  {newAudioFile ? `将替换为：${newAudioFile.name}` : piece.audioName}
                </div>
                <div className="text-xs text-stone-500 dark:text-slate-400 mt-0.5 font-mono-tabular">
                  {newAudioFile
                    ? `新文件 ${formatFileSize(newAudioFile.size)}`
                    : `当前 ${formatFileSize(piece.audioData.byteLength)} · 点击选择新音频替换`}
                </div>
              </div>
              <RefreshCw className="h-4 w-4 text-stone-400 dark:text-slate-500 shrink-0" />
              <input
                type="file"
                accept="audio/*,.mp3,.wav,.m4a,.aac"
                onChange={(e) => handleAudioChange(e.target.files?.[0] ?? null)}
                className="hidden"
              />
            </label>
          </div>

          {isCurrentActive && (newPdfFile || newAudioFile) && (
            <p className="text-xs text-stone-500 dark:text-slate-400">
              该曲目正在排练中：保存替换后将自动重新加载排练台的乐谱或伴奏。
            </p>
          )}

          {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-900/[0.08] dark:border-white/[0.08]">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] rounded-lg px-4 py-2 text-xs font-medium text-stone-600 dark:text-slate-300 hover:bg-stone-900/[0.06] dark:hover:bg-white/[0.06] whitespace-nowrap"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="min-h-[42px] inline-flex items-center gap-1.5 rounded-lg bg-[#3B5BDB] dark:bg-[#4F6DF5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#324EC2] dark:hover:bg-[#3F5DE5] disabled:opacity-50 whitespace-nowrap"
            >
              <Check className="h-3.5 w-3.5" />
              <span>{isSaving ? '保存中...' : '保存修改'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
