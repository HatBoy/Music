/**
 * Unified Android & iOS/iPadOS Native Capability Adapter
 *
 * Centralizes mobile OS interactions (iOS AudioSession mute-switch bypass & speaker routing,
 * AudioContext interrupted-state recovery, safe-area inset measurement, and native-ready
 * video album saving) so future PWA or Capacitor packaging only extends this single layer.
 */

import {
  configureNativeAudioSession,
  isNativeApp,
  saveVideoDirectlyToNativeAlbum,
} from './nativeBridge';

export type MobileAudioSessionMode = 'playback' | 'play-and-record';

interface NavigatorWithAudioSession extends Navigator {
  audioSession?: {
    type: 'auto' | 'playback' | 'transient' | 'transient-solo' | 'ambient' | 'play-and-record';
  };
}

let silentAudioUnlocked = false;
let silentAudioEl: HTMLAudioElement | null = null;

/** Detect iPhone / iPad (including iPadOS 13+ reporting MacIntel with multi-touch). */
export function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isClassicIOS = /iPad|iPhone|iPod/i.test(ua);
  const isIPadOS =
    navigator.platform === 'MacIntel' &&
    typeof navigator.maxTouchPoints === 'number' &&
    navigator.maxTouchPoints > 1;
  return isClassicIOS || isIPadOS;
}

/**
 * Create a tiny valid 40ms silent WAV data URI for priming iOS HTML5 Media audio session
 * on iOS < 17 where navigator.audioSession is unavailable.
 */
function buildSilentWavDataUrl(): string {
  const sampleRate = 8000;
  const numSamples = 320; // 40ms
  const dataSize = numSamples * 2;
  const buf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buf);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let binary = '';
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `data:audio/wav;base64,${btoa(binary)}`;
}

/**
 * Configure iOS audio session so accompaniment, metronome, and vocal piano:
 * 1) Bypass the hardware silent/mute switch ('playback' / 'play-and-record')
 * 2) Prefer the main loudspeaker instead of the quiet phone earpiece.
 */
export function configureMobileAudioSession(mode: MobileAudioSessionMode): void {
  if (isNativeApp()) {
    void configureNativeAudioSession(mode);
  }
  if (typeof navigator === 'undefined') return;
  const nav = navigator as NavigatorWithAudioSession;
  if (nav.audioSession) {
    try {
      nav.audioSession.type = mode;
    } catch {
      // Ignore if browser restricts setting audioSession.type
    }
  }
}

/**
 * Prime iOS audio output channel inside a user gesture so Web Audio plays audibly
 * even when the physical mute switch is flipped ON.
 */
export function primeMobileAudioPlayback(mode: MobileAudioSessionMode = 'playback'): void {
  configureMobileAudioSession(mode);

  if (!isIOSDevice() || silentAudioUnlocked || typeof document === 'undefined') {
    return;
  }

  try {
    if (!silentAudioEl) {
      silentAudioEl = document.createElement('audio');
      silentAudioEl.setAttribute('playsinline', '');
      silentAudioEl.setAttribute('webkit-playsinline', '');
      silentAudioEl.preload = 'auto';
      silentAudioEl.src = buildSilentWavDataUrl();
    }
    const p = silentAudioEl.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        silentAudioUnlocked = true;
      }).catch(() => {
        // Will retry cleanly on the next user gesture
      });
    } else {
      silentAudioUnlocked = true;
    }
  } catch {
    // Non-fatal
  }
}

/**
 * Safely resume a Web Audio AudioContext across Android Chrome & iOS Safari.
 * Explicitly handles iOS Safari's proprietary 'interrupted' state (after phone calls,
 * Siri, alarms, or switching apps), not just 'suspended'.
 */
export async function resumeAudioContextSafely(
  ctx: AudioContext | null,
  mode: MobileAudioSessionMode = 'playback'
): Promise<void> {
  if (!ctx) return;
  primeMobileAudioPlayback(mode);
  const state = ctx.state as string;
  if (state === 'suspended' || state === 'interrupted') {
    try {
      await ctx.resume();
    } catch {
      // Non-fatal if invoked outside gesture; next tap will succeed
    }
  }
}

let safeAreaProbeEl: HTMLDivElement | null = null;

function getSafeAreaProbe(): HTMLDivElement | null {
  if (typeof document === 'undefined' || !document.body) return null;
  if (safeAreaProbeEl && safeAreaProbeEl.isConnected) return safeAreaProbeEl;
  const el = document.createElement('div');
  el.setAttribute('aria-hidden', 'true');
  el.style.position = 'fixed';
  el.style.top = '0';
  el.style.left = '0';
  el.style.width = '0';
  el.style.height = '0';
  el.style.visibility = 'hidden';
  el.style.pointerEvents = 'none';
  el.style.paddingTop = 'env(safe-area-inset-top, 0px)';
  el.style.paddingRight = 'env(safe-area-inset-right, 0px)';
  el.style.paddingBottom = 'env(safe-area-inset-bottom, 0px)';
  el.style.paddingLeft = 'env(safe-area-inset-left, 0px)';
  document.body.appendChild(el);
  safeAreaProbeEl = el;
  return el;
}

/**
 * Read computed CSS safe-area insets (top/bottom/left/right) in pixels for JS layout bounds
 * such as FloatingCameraPiP drag clamping on notched / Dynamic Island / gesture-bar devices.
 */
export function readSafeAreaInsets(): {
  top: number;
  bottom: number;
  left: number;
  right: number;
} {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { top: 0, bottom: 0, left: 0, right: 0 };
  }
  const probe = getSafeAreaProbe();
  if (!probe) {
    return { top: 0, bottom: 0, left: 0, right: 0 };
  }
  const styles = getComputedStyle(probe);
  const parsePx = (value: string) => {
    const val = parseFloat(value);
    return Number.isFinite(val) ? Math.max(0, val) : 0;
  };
  return {
    top: parsePx(styles.paddingTop),
    bottom: parsePx(styles.paddingBottom),
    left: parsePx(styles.paddingLeft),
    right: parsePx(styles.paddingRight),
  };
}

/**
 * Create a resilient MediaRecorder instance across Android Chrome, Safari 16-18, and WebViews.
 * Falls back gracefully if explicit bitrate/codec options are rejected by the OS encoder.
 */
export function createResilientMediaRecorder(
  stream: MediaStream,
  preferredMimeType: string,
  videoBitsPerSecond = 2_800_000,
  audioBitsPerSecond = 128_000
): MediaRecorder {
  const attempts: Array<MediaRecorderOptions | undefined> = [];

  if (preferredMimeType) {
    attempts.push({
      mimeType: preferredMimeType,
      videoBitsPerSecond,
      audioBitsPerSecond,
    });
    attempts.push({ mimeType: preferredMimeType });
  }
  attempts.push({ videoBitsPerSecond, audioBitsPerSecond });
  attempts.push(undefined);

  let lastErr: unknown = null;
  for (const opts of attempts) {
    try {
      return opts ? new MediaRecorder(stream, opts) : new MediaRecorder(stream);
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error('当前浏览器不支持视频录制编码');
}

/**
 * Wait until a live camera MediaStream has produced at least one real decoded video frame
 * (videoWidth > 0 && readyState >= 2) before starting MediaRecorder.
 * Prevents the classic Android/iOS cold-camera black first keyframe or 0-byte capture bug.
 */
export function waitForLiveVideoFrame(
  stream: MediaStream,
  timeoutMs = 1400
): Promise<boolean> {
  const videoTrack = stream.getVideoTracks()[0];
  if (!videoTrack || videoTrack.readyState !== 'live' || !videoTrack.enabled) {
    return Promise.resolve(false);
  }
  if (typeof document === 'undefined') {
    return Promise.resolve(true);
  }

  return new Promise<boolean>((resolve) => {
    let settled = false;
    const probe = document.createElement('video');
    probe.muted = true;
    probe.playsInline = true;
    probe.setAttribute('webkit-playsinline', 'true');
    probe.setAttribute('playsinline', 'true');
    probe.style.position = 'fixed';
    probe.style.width = '1px';
    probe.style.height = '1px';
    probe.style.opacity = '0';
    probe.style.pointerEvents = 'none';
    probe.style.left = '-9999px';

    const cleanup = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      probe.onloadeddata = null;
      probe.onplaying = null;
      try {
        probe.pause();
        probe.srcObject = null;
      } catch {
        // ignore cleanup errors
      }
      if (probe.parentNode) {
        probe.parentNode.removeChild(probe);
      }
      resolve(ok);
    };

    const checkReady = () => {
      if (probe.readyState >= 2 && probe.videoWidth > 0 && probe.videoHeight > 0) {
        // Wait one extra animation frame so hardware ISP exposure settles past black frame 0
        requestAnimationFrame(() => cleanup(true));
      }
    };

    const timer = window.setTimeout(() => {
      cleanup(videoTrack.readyState === 'live');
    }, timeoutMs);

    probe.onloadeddata = checkReady;
    probe.onplaying = checkReady;

    try {
      document.body.appendChild(probe);
      probe.srcObject = new MediaStream([videoTrack]);
      const p = probe.play();
      if (p && typeof p.then === 'function') {
        p.then(checkReady).catch(() => {
          // Even if autoplay promise rejects, check metadata readiness before timeout
          checkReady();
        });
      }
    } catch {
      cleanup(videoTrack.readyState === 'live');
    }
  });
}

export interface MirroredVideoStreamHandle {
  stream: MediaStream;
  stop: () => void;
}

/**
 * Create a real-time horizontally mirrored MediaStream from a live camera MediaStream using an
 * off-screen 2D Canvas. Bakes the mirror flip directly into recorded video pixels so Instant Review,
 * Segment Playback, and Gallery/Photos Exports match the mirrored camera preview identically.
 */
export async function createMirroredVideoStream(
  sourceStream: MediaStream,
  targetFps = 30
): Promise<MirroredVideoStreamHandle | null> {
  if (typeof document === 'undefined') return null;
  const videoTrack = sourceStream
    .getVideoTracks()
    .find((t) => t.readyState === 'live' && t.enabled);
  if (!videoTrack) return null;

  const canvas = document.createElement('canvas');
  if (typeof canvas.captureStream !== 'function') {
    return null;
  }

  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.setAttribute('webkit-playsinline', 'true');
  video.setAttribute('playsinline', 'true');
  video.style.position = 'fixed';
  video.style.width = '1px';
  video.style.height = '1px';
  video.style.opacity = '0';
  video.style.pointerEvents = 'none';
  video.style.left = '-9999px';
  video.style.top = '0';

  let stopped = false;
  let rafId = 0;
  let vfcId: number | null = null;
  let capturedStream: MediaStream | null = null;

  const videoWithVfc = video as HTMLVideoElement & {
    requestVideoFrameCallback?: (cb: () => void) => number;
    cancelVideoFrameCallback?: (handle: number) => void;
  };

  const cleanup = () => {
    if (stopped) return;
    stopped = true;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (vfcId !== null && typeof videoWithVfc.cancelVideoFrameCallback === 'function') {
      try {
        videoWithVfc.cancelVideoFrameCallback(vfcId);
      } catch {
        // ignore
      }
      vfcId = null;
    }
    if (capturedStream) {
      capturedStream.getTracks().forEach((t) => t.stop());
      capturedStream = null;
    }
    try {
      video.pause();
      video.srcObject = null;
    } catch {
      // ignore
    }
    if (video.parentNode) {
      video.parentNode.removeChild(video);
    }
  };

  try {
    document.body.appendChild(video);
    video.srcObject = new MediaStream([videoTrack]);

    // Wait for valid video dimensions & first decoded frame
    const ready = await new Promise<boolean>((resolve) => {
      let resolved = false;
      const done = (ok: boolean) => {
        if (resolved) return;
        resolved = true;
        window.clearTimeout(timer);
        video.onloadeddata = null;
        video.onplaying = null;
        resolve(ok);
      };
      const check = () => {
        if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
          done(true);
        }
      };
      const timer = window.setTimeout(() => done(video.videoWidth > 0 && video.videoHeight > 0), 1400);
      video.onloadeddata = check;
      video.onplaying = check;
      const p = video.play();
      if (p && typeof p.then === 'function') {
        p.then(check).catch(check);
      } else {
        check();
      }
    });

    if (!ready || video.videoWidth <= 0 || video.videoHeight <= 0) {
      cleanup();
      return null;
    }

    // Preserve exact native orientation (portrait on phones, landscape on tablets), capped at 1280px
    const rawW = video.videoWidth;
    const rawH = video.videoHeight;
    const scale = Math.min(1, 1280 / Math.max(rawW, rawH));
    // Round to even pixel dimensions for H.264 / VP8 hardware encoder compatibility
    canvas.width = Math.max(2, Math.floor((rawW * scale) / 2) * 2);
    canvas.height = Math.max(2, Math.floor((rawH * scale) / 2) * 2);

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      cleanup();
      return null;
    }

    const drawMirroredFrame = () => {
      if (stopped) return;
      if (video.readyState >= 2 && video.videoWidth > 0) {
        ctx.setTransform(-1, 0, 0, 1, canvas.width, 0);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      }
    };

    // Draw frame #0 synchronously BEFORE captureStream so recorder never receives an initial black frame
    drawMirroredFrame();

    capturedStream = canvas.captureStream(targetFps);
    const scheduleNext = () => {
      if (stopped) return;
      if (typeof videoWithVfc.requestVideoFrameCallback === 'function') {
        vfcId = videoWithVfc.requestVideoFrameCallback(() => {
          drawMirroredFrame();
          scheduleNext();
        });
      } else {
        rafId = requestAnimationFrame(() => {
          drawMirroredFrame();
          scheduleNext();
        });
      }
    };
    scheduleNext();

    return {
      stream: capturedStream,
      stop: cleanup,
    };
  } catch {
    cleanup();
    return null;
  }
}

/**
 * On iOS Safari recording MP4, passing a small timeslice (e.g. 250ms) can produce fragmented
 * headers that iOS Photos refuses to import. Starting without timeslice generates clean single-moov
 * MP4 files. On Android WebM, 500ms chunking balances memory pressure and MediaCodec stability.
 */
export function startMediaRecorderCompat(recorder: MediaRecorder, mimeType: string): void {
  const isIosMp4 = isIOSDevice() || mimeType.includes('mp4');
  if (isIosMp4) {
    recorder.start();
  } else {
    recorder.start(500);
  }
}

/**
 * Stop MediaRecorder cleanly without calling a redundant requestData() right before stop(),
 * which causes double-finalization corruption on iOS WebKit MP4 and occasional empty/black
 * trailing chunks on Chromium Android WebView.
 */
export function stopMediaRecorderCompat(recorder: MediaRecorder): void {
  if (recorder.state !== 'inactive') {
    recorder.stop();
  }
}

export interface SaveToAlbumOutcome {
  method: 'native-album' | 'native-share' | 'download' | 'cancelled' | 'error';
  message: string | null;
}

/**
 * Save a video directly to the user's Photos / Gallery:
 * 1) Inside native Capacitor app: writes straight to iOS PHPhotoLibrary or Android MediaStore
 *    (Movies/唱谱台) in one tap without opening a share sheet.
 * 2) In mobile/desktop browsers: uses Web Share Level 2 with clean download fallback.
 */
export async function saveVideoToDeviceAlbum(params: {
  blob?: Blob;
  nativeFilePath?: string;
  url: string;
  filename: string;
  title: string;
  rawMimeType: string;
}): Promise<SaveToAlbumOutcome> {
  const { blob, nativeFilePath, url, filename, title, rawMimeType } = params;

  // Path 1: Native iOS PHPhotoLibrary / Android MediaStore direct write
  if (isNativeApp()) {
    try {
      const saved = await saveVideoDirectlyToNativeAlbum({
        nativeFilePath,
        blob,
        filename,
        title,
      });
      return {
        method: 'native-album',
        message: `已直接保存到${saved.albumName}，打开系统相册即可随时查看与转发。`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('权限') || msg.includes('PERMISSION_DENIED')) {
        return {
          method: 'error',
          message: '未获得系统相册写入权限，请在手机「设置 → 唱谱台 → 照片/相册」中允许访问后重试。',
        };
      }
      if (!blob) {
        return {
          method: 'error',
          message: `保存到系统相册失败：${msg || '请检查手机存储空间后重试'}`,
        };
      }
    }
  }

  // Path 2: Browser Web Share Level 2 + download fallback
  const fallbackMime = filename.endsWith('.mp4') ? 'video/mp4' : 'video/webm';
  const baseMime = (rawMimeType || fallbackMime).split(';')[0].trim() || fallbackMime;

  const triggerDownload = () => {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  try {
    const nav = navigator as NavigatorWithAudioSession;
    if (blob) {
      const videoFile = new File([blob], filename, { type: baseMime });
      if (
        typeof nav.share === 'function' &&
        typeof nav.canShare === 'function' &&
        nav.canShare({ files: [videoFile] })
      ) {
        await nav.share({
          files: [videoFile],
          title,
        });
        return {
          method: 'native-share',
          message: '已调起系统菜单：选择“存储视频 / 保存到相册”即可写入系统相册。',
        };
      }
    }

    triggerDownload();
    return {
      method: 'download',
      message: isIOSDevice()
        ? '已触发文件下载（在 Safari 浏览器中点击“保存到相册 → 存储视频”可直接写入苹果相册）。'
        : '已保存至设备“下载”目录（安卓相册将自动扫描显示；桌面端可在下载文件夹查看）。',
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return { method: 'cancelled', message: null };
    }
    triggerDownload();
    return {
      method: 'download',
      message: '当前环境不支持直连相册菜单，已自动改为下载视频文件到本地。',
    };
  }
}
