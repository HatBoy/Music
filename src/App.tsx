import { useCallback, useEffect, useRef, useState } from 'react';
import { Piano } from 'lucide-react';
import { CameraMonitorPanel } from './components/CameraMonitorPanel';
import { CompactStudioControls } from './components/CompactStudioControls';
import { EditPieceModal, type PieceEditPayload } from './components/EditPieceModal';
import { ExportStitchModal } from './components/ExportStitchModal';
import { FloatingCameraPiP } from './components/FloatingCameraPiP';
import { ImportModal } from './components/ImportModal';
import { InstantReviewOverlay } from './components/InstantReviewOverlay';
import { LibraryView } from './components/LibraryView';
import { PdfScoreStage, type PdfScoreStageHandle } from './components/PdfScoreStage';
import { SegmentsDrawer } from './components/SegmentsDrawer';
import { SettingsModal, type SettingsTabId } from './components/SettingsModal';
import { TopBar } from './components/TopBar';
import { VocalPianoDrawer } from './components/VocalPianoDrawer';
import { useAcousticEngine } from './hooks/useAcousticEngine';
import { useDeviceLayout } from './hooks/useDeviceLayout';
import { useTheme } from './hooks/useTheme';
import { useWakeLock } from './hooks/useWakeLock';
import type { AnnotationStroke, RehearsalPiece, ViewTab } from './types/studio';
import { deletePieceById, loadAllPieces, savePiece } from './utils/libraryDb';
import { formatTime } from './utils/format';
import { initNativeShellUi } from './utils/nativeBridge';

export default function App() {
  const { layout: deviceLayout } = useDeviceLayout();
  const {
    themeMode,
    resolvedTheme,
    dimScoreInDark,
    setThemeMode,
    setDimScoreInDark,
  } = useTheme();
  const [activeTab, setActiveTab] = useState<ViewTab>('studio');
  const [pieces, setPieces] = useState<RehearsalPiece[]>([]);
  const [activePieceId, setActivePieceId] = useState<string | null>(null);
  const [isBootstrapping, setIsBootstrapping] = useState(true);
  const [focusMode, setFocusMode] = useState(false);
  const [pianoOpen, setPianoOpen] = useState(false);

  const [settingsModal, setSettingsModal] = useState<{
    open: boolean;
    tab: SettingsTabId;
  }>({ open: false, tab: 'appearance' });
  const [segmentsDrawerOpen, setSegmentsDrawerOpen] = useState(false);

  const [importModalOpen, setImportModalOpen] = useState(false);
  const [editingPiece, setEditingPiece] = useState<RehearsalPiece | null>(null);
  const [exportModalState, setExportModalState] = useState<{
    open: boolean;
    mode: 'preview' | 'export';
    segmentId?: string;
  }>({ open: false, mode: 'preview' });

  // Subtle ephemeral feedback toast
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const scoreStageRef = useRef<PdfScoreStageHandle | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3200);
  }, []);

  // Configure native StatusBar for active theme and fade out SplashScreen once app mounts
  const initialThemeRef = useRef(resolvedTheme);
  useEffect(() => {
    void initNativeShellUi(initialThemeRef.current);
  }, []);

  // Load local IndexedDB / Native Filesystem user pieces cleanly; purge legacy demo_* leftovers silently
  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      try {
        const stored = await loadAllPieces();
        if (cancelled) return;

        const legacyDemos = stored.filter((p) => p.id.startsWith('demo_'));
        const userPieces = stored.filter((p) => !p.id.startsWith('demo_'));

        if (legacyDemos.length > 0) {
          void Promise.all(legacyDemos.map((d) => deletePieceById(d.id).catch(() => {})));
        }

        setPieces(userPieces);
        setActivePieceId(userPieces[0]?.id ?? null);
      } catch {
        if (!cancelled) {
          setPieces([]);
          setActivePieceId(null);
        }
      } finally {
        if (!cancelled) setIsBootstrapping(false);
      }
    };

    bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  const activePiece = pieces.find((p) => p.id === activePieceId) ?? pieces[0] ?? null;

  const handleRestoreScorePosition = useCallback((pdfPage: number, scrollRatio: number) => {
    scoreStageRef.current?.restorePosition(pdfPage, scrollRatio);
  }, []);

  const engine = useAcousticEngine({
    audioData: activePiece?.audioData ?? null,
    onRestoreScorePosition: handleRestoreScorePosition,
    onRecordingError: showToast,
  });

  // Automatically keep mobile / iPad screen awake while playing accompaniment, metronome, or recording
  useWakeLock(engine.isPlaying || engine.isMetronomeTicking || engine.phase !== 'idle');

  // Automatically expand side console in tablet-landscape when pausing to review a take
  useEffect(() => {
    if (engine.phase === 'reviewing' && deviceLayout === 'tablet-landscape') {
      setFocusMode(false);
    }
  }, [engine.phase, deviceLayout]);

  // Safety guard: ensure solo metronome audition stops & focus mode exits if user leaves studio tab
  useEffect(() => {
    if (activeTab !== 'studio') {
      engine.stopMetronomeSolo();
      setFocusMode(false);
    }
  }, [activeTab, engine.stopMetronomeSolo]);

  const handleOpenSettings = useCallback((tab?: SettingsTabId) => {
    setSettingsModal((prev) => ({ open: true, tab: tab ?? prev.tab }));
  }, []);

  const handleCloseSettings = useCallback(() => {
    engine.stopMetronomeSolo();
    setSettingsModal((prev) => ({ ...prev, open: false }));
  }, [engine.stopMetronomeSolo]);

  // Persist piece field updates (annotations, scroll speed, page count)
  const updateActivePiece = useCallback(
    (updater: (prev: RehearsalPiece) => RehearsalPiece) => {
      if (!activePiece) return;
      const updated = updater(activePiece);
      setPieces((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      savePiece(updated).catch(() => {});
    },
    [activePiece]
  );

  const handleUpdateAnnotations = useCallback(
    (pageNum: number, strokes: AnnotationStroke[]) => {
      updateActivePiece((prev) => ({
        ...prev,
        annotationsByPage: {
          ...prev.annotationsByPage,
          [pageNum]: strokes,
        },
        updatedAt: Date.now(),
      }));
    },
    [updateActivePiece]
  );

  const handleChangeAutoScrollSpeed = useCallback(
    (speed: number) => {
      updateActivePiece((prev) => ({
        ...prev,
        autoScrollSpeed: speed,
        updatedAt: Date.now(),
      }));
    },
    [updateActivePiece]
  );

  const handlePageCountLoaded = useCallback(
    (count: number) => {
      if (!activePiece || activePiece.pageCount === count) return;
      updateActivePiece((prev) => ({ ...prev, pageCount: count }));
    },
    [activePiece, updateActivePiece]
  );

  const handleImportPiece = useCallback(
    async (newPiece: RehearsalPiece) => {
      await savePiece(newPiece, { forceWritePdf: true, forceWriteAudio: true }).catch(() => {});
      setPieces((prev) => [newPiece, ...prev.filter((p) => p.id !== newPiece.id)]);
      setActivePieceId((prevId) => prevId ?? newPiece.id);
      showToast(`已保存《${newPiece.title}》至曲目库`);
    },
    [showToast]
  );

  const handleSaveEditPiece = useCallback(
    async (payload: PieceEditPayload) => {
      const existing = pieces.find((p) => p.id === payload.id);
      if (!existing) return;

      const updated: RehearsalPiece = {
        ...existing,
        title: payload.title,
        composer: payload.composer,
        pdfName: payload.newPdf ? payload.newPdf.name : existing.pdfName,
        pdfData: payload.newPdf ? payload.newPdf.data : existing.pdfData,
        pageCount: payload.newPdf ? 1 : existing.pageCount,
        annotationsByPage:
          payload.newPdf && payload.clearAnnotationsOnPdfReplace
            ? {}
            : existing.annotationsByPage,
        audioName: payload.newAudio ? payload.newAudio.name : existing.audioName,
        audioData: payload.newAudio ? payload.newAudio.data : existing.audioData,
        audioMimeType: payload.newAudio ? payload.newAudio.mimeType : existing.audioMimeType,
        updatedAt: Date.now(),
      };

      await savePiece(updated, {
        forceWritePdf: Boolean(payload.newPdf),
        forceWriteAudio: Boolean(payload.newAudio),
      });

      setPieces((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));

      if (updated.id === activePiece?.id && payload.newAudio) {
        engine.pauseAccompaniment();
        engine.stopMetronomeSolo();
        engine.clearAllSegments();
      }

      showToast(`已更新曲目《${updated.title}》`);
    },
    [activePiece?.id, engine, pieces, showToast]
  );

  const handleSelectPieceFromLibrary = useCallback(
    (pieceId: string) => {
      if (pieceId !== activePieceId) {
        engine.pauseAccompaniment();
        engine.clearAllSegments();
        setActivePieceId(pieceId);
      }
      setActiveTab('studio');
    },
    [activePieceId, engine]
  );

  const handleDeletePieceFromLibrary = useCallback(
    async (pieceId: string) => {
      if (engine.phase !== 'idle') {
        showToast('正在录制中，请先停止当前录制后再删除该曲目');
        return;
      }

      const isDeletingActive = pieceId === activePiece?.id;
      if (isDeletingActive) {
        engine.pauseAccompaniment();
        engine.stopMetronomeSolo();
        engine.clearAllSegments();
      }

      await deletePieceById(pieceId).catch(() => {});
      setPieces((prev) => {
        const next = prev.filter((p) => p.id !== pieceId);
        if (isDeletingActive) {
          setActivePieceId(next[0]?.id ?? null);
        }
        return next;
      });
      showToast('已从本地曲目库删除该曲目');
    },
    [activePiece?.id, engine, showToast]
  );

  const handleBlockedDelete = useCallback(() => {
    showToast('正在录制中，请先暂停或停止当前录制后再删除曲目');
  }, [showToast]);

  // Segmented recording actions wired to PDF Score Position
  const handleStartOrContinue = useCallback(() => {
    const pos = scoreStageRef.current?.getPosition() ?? { pdfPage: 1, scrollRatio: 0 };
    engine.startOrContinueRecording(pos.pdfPage, pos.scrollRatio);
  }, [engine]);

  const handleKeepPending = useCallback(() => {
    const kept = engine.keepPendingSegment();
    if (kept) {
      showToast(`分段 ${kept.index} 已保留（至 ${formatTime(kept.endSec)}）`);
    }
  }, [engine, showToast]);

  const handleKeepAndContinue = useCallback(() => {
    const pos = scoreStageRef.current?.getPosition() ?? { pdfPage: 1, scrollRatio: 0 };
    engine.keepAndContinueRecording(pos.pdfPage, pos.scrollRatio);
  }, [engine]);

  const handleDiscardPending = useCallback(() => {
    const startSec = engine.pendingReviewSegment?.startSec ?? 0;
    engine.discardPendingSegment();
    showToast(`已删除该段，伴奏与乐谱自动回退至 ${formatTime(startSec)}`);
  }, [engine, showToast]);

  const handleDeleteSegmentsFrom = useCallback(
    (index: number) => {
      const targetSeg = engine.segments[index];
      engine.deleteSegmentsFromIndex(index);
      if (targetSeg) {
        showToast(`已删除分段 ${index + 1} 及后续内容，进度退回 ${formatTime(targetSeg.startSec)}`);
      }
    },
    [engine, showToast]
  );

  const handleOpenExportModal = useCallback(
    (mode: 'preview' | 'export', segmentId?: string) => {
      setExportModalState({ open: true, mode, segmentId });
    },
    []
  );

  const showTopBar = !(activeTab === 'studio' && focusMode);

  return (
    <div className="flex h-dvh w-screen flex-col overflow-hidden bg-[#F5F2EB] text-stone-900 dark:bg-[#0E1116] dark:text-slate-100 transition-colors duration-150">
      {showTopBar && (
        <TopBar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          onOpenSettings={() => handleOpenSettings()}
        />
      )}

      {activeTab === 'studio' && (
        <div
          className={`relative flex flex-1 min-h-0 overflow-hidden ${
            deviceLayout === 'tablet-landscape' ? 'flex-row' : 'flex-col'
          }`}
        >
          {isBootstrapping ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 text-stone-500 dark:text-slate-400">
              <div className="h-7 w-7 animate-spin rounded-full border-2 border-stone-300 dark:border-slate-700 border-t-[#3B5BDB] dark:border-t-[#4F6DF5]" />
              <p className="text-sm">正在初始化 唱谱台 排练录制工作台...</p>
            </div>
          ) : (
            <>
              {/* Dedicated PDF Score Stage: Full-screen priority on Phone & Tablet Portrait; Left Pane on Tablet Landscape */}
              <div className="flex-1 min-h-0 min-w-0 flex flex-col">
                <PdfScoreStage
                  ref={scoreStageRef}
                  deviceLayout={deviceLayout}
                  focusMode={focusMode}
                  onToggleFocusMode={() => setFocusMode((v) => !v)}
                  cameraActive={engine.diagnostics.cameraActive}
                  isRecordingLocked={engine.phase !== 'idle'}
                  onToggleCamera={() => {
                    if (engine.diagnostics.cameraActive) {
                      engine.stopDevices();
                    } else {
                      void engine.initDevices();
                    }
                  }}
                  dimScoreInDark={dimScoreInDark}
                  pdfData={activePiece?.pdfData ?? null}
                  pieceTitle={activePiece?.title ?? ''}
                  annotationsByPage={activePiece?.annotationsByPage ?? {}}
                  autoScrollSpeed={activePiece?.autoScrollSpeed ?? 18}
                  isPlaying={engine.isPlaying}
                  isRecording={engine.phase === 'recording'}
                  onChangeAutoScrollSpeed={handleChangeAutoScrollSpeed}
                  onUpdateAnnotations={handleUpdateAnnotations}
                  onPageCountLoaded={handlePageCountLoaded}
                  onOpenImport={() => setImportModalOpen(true)}
                />
              </div>

              {/* Adaptive Control Surface by Screen Size */}
              {deviceLayout === 'tablet-landscape' ? (
                !focusMode ? (
                  <div className="min-h-0 w-[332px] xl:w-[388px] shrink-0 flex flex-col">
                    <CameraMonitorPanel
                      diagnostics={engine.diagnostics}
                      config={engine.config}
                      onUpdateMetronome={engine.updateMetronome}
                      currentBeatIndex={engine.currentBeatIndex}
                      onInitDevices={engine.initDevices}
                      onStopDevices={engine.stopDevices}
                      pianoOpen={pianoOpen}
                      onTogglePiano={() => setPianoOpen((v) => !v)}
                      onOpenSettings={handleOpenSettings}
                      audioName={activePiece?.audioName ?? ''}
                      isPlaying={engine.isPlaying}
                      isDecodingAudio={engine.isDecodingAudio}
                      currentTime={engine.currentTime}
                      duration={engine.duration}
                      waveformPeaks={engine.waveformPeaks}
                      onTogglePlay={engine.togglePlayAccompaniment}
                      onSeek={engine.seekAccompaniment}
                      loopRange={engine.loopRange}
                      micLevelDb={engine.micLevelDb}
                      isClipping={engine.isClipping}
                      phase={engine.phase}
                      countdownValue={engine.countdownValue}
                      preRollRemainingSec={engine.preRollRemainingSec}
                      activeTakeElapsed={engine.activeTakeElapsed}
                      segments={engine.segments}
                      onStartOrContinue={handleStartOrContinue}
                      onPauseAndReview={engine.pauseAndReview}
                      onCancelLeadIn={engine.cancelLeadIn}
                      onDeleteSegmentsFrom={handleDeleteSegmentsFrom}
                      onClearAllSegments={engine.clearAllSegments}
                      onOpenExportModal={handleOpenExportModal}
                    />
                  </div>
                ) : (
                  /* Minimal floating controls in Focus Mode on iPad Landscape / Desktop (Zero duplicate Settings) */
                  <div className="fixed bottom-[calc(1.25rem+var(--safe-bottom))] right-[calc(1.25rem+var(--safe-right))] z-30 flex items-center gap-2 rounded-xl bg-[#FDFBF7]/95 dark:bg-[#161B22]/95 border border-stone-900/[0.12] dark:border-white/[0.14] p-2 shadow-2xl backdrop-blur-md no-touch-callout">
                    <button
                      type="button"
                      onClick={() => setPianoOpen((v) => !v)}
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-[#F5F2EB] dark:bg-[#0E1116] border border-stone-900/[0.1] dark:border-white/[0.1] px-3 py-2 text-xs font-medium text-stone-800 hover:text-stone-950 dark:text-slate-200 dark:hover:text-white whitespace-nowrap"
                    >
                      <Piano className="h-3.5 w-3.5 text-[#3B5BDB] dark:text-[#7C96FF]" />
                      <span>校音钢琴</span>
                    </button>
                    {engine.phase === 'recording' ? (
                      <button
                        type="button"
                        onClick={engine.pauseAndReview}
                        className="min-h-[40px] rounded-lg bg-stone-900 text-white hover:bg-stone-800 dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-white px-4 py-2 text-xs font-bold whitespace-nowrap"
                      >
                        暂停并回看 · {formatTime(engine.activeTakeElapsed)}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleStartOrContinue}
                        className="min-h-[40px] rounded-lg bg-[#DC2626] px-4 py-2 text-xs font-bold text-white hover:bg-[#B91C1C] whitespace-nowrap"
                      >
                        {engine.segments.length === 0
                          ? '开启录制'
                          : `继续录制 #${engine.segments.length + 1}`}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setFocusMode(false)}
                      className="min-h-[40px] rounded-lg bg-[#E4DDD0] hover:bg-[#DBD3C3] text-stone-900 dark:bg-[#232B38] dark:text-slate-200 dark:hover:bg-[#2F394B] px-3 py-2 text-xs font-medium whitespace-nowrap"
                    >
                      退出专注
                    </button>
                  </div>
                )
              ) : (
                <CompactStudioControls
                  layout={deviceLayout}
                  diagnostics={engine.diagnostics}
                  config={engine.config}
                  onUpdateMetronome={engine.updateMetronome}
                  onInitDevices={engine.initDevices}
                  onStopDevices={engine.stopDevices}
                  pianoOpen={pianoOpen}
                  onTogglePiano={() => setPianoOpen((v) => !v)}
                  onOpenSegments={() => setSegmentsDrawerOpen(true)}
                  isPlaying={engine.isPlaying}
                  currentTime={engine.currentTime}
                  duration={engine.duration}
                  waveformPeaks={engine.waveformPeaks}
                  onTogglePlay={engine.togglePlayAccompaniment}
                  onSeek={engine.seekAccompaniment}
                  phase={engine.phase}
                  countdownValue={engine.countdownValue}
                  preRollRemainingSec={engine.preRollRemainingSec}
                  segments={engine.segments}
                  onStartOrContinue={handleStartOrContinue}
                  onPauseAndReview={engine.pauseAndReview}
                  onCancelLeadIn={engine.cancelLeadIn}
                />
              )}

              {/* Universal WeChat-Style Edge-Dockable & Closable Floating Camera PiP across ALL devices */}
              <FloatingCameraPiP
                deviceLayout={deviceLayout}
                previewStream={engine.previewStream}
                diagnostics={engine.diagnostics}
                mirrorPreview={engine.config.mirrorPreview}
                onToggleMirror={() =>
                  engine.updateConfig({ mirrorPreview: !engine.config.mirrorPreview })
                }
                onCloseCamera={() => {
                  engine.stopDevices();
                  showToast('已关闭前置摄像头');
                }}
                onBlockedClose={() =>
                  showToast('录制进行中无法关闭镜头，可点击折叠图标贴边收起')
                }
                phase={engine.phase}
                countdownValue={engine.countdownValue}
                preRollRemainingSec={engine.preRollRemainingSec}
                activeTakeElapsed={engine.activeTakeElapsed}
                activeSegmentNumber={engine.segments.length + 1}
                micLevelDb={engine.micLevelDb}
                isClipping={engine.isClipping}
              />

              {/* Unified Full-Viewport Pause & Review Overlay (>=65% video stage across phones & tablets) */}
              <InstantReviewOverlay
                segment={engine.phase === 'reviewing' ? engine.pendingReviewSegment : null}
                onKeepPending={handleKeepPending}
                onKeepAndContinue={handleKeepAndContinue}
                onDiscardPending={handleDiscardPending}
              />

              {/* Slide-up C3-C6 Vocal Pitch Reference Piano Drawer */}
              <VocalPianoDrawer isOpen={pianoOpen} onClose={() => setPianoOpen(false)} />
            </>
          )}
        </div>
      )}

      {activeTab === 'library' && (
        <LibraryView
          pieces={pieces}
          activePieceId={activePiece?.id ?? null}
          isRecordingLocked={engine.phase !== 'idle'}
          onSelectPiece={handleSelectPieceFromLibrary}
          onEditPiece={(piece) => setEditingPiece(piece)}
          onDeletePiece={handleDeletePieceFromLibrary}
          onBlockedDelete={handleBlockedDelete}
          onOpenImport={() => setImportModalOpen(true)}
        />
      )}

      {/* 4-Tab Appearance & Parameter Settings Modal (Auto-stops Metronome Audition on Close) */}
      <SettingsModal
        isOpen={settingsModal.open}
        initialTab={settingsModal.tab}
        onClose={handleCloseSettings}
        themeMode={themeMode}
        resolvedTheme={resolvedTheme}
        dimScoreInDark={dimScoreInDark}
        onChangeThemeMode={setThemeMode}
        onChangeDimScoreInDark={setDimScoreInDark}
        config={engine.config}
        diagnostics={engine.diagnostics}
        onUpdateConfig={engine.updateConfig}
        onUpdateMetronome={engine.updateMetronome}
        onTapTempo={engine.tapTempo}
        metronomeSolo={engine.metronomeSolo}
        onToggleMetronomeSolo={engine.toggleMetronomeSolo}
        onStopMetronomeSolo={engine.stopMetronomeSolo}
        currentBeatIndex={engine.currentBeatIndex}
        micLevelDb={engine.micLevelDb}
        isClipping={engine.isClipping}
        currentTime={engine.currentTime}
        duration={engine.duration}
        onSeek={engine.seekAccompaniment}
        loopRange={engine.loopRange}
        onChangeLoopRange={engine.setLoopRange}
        isRecordingLocked={engine.phase !== 'idle'}
      />

      {/* Dedicated Segments Management Drawer (Phone & Tablet Portrait) */}
      <SegmentsDrawer
        isOpen={segmentsDrawerOpen}
        onClose={() => setSegmentsDrawerOpen(false)}
        segments={engine.segments}
        isRecordingLocked={engine.phase !== 'idle'}
        onDeleteSegmentsFrom={handleDeleteSegmentsFrom}
        onClearAllSegments={engine.clearAllSegments}
        onOpenExportModal={handleOpenExportModal}
      />

      {/* Import, Edit & Stitch Export Modals */}
      <ImportModal
        isOpen={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onImportPiece={handleImportPiece}
      />

      <EditPieceModal
        isOpen={editingPiece !== null}
        piece={editingPiece}
        isCurrentActive={editingPiece !== null && editingPiece.id === activePiece?.id}
        onClose={() => setEditingPiece(null)}
        onSaveEdit={handleSaveEditPiece}
      />

      <ExportStitchModal
        isOpen={exportModalState.open}
        initialMode={exportModalState.mode}
        initialSegmentId={exportModalState.segmentId}
        pieceTitle={activePiece?.title ?? '录制视频'}
        segments={engine.segments}
        onClose={() => setExportModalState((prev) => ({ ...prev, open: false }))}
      />

      {/* Ephemeral Feedback Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-[calc(5rem+var(--safe-bottom))] md:bottom-[calc(1.5rem+var(--safe-bottom))] left-1/2 -translate-x-1/2 z-50 rounded-lg bg-stone-900 text-stone-50 dark:bg-[#1E2532] dark:text-slate-100 border border-stone-950/20 dark:border-white/[0.14] px-4 py-2.5 text-xs font-medium shadow-xl whitespace-nowrap max-w-[92vw] truncate"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
