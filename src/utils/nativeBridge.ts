/**
 * Dual-Mode Capacitor Native Runtime Bridge for 唱谱台 (com.changputai.app)
 *
 * Automatically invokes Swift (iOS/iPadOS) and Java (Android) native plugins when running
 * inside the Capacitor native container, and cleanly no-ops / falls back when running in a
 * standard mobile or desktop browser.
 */

import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';

export interface NativeStitchProgressEvent {
  percent: number;
  stageLabel: string;
}

export interface NativeStitchOutput {
  outputPath: string;
  previewUrl: string;
  sizeBytes: number;
  durationSec: number;
  mimeType: string;
  lossless: boolean;
}

interface ChangputaiNativePluginContract {
  configureAudioSession(options: {
    mode: 'playback' | 'play-and-record';
  }): Promise<{ mode: string; sampleRate?: number }>;
  setKeepScreenOn(options: { enabled: boolean }): Promise<{ enabled: boolean }>;
  stitchVideoSegments(options: {
    inputPaths: string[];
    outputFileName: string;
  }): Promise<{
    outputPath: string;
    sizeBytes: number;
    durationSec: number;
    mimeType: string;
    lossless?: boolean;
  }>;
  saveVideoToAlbum(options: {
    filePath: string;
    title?: string;
    albumName?: string;
  }): Promise<{ saved: boolean; albumName: string }>;
  cleanupTempFiles(options: { filePaths: string[] }): Promise<{ cleaned: number }>;
  addListener(
    eventName: 'stitchProgress',
    listenerFunc: (event: NativeStitchProgressEvent) => void
  ): Promise<PluginListenerHandle>;
}

const ChangputaiNative = registerPlugin<ChangputaiNativePluginContract>('ChangputaiNative');

/** Chunk size (multiple of 3 bytes for clean base64 boundaries: 384 KiB). */
const BINARY_CHUNK_BYTES = 393_216;

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function getNativePlatform(): 'ios' | 'android' | 'web' {
  try {
    const p = Capacitor.getPlatform();
    if (p === 'ios' || p === 'android') return p;
    return 'web';
  } catch {
    return 'web';
  }
}

export function toWebViewPlayableUrl(nativeFileUri: string): string {
  return Capacitor.convertFileSrc(nativeFileUri);
}

/**
 * Dynamically synchronize native iOS/iPadOS & Android StatusBar style and background color
 * with the resolved app theme ('light' = Warm Paper #F5F2EB, 'dark' = Studio Obsidian #0E1116).
 */
export async function syncNativeThemeUi(theme: 'light' | 'dark'): Promise<void> {
  if (!isNativeApp()) return;
  try {
    // Capacitor StatusBar: Style.Dark = light status bar icons (for dark bg); Style.Light = dark icons (for light bg)
    await StatusBar.setStyle({ style: theme === 'dark' ? Style.Dark : Style.Light });
    if (getNativePlatform() === 'android') {
      await StatusBar.setBackgroundColor({
        color: theme === 'dark' ? '#0E1116' : '#F5F2EB',
      });
      await StatusBar.setOverlaysWebView({ overlay: false });
    }
  } catch {
    // Non-fatal
  }
}

/**
 * Configure native StatusBar appearance and dismiss SplashScreen cleanly after mount.
 */
export async function initNativeShellUi(initialTheme: 'light' | 'dark' = 'dark'): Promise<void> {
  if (!isNativeApp()) return;
  await syncNativeThemeUi(initialTheme);

  try {
    await SplashScreen.hide({ fadeOutDuration: 220 });
  } catch {
    // Non-fatal
  }
}

/**
 * Enforce native OS loudspeaker routing & iOS mute-switch bypass via AVAudioSession / AudioManager.
 */
export async function configureNativeAudioSession(
  mode: 'playback' | 'play-and-record'
): Promise<void> {
  if (!isNativeApp()) return;
  try {
    await ChangputaiNative.configureAudioSession({ mode });
  } catch {
    // Fallback handled by Web Audio session logic
  }
}

/**
 * Native OS screen wake lock (iOS isIdleTimerDisabled / Android FLAG_KEEP_SCREEN_ON).
 */
export async function setNativeKeepScreenOn(enabled: boolean): Promise<boolean> {
  if (!isNativeApp()) return false;
  try {
    await ChangputaiNative.setKeepScreenOn({ enabled });
    return true;
  } catch {
    return false;
  }
}

export function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    const slice = bytes.subarray(i, Math.min(i + step, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToUint8(base64: string): Uint8Array {
  const clean = base64.includes(',') ? base64.split(',')[1] : base64;
  const binary = atob(clean);
  const len = binary.length;
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

/**
 * Write a binary ArrayBuffer or Blob to Capacitor Filesystem in 384 KiB chunks so large
 * PDFs, lossless accompaniments, or 100 MB+ recorded videos never spike JS memory.
 */
export async function writeBinaryChunked(
  path: string,
  directory: Directory,
  data: Blob | ArrayBuffer
): Promise<string> {
  const blob = data instanceof Blob ? data : new Blob([data]);
  const totalBytes = blob.size;

  if (totalBytes === 0) {
    await Filesystem.writeFile({
      path,
      directory,
      data: '',
      recursive: true,
    });
  } else {
    let offset = 0;
    let chunkIndex = 0;
    while (offset < totalBytes) {
      const end = Math.min(totalBytes, offset + BINARY_CHUNK_BYTES);
      const sliceBuf = await blob.slice(offset, end).arrayBuffer();
      const base64Chunk = uint8ToBase64(new Uint8Array(sliceBuf));
      if (chunkIndex === 0) {
        await Filesystem.writeFile({
          path,
          directory,
          data: base64Chunk,
          recursive: true,
        });
      } else {
        await Filesystem.appendFile({
          path,
          directory,
          data: base64Chunk,
        });
      }
      offset = end;
      chunkIndex += 1;
    }
  }

  const { uri } = await Filesystem.getUri({ path, directory });
  return uri;
}

/**
 * Read a binary file from Capacitor Filesystem cleanly via WebView local asset fetch
 * (streams directly from native disk without base64 overhead), falling back to Filesystem.readFile.
 */
export async function readBinaryFromNativeFile(
  path: string,
  directory: Directory
): Promise<ArrayBuffer> {
  try {
    const { uri } = await Filesystem.getUri({ path, directory });
    const resp = await fetch(Capacitor.convertFileSrc(uri));
    if (resp.ok) {
      return await resp.arrayBuffer();
    }
  } catch {
    // Fallback to Filesystem.readFile below
  }

  const result = await Filesystem.readFile({ path, directory });
  if (typeof result.data === 'string') {
    const bytes = base64ToUint8(result.data);
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  }
  return await result.data.arrayBuffer();
}

/**
 * Perform native hardware-accelerated lossless stitching (iOS AVFoundation / Android MediaMuxer).
 * Throws cleanly if container codecs are incompatible so caller can fall back to Web stitcher.
 */
export async function stitchSegmentsNatively(
  segmentBlobs: Array<{ blob: Blob; mimeType: string }>,
  onProgress?: (event: NativeStitchProgressEvent) => void
): Promise<NativeStitchOutput> {
  if (!isNativeApp()) {
    throw new Error('NOT_NATIVE');
  }

  const runToken = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const tempInputPaths: string[] = [];
  let listenerHandle: PluginListenerHandle | null = null;

  try {
    for (let i = 0; i < segmentBlobs.length; i++) {
      const seg = segmentBlobs[i];
      const ext = seg.mimeType.includes('mp4') ? 'mp4' : 'webm';
      const relPath = `changputai_stitch/in_${runToken}_${i}.${ext}`;
      onProgress?.({
        percent: Math.min(20, Math.round(((i + 0.5) / segmentBlobs.length) * 20)),
        stageLabel: `正在准备原生轨道缓存 ${i + 1} / ${segmentBlobs.length}...`,
      });
      const uri = await writeBinaryChunked(relPath, Directory.Cache, seg.blob);
      tempInputPaths.push(uri);
    }

    if (onProgress) {
      listenerHandle = await ChangputaiNative.addListener('stitchProgress', (ev) => {
        // Remap native 0..100 to 20..100 so progress bar stays monotonic
        const mapped = Math.min(100, Math.max(20, Math.round(20 + ev.percent * 0.8)));
        onProgress({ percent: mapped, stageLabel: ev.stageLabel });
      });
    }

    const res = await ChangputaiNative.stitchVideoSegments({
      inputPaths: tempInputPaths,
      outputFileName: `changputai_export_${runToken}.mp4`,
    });

    return {
      outputPath: res.outputPath,
      previewUrl: Capacitor.convertFileSrc(res.outputPath),
      sizeBytes: res.sizeBytes,
      durationSec: res.durationSec,
      mimeType: res.mimeType || 'video/mp4',
      lossless: res.lossless !== false,
    };
  } finally {
    await listenerHandle?.remove().catch(() => {});
    if (tempInputPaths.length > 0) {
      await ChangputaiNative.cleanupTempFiles({ filePaths: tempInputPaths }).catch(() => {});
    }
  }
}

/**
 * Direct one-tap save to system Photos / Gallery (iOS PHPhotoLibrary / Android MediaStore).
 */
export async function saveVideoDirectlyToNativeAlbum(params: {
  nativeFilePath?: string;
  blob?: Blob;
  filename: string;
  title: string;
}): Promise<{ saved: boolean; albumName: string }> {
  if (!isNativeApp()) {
    throw new Error('NOT_NATIVE');
  }

  let filePath = params.nativeFilePath;
  let createdTemp = false;

  if (!filePath) {
    if (!params.blob) {
      throw new Error('缺少待保存的视频数据');
    }
    const ext = params.filename.toLowerCase().endsWith('.webm') ? 'webm' : 'mp4';
    const relPath = `changputai_album/save_${Date.now()}.${ext}`;
    filePath = await writeBinaryChunked(relPath, Directory.Cache, params.blob);
    createdTemp = true;
  }

  try {
    return await ChangputaiNative.saveVideoToAlbum({
      filePath,
      title: params.title,
      albumName: '唱谱台',
    });
  } finally {
    if (createdTemp && filePath) {
      await ChangputaiNative.cleanupTempFiles({ filePaths: [filePath] }).catch(() => {});
    }
  }
}

export async function cleanupNativeTempFiles(filePaths: string[]): Promise<void> {
  if (!isNativeApp() || filePaths.length === 0) return;
  await ChangputaiNative.cleanupTempFiles({ filePaths }).catch(() => {});
}
