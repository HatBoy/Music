import React, { useState } from 'react';
import { FileMusic, FileText, Sparkles, Upload, X } from 'lucide-react';
import type { RehearsalPiece } from '../types/studio';
import { formatFileSize, uid } from '../utils/format';

interface ImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportPiece: (piece: RehearsalPiece) => Promise<void>;
  onLoadDemoPiece: () => Promise<void>;
}

export function ImportModal({
  isOpen,
  onClose,
  onImportPiece,
  onLoadDemoPiece,
}: ImportModalProps) {
  const [title, setTitle] = useState('');
  const [composer, setComposer] = useState('');
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handlePdfChange = (file: File | null) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setError('请选择 PDF 格式的乐谱文件。');
      return;
    }
    setError(null);
    setPdfFile(file);
    if (!title.trim()) {
      setTitle(file.name.replace(/\.pdf$/i, ''));
    }
  };

  const handleAudioChange = (file: File | null) => {
    if (!file) return;
    setError(null);
    setAudioFile(file);
    if (!title.trim()) {
      setTitle(file.name.replace(/\.[^.]+$/, ''));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pdfFile) {
      setError('请先选择一份 PDF 乐谱。');
      return;
    }
    if (!audioFile) {
      setError('请先选择一份伴奏音频（支持 MP3 / M4A / WAV）。');
      return;
    }

    setIsSaving(true);
    setError(null);
    try {
      const [pdfData, audioData] = await Promise.all([
        pdfFile.arrayBuffer(),
        audioFile.arrayBuffer(),
      ]);

      const now = Date.now();
      const newPiece: RehearsalPiece = {
        id: uid('piece'),
        title: title.trim() || pdfFile.name.replace(/\.pdf$/i, ''),
        composer: composer.trim() || undefined,
        pdfName: pdfFile.name,
        pdfData,
        audioName: audioFile.name,
        audioData,
        audioMimeType: audioFile.type || 'audio/mpeg',
        pageCount: 1,
        autoScrollSpeed: 18,
        annotationsByPage: {},
        createdAt: now,
        updatedAt: now,
      };

      await onImportPiece(newPiece);
      setTitle('');
      setComposer('');
      setPdfFile(null);
      setAudioFile(null);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '导入文件失败，请重试。');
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
          <div>
            <h2 className="text-base font-semibold text-stone-900 dark:text-white">导入曲目与伴奏</h2>
            <p className="text-xs text-stone-500 dark:text-slate-400 mt-0.5">
              所有乐谱与伴奏均保存在本机曲目库，无需上传云端
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭导入窗口"
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-stone-500 dark:text-slate-400 hover:bg-stone-900/[0.06] dark:hover:bg-white/[0.06] hover:text-stone-900 dark:hover:text-white"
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
                placeholder="例如：茉莉花 · 声乐练习"
                className="w-full rounded-lg bg-[#F5F2EB] dark:bg-[#0E1116] border border-stone-900/[0.14] dark:border-white/[0.1] px-3 py-2 text-sm text-stone-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-slate-500 focus:border-[#3B5BDB] dark:focus:border-[#4F6DF5] focus:outline-none"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-stone-700 dark:text-slate-300">作曲 / 声部备注（可选）</span>
              <input
                type="text"
                value={composer}
                onChange={(e) => setComposer(e.target.value)}
                placeholder="例如：Soprano / 钢琴伴奏版"
                className="w-full rounded-lg bg-[#F5F2EB] dark:bg-[#0E1116] border border-stone-900/[0.14] dark:border-white/[0.1] px-3 py-2 text-sm text-stone-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-slate-500 focus:border-[#3B5BDB] dark:focus:border-[#4F6DF5] focus:outline-none"
              />
            </label>
          </div>

          {/* PDF Dropzone */}
          <label className="flex items-center gap-3.5 rounded-lg border border-dashed border-stone-900/[0.2] dark:border-white/[0.16] bg-[#F5F2EB] dark:bg-[#0E1116] p-4 cursor-pointer hover:border-[#3B5BDB]/70 dark:hover:border-[#4F6DF5]/70 transition-colors">
            <div className="h-10 w-10 rounded-lg bg-[#ECE7DC] dark:bg-[#1A2130] flex items-center justify-center shrink-0">
              <FileText className="h-5 w-5 text-[#3B5BDB] dark:text-[#7C96FF]" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium text-stone-900 dark:text-slate-100 truncate">
                {pdfFile ? pdfFile.name : '点击选择 PDF 格式乐谱'}
              </div>
              <div className="text-xs text-stone-500 dark:text-slate-400 mt-0.5">
                {pdfFile ? formatFileSize(pdfFile.size) : '支持单页或多页总谱 / 分谱（.pdf）'}
              </div>
            </div>
            <input
              type="file"
              accept="application/pdf,.pdf"
              onChange={(e) => handlePdfChange(e.target.files?.[0] ?? null)}
              className="hidden"
            />
          </label>

          {/* Audio Dropzone */}
          <label className="flex items-center gap-3.5 rounded-lg border border-dashed border-stone-900/[0.2] dark:border-white/[0.16] bg-[#F5F2EB] dark:bg-[#0E1116] p-4 cursor-pointer hover:border-[#3B5BDB]/70 dark:hover:border-[#4F6DF5]/70 transition-colors">
            <div className="h-10 w-10 rounded-lg bg-[#ECE7DC] dark:bg-[#1A2130] flex items-center justify-center shrink-0">
              <FileMusic className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium text-stone-900 dark:text-slate-100 truncate">
                {audioFile ? audioFile.name : '点击选择伴奏音频文件'}
              </div>
              <div className="text-xs text-stone-500 dark:text-slate-400 mt-0.5">
                {audioFile
                  ? formatFileSize(audioFile.size)
                  : '支持 MP3 / M4A / WAV / AAC 钢伴或范唱音轨'}
              </div>
            </div>
            <input
              type="file"
              accept="audio/*,.mp3,.wav,.m4a,.aac"
              onChange={(e) => handleAudioChange(e.target.files?.[0] ?? null)}
              className="hidden"
            />
          </label>

          {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-stone-900/[0.08] dark:border-white/[0.08]">
            <button
              type="button"
              onClick={async () => {
                setIsSaving(true);
                await onLoadDemoPiece();
                setIsSaving(false);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600 dark:text-slate-300 hover:text-stone-900 dark:hover:text-white transition-colors"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#3B5BDB] dark:text-[#7C96FF]" />
              <span>恢复内置测试曲目</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg px-4 py-2 text-xs font-medium text-stone-600 dark:text-slate-300 hover:bg-stone-900/[0.06] dark:hover:bg-white/[0.06]"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center gap-2 rounded-lg bg-[#3B5BDB] dark:bg-[#4F6DF5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#324EC2] dark:hover:bg-[#3F5DE5] disabled:opacity-50"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{isSaving ? '保存中...' : '保存'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
