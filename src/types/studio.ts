export type AcousticMode = 'speaker_natural' | 'speaker_blend' | 'headphone_mix';

export type RecordingPhase =
  | 'idle'
  | 'countdown'
  | 'preroll'
  | 'recording'
  | 'reviewing';

export type ViewTab = 'studio' | 'library';

export type ScoreLayoutMode = 'continuous' | 'single' | 'spread';

export type AnnotationTool = 'none' | 'pen' | 'highlighter' | 'breath' | 'text' | 'eraser';

export interface NormalizedPoint {
  x: number; // 0..1 relative to page width
  y: number; // 0..1 relative to page height
}

export interface AnnotationStroke {
  id: string;
  tool: 'pen' | 'highlighter' | 'breath' | 'text';
  color: string;
  width: number; // relative to 1000px base width
  points: NormalizedPoint[];
  text?: string; // text content when tool === 'text'
}

export interface RehearsalPiece {
  id: string;
  title: string;
  composer?: string;
  isDemo?: boolean;
  pdfName: string;
  pdfData: ArrayBuffer;
  audioName: string;
  audioData: ArrayBuffer;
  audioMimeType: string;
  pageCount: number;
  autoScrollSpeed: number; // px per second
  annotationsByPage: Record<number, AnnotationStroke[]>;
  createdAt: number;
  updatedAt: number;
}

export interface MetronomeConfig {
  enabled: boolean;
  bpm: number; // 40 .. 208
  beatsPerMeasure: 2 | 3 | 4 | 6;
  volume: number; // 0 .. 1.0
  keepDuringRecording: boolean; // default false: mute during recording unless explicitly checked
}

export interface AudioRoutingConfig {
  mode: AcousticMode;
  speakerVolume: number; // 0 .. 1.5
  micGain: number; // 0.2 .. 2.0
  highPassEnabled: boolean; // 80Hz rumble filter
  limiterEnabled: boolean; // DynamicsCompressor soft limiter
  blendRatio: number; // 0 .. 0.45 for speaker_blend mode
  blendDelayMs: number; // 0 .. 150 ms acoustic alignment
  headphoneMonitorEnabled: boolean; // OFF by default
  countdownEnabled: boolean; // 3s countdown before take
  preRollEnabled: boolean; // 2s lead-in when continuing from approved take
  playbackRate: number; // 0.75 | 0.85 | 1.0
  mirrorPreview: boolean;
  metronome: MetronomeConfig;
}

export interface TakeSegment {
  id: string;
  index: number;
  blob: Blob;
  url: string;
  mimeType: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  pdfPage: number;
  scrollRatio: number;
  needsMirrorDisplay?: boolean;
  createdAt: number;
}

export interface AudioDiagnostics {
  micActive: boolean;
  cameraActive: boolean;
  sampleRate: number | null;
  echoCancellation: boolean | null;
  noiseSuppression: boolean | null;
  autoGainControl: boolean | null;
  videoResolution: string | null;
  recorderMimeType: string;
  errorMessage: string | null;
}

export interface LoopRange {
  enabled: boolean;
  aSec: number | null;
  bSec: number | null;
}
