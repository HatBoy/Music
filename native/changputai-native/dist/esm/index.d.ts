import type { PluginListenerHandle } from '@capacitor/core';

export interface NativeStitchProgressEvent {
  percent: number;
  stageLabel: string;
}

export interface ChangputaiNativePlugin {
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

export declare const ChangputaiNative: ChangputaiNativePlugin;
