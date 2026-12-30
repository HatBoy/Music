import type { TakeSegment } from '../types/studio';
import { getBestRecorderMimeType } from './format';
import {
  createResilientMediaRecorder,
  resumeAudioContextSafely,
  startMediaRecorderCompat,
} from './mobilePlatform';
import { isNativeApp, stitchSegmentsNatively } from './nativeBridge';

export interface StitchProgress {
  percent: number;
  currentSegmentIndex: number;
  totalSegments: number;
  stageLabel: string;
}

export interface StitchedVideoResult {
  blob: Blob | null;
  nativeFilePath?: string;
  url: string;
  mimeType: string;
  extension: string;
  totalDurationSec: number;
  sizeBytes: number;
  usedNativeEngine: boolean;
}

/**
 * Stitches multiple recorded TakeSegments into one continuous, single-header video file
 * with clean uninterrupted timestamps and synced audio using offscreen Canvas + Web Audio.
 * Hardened for iOS Safari & Android Chrome:
 * - Mounts the hidden decoding <video> inside DOM (required by iOS WebKit to decode frames + audio)
 * - Uses resilient MediaRecorder options & iOS-safe single-moov MP4 finalization
 * - Single-segment sessions bypass re-encoding for instant zero-loss export
 */
export async function stitchTakeSegments(
  segments: TakeSegment[],
  onProgress?: (progress: StitchProgress) => void,
  preUnlockedAudioCtx?: AudioContext | null
): Promise<StitchedVideoResult> {
  if (segments.length === 0) {
    throw new Error('当前没有可供导出的录像分段');
  }

  const totalDurationSec = segments.reduce((acc, s) => acc + Math.max(0.1, s.durationSec), 0);

  // Instant 0-wait passthrough for single segment
  if (segments.length === 1) {
    const only = segments[0];
    const ext = only.mimeType.includes('mp4') ? 'mp4' : 'webm';
    onProgress?.({
      percent: 100,
      currentSegmentIndex: 1,
      totalSegments: 1,
      stageLabel: '单分段无损直出完成',
    });
    return {
      blob: only.blob,
      url: URL.createObjectURL(only.blob),
      mimeType: only.mimeType || 'video/webm',
      extension: ext,
      totalDurationSec,
      sizeBytes: only.blob.size,
      usedNativeEngine: false,
    };
  }

  // Native App Fast Path: AVFoundation (iOS) / MediaMuxer (Android) lossless multi-segment stitching
  if (isNativeApp()) {
    try {
      const nativeRes = await stitchSegmentsNatively(
        segments.map((s) => ({ blob: s.blob, mimeType: s.mimeType })),
        (ev) => {
          onProgress?.({
            percent: ev.percent,
            currentSegmentIndex: segments.length,
            totalSegments: segments.length,
            stageLabel: ev.stageLabel,
          });
        }
      );

      onProgress?.({
        percent: 100,
        currentSegmentIndex: segments.length,
        totalSegments: segments.length,
        stageLabel: nativeRes.lossless ? '原生秒级无损合并完成' : '原生硬件合并完成',
      });

      return {
        blob: null,
        nativeFilePath: nativeRes.outputPath,
        url: nativeRes.previewUrl,
        mimeType: nativeRes.mimeType || 'video/mp4',
        extension: 'mp4',
        totalDurationSec: nativeRes.durationSec > 0 ? nativeRes.durationSec : totalDurationSec,
        sizeBytes: nativeRes.sizeBytes,
        usedNativeEngine: true,
      };
    } catch {
      // Incompatible codec/container on some Android builds -> gracefully fall back to Web stitcher
      onProgress?.({
        percent: 5,
        currentSegmentIndex: 1,
        totalSegments: segments.length,
        stageLabel: '切换至兼容模式合并分段...',
      });
    }
  }

  const { mimeType, extension } = getBestRecorderMimeType();

  // Mount hidden video element into DOM so iOS Safari/WKWebView reliably decodes video + Web Audio
  const video = document.createElement('video');
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.setAttribute('webkit-playsinline', '');
  video.muted = false;
  video.preload = 'auto';
  video.style.position = 'fixed';
  video.style.left = '-9999px';
  video.style.top = '0';
  video.style.width = '2px';
  video.style.height = '2px';
  video.style.opacity = '0.001';
  video.style.pointerEvents = 'none';
  document.body.appendChild(video);

  const ownsAudioCtx = !preUnlockedAudioCtx;
  const AudioCtxCtor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = preUnlockedAudioCtx ?? new AudioCtxCtor();

  let combinedStream: MediaStream | null = null;
  let recorder: MediaRecorder | null = null;
  let rafId = 0;
  let isDrawing = true;

  try {
    // Probe first segment dimensions
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error('无法解码第一个分段视频'));
      video.src = segments[0].url;
      video.load();
    });

    const width = video.videoWidth || 1280;
    const height = video.videoHeight || 720;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx2d = canvas.getContext('2d');
    if (!ctx2d) {
      throw new Error('浏览器不支持 Canvas 2D 合成');
    }

    await resumeAudioContextSafely(audioCtx, 'playback');
    const sourceNode = audioCtx.createMediaElementSource(video);
    const audioDest = audioCtx.createMediaStreamDestination();
    sourceNode.connect(audioDest);

    if (typeof canvas.captureStream !== 'function') {
      throw new Error('当前浏览器版本不支持多段画面合成，请使用下方按钮逐段保存');
    }

    const canvasStream = canvas.captureStream(30);
    const combinedTracks = [
      ...canvasStream.getVideoTracks(),
      ...audioDest.stream.getAudioTracks(),
    ];
    combinedStream = new MediaStream(combinedTracks);

    recorder = createResilientMediaRecorder(combinedStream, mimeType, 3_000_000, 128_000);
    const chunks: Blob[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        chunks.push(ev.data);
      }
    };

    let elapsedBeforeCurrent = 0;

    const drawLoop = () => {
      if (!isDrawing) return;
      if (video.readyState >= 2) {
        ctx2d.drawImage(video, 0, 0, width, height);
      }
      rafId = requestAnimationFrame(drawLoop);
    };

    const stopPromise = new Promise<Blob>((resolve, reject) => {
      if (!recorder) {
        reject(new Error('录像合成器未初始化'));
        return;
      }
      recorder.onstop = () => {
        const outType = recorder?.mimeType || mimeType || 'video/webm';
        resolve(new Blob(chunks, { type: outType }));
      };
      recorder.onerror = () => reject(new Error('视频分段合并编码失败'));
    });

    startMediaRecorderCompat(recorder, recorder.mimeType || mimeType);
    drawLoop();

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      onProgress?.({
        percent: Math.min(99, Math.round((elapsedBeforeCurrent / totalDurationSec) * 100)),
        currentSegmentIndex: i + 1,
        totalSegments: segments.length,
        stageLabel: `正在无缝合并分段 ${i + 1} / ${segments.length}`,
      });

      await new Promise<void>((resolve, reject) => {
        const handleTimeUpdate = () => {
          const currentTotal = elapsedBeforeCurrent + video.currentTime;
          onProgress?.({
            percent: Math.min(99, Math.round((currentTotal / totalDurationSec) * 100)),
            currentSegmentIndex: i + 1,
            totalSegments: segments.length,
            stageLabel: `正在无缝合并分段 ${i + 1} / ${segments.length}`,
          });
        };

        const cleanupListeners = () => {
          video.removeEventListener('timeupdate', handleTimeUpdate);
          video.onended = null;
          video.onerror = null;
        };

        video.addEventListener('timeupdate', handleTimeUpdate);
        video.onended = () => {
          cleanupListeners();
          resolve();
        };
        video.onerror = () => {
          cleanupListeners();
          reject(new Error(`读取分段 ${i + 1} 失败`));
        };

        video.src = seg.url;
        video.currentTime = 0;
        video.play().catch((err) => {
          cleanupListeners();
          if (err instanceof Error && err.name === 'NotAllowedError') {
            reject(new Error('系统自动播放拦截：请点击下方“开始合并视频”按钮以继续合成'));
          } else {
            reject(err);
          }
        });
      });

      elapsedBeforeCurrent += seg.durationSec;
    }

    isDrawing = false;
    cancelAnimationFrame(rafId);
    if (recorder.state !== 'inactive') {
      try {
        if (recorder.state === 'recording') {
          recorder.requestData();
        }
      } catch {
        // Ignore if unsupported
      }
      recorder.stop();
    }

    const finalBlob = await stopPromise;

    onProgress?.({
      percent: 100,
      currentSegmentIndex: segments.length,
      totalSegments: segments.length,
      stageLabel: '完整视频合并完成',
    });

    const resolvedMime = finalBlob.type || mimeType || 'video/webm';
    const resolvedExt = resolvedMime.includes('mp4') ? 'mp4' : extension;

    return {
      blob: finalBlob,
      url: URL.createObjectURL(finalBlob),
      mimeType: resolvedMime,
      extension: resolvedExt,
      totalDurationSec,
      sizeBytes: finalBlob.size,
      usedNativeEngine: false,
    };
  } finally {
    isDrawing = false;
    cancelAnimationFrame(rafId);
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // ignore
      }
    }
    combinedStream?.getTracks().forEach((t) => t.stop());
    if (ownsAudioCtx) {
      await audioCtx.close().catch(() => {});
    }
    video.pause();
    video.src = '';
    video.load();
    if (video.parentNode) {
      video.parentNode.removeChild(video);
    }
  }
}
