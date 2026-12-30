import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AudioDiagnostics,
  AudioRoutingConfig,
  LoopRange,
  MetronomeConfig,
  RecordingPhase,
  TakeSegment,
} from '../types/studio';
import { getBestRecorderMimeType, uid } from '../utils/format';
import {
  configureMobileAudioSession,
  createMirroredVideoStream,
  createResilientMediaRecorder,
  resumeAudioContextSafely,
  startMediaRecorderCompat,
  stopMediaRecorderCompat,
  waitForLiveVideoFrame,
  type MirroredVideoStreamHandle,
  type MobileAudioSessionMode,
} from '../utils/mobilePlatform';

export const DEFAULT_AUDIO_CONFIG: AudioRoutingConfig = {
  mode: 'speaker_natural',
  speakerVolume: 0.72,
  micGain: 1.0,
  highPassEnabled: true,
  limiterEnabled: true,
  blendRatio: 0.16,
  blendDelayMs: 32,
  headphoneMonitorEnabled: false,
  countdownEnabled: true,
  preRollEnabled: true,
  playbackRate: 1.0,
  mirrorPreview: true,
  metronome: {
    enabled: false,
    bpm: 72,
    beatsPerMeasure: 4,
    volume: 0.55,
    keepDuringRecording: false,
  },
};

interface UseAcousticEngineOptions {
  audioData: ArrayBuffer | null;
  onRestoreScorePosition?: (pdfPage: number, scrollRatio: number) => void;
  onRecordingError?: (message: string) => void;
}

export function useAcousticEngine({
  audioData,
  onRestoreScorePosition,
  onRecordingError,
}: UseAcousticEngineOptions) {
  const [config, setConfig] = useState<AudioRoutingConfig>(DEFAULT_AUDIO_CONFIG);
  const configRef = useRef<AudioRoutingConfig>(DEFAULT_AUDIO_CONFIG);
  configRef.current = config;

  // Device & AudioContext refs
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const [previewStream, setPreviewStream] = useState<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const micSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const highPassRef = useRef<BiquadFilterNode | null>(null);
  const micGainRef = useRef<GainNode | null>(null);
  const limiterRef = useRef<DynamicsCompressorNode | null>(null);
  const earReturnGainRef = useRef<GainNode | null>(null);
  const micAnalyserRef = useRef<AnalyserNode | null>(null);
  const recorderAudioDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);

  // Accompaniment nodes
  const accBusGainRef = useRef<GainNode | null>(null);
  const speakerOutGainRef = useRef<GainNode | null>(null);
  const blendDelayRef = useRef<DelayNode | null>(null);
  const recordBlendGainRef = useRef<GainNode | null>(null);
  const accSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const audioBufferRef = useRef<AudioBuffer | null>(null);

  // Playback timing refs
  const isPlayingRef = useRef(false);
  const playStartCtxTimeRef = useRef(0);
  const playOffsetSecRef = useRef(0);
  const currentTimeRef = useRef(0);
  const durationRef = useRef(0);

  // Recorder refs
  const recorderRef = useRef<MediaRecorder | null>(null);
  const mirroredCaptureRef = useRef<MirroredVideoStreamHandle | null>(null);
  const recorderChunksRef = useRef<Blob[]>([]);
  const activeTakeMetaRef = useRef<{
    startSec: number;
    pdfPage: number;
    scrollRatio: number;
    startedAtMs: number;
    needsMirrorDisplay: boolean;
  } | null>(null);
  const countdownTimerRef = useRef<number | null>(null);
  const preRollTargetSecRef = useRef<number | null>(null);
  const preRollScoreMetaRef = useRef<{ pdfPage: number; scrollRatio: number } | null>(null);

  // UI states
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [waveformPeaks, setWaveformPeaks] = useState<number[]>([]);
  const [isDecodingAudio, setIsDecodingAudio] = useState(false);

  const [phase, setPhase] = useState<RecordingPhase>('idle');
  const phaseRef = useRef<RecordingPhase>('idle');
  phaseRef.current = phase;

  const [countdownValue, setCountdownValue] = useState(0);
  const [preRollRemainingSec, setPreRollRemainingSec] = useState(0);
  const [activeTakeElapsed, setActiveTakeElapsed] = useState(0);

  const [segments, setSegments] = useState<TakeSegment[]>([]);
  const segmentsRef = useRef<TakeSegment[]>([]);
  segmentsRef.current = segments;

  const [pendingReviewSegment, setPendingReviewSegment] = useState<TakeSegment | null>(null);

  const [loopRange, setLoopRange] = useState<LoopRange>({
    enabled: false,
    aSec: null,
    bSec: null,
  });
  const loopRangeRef = useRef<LoopRange>(loopRange);
  loopRangeRef.current = loopRange;

  // Live acoustic meter state (-60..0 dB)
  const [micLevelDb, setMicLevelDb] = useState(-60);
  const [isClipping, setIsClipping] = useState(false);

  // Metronome scheduler state & refs
  const [metronomeSolo, setMetronomeSolo] = useState(false);
  const [currentBeatIndex, setCurrentBeatIndex] = useState(-1);
  const tapTimestampsRef = useRef<number[]>([]);
  const nextMetroNoteTimeRef = useRef(0);
  const nextMetroBeatRef = useRef(0);
  const metroSchedulerTimerRef = useRef<number | null>(null);
  const metroBeatTimeoutsRef = useRef<number[]>([]);

  const [diagnostics, setDiagnostics] = useState<AudioDiagnostics>({
    micActive: false,
    cameraActive: false,
    sampleRate: null,
    echoCancellation: null,
    noiseSuppression: null,
    autoGainControl: null,
    videoResolution: null,
    recorderMimeType: getBestRecorderMimeType().mimeType || 'video/webm',
    errorMessage: null,
  });

  // Ensure AudioContext & permanent routing graph exist (with iOS mute-switch bypass & interrupted recovery)
  const ensureAudioGraph = useCallback(async (sessionMode?: MobileAudioSessionMode) => {
    const resolvedMode: MobileAudioSessionMode =
      sessionMode ?? (cameraStreamRef.current?.active ? 'play-and-record' : 'playback');

    let ctx = audioCtxRef.current;
    if (!ctx) {
      const AudioCtxCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new AudioCtxCtor({ latencyHint: 'interactive' });
      audioCtxRef.current = ctx;

      // Accompaniment bus -> speaker + optional record blend
      const accBus = ctx.createGain();
      accBus.gain.value = 1.0;

      const speakerGain = ctx.createGain();
      speakerGain.gain.value = configRef.current.speakerVolume;

      const blendDelay = ctx.createDelay(0.5);
      blendDelay.delayTime.value = configRef.current.blendDelayMs / 1000;

      const recordBlendGain = ctx.createGain();
      recordBlendGain.gain.value = 0;

      const recDest = ctx.createMediaStreamDestination();

      accBus.connect(speakerGain);
      speakerGain.connect(ctx.destination);

      accBus.connect(blendDelay);
      blendDelay.connect(recordBlendGain);
      recordBlendGain.connect(recDest);

      accBusGainRef.current = accBus;
      speakerOutGainRef.current = speakerGain;
      blendDelayRef.current = blendDelay;
      recordBlendGainRef.current = recordBlendGain;
      recorderAudioDestRef.current = recDest;
    }

    await resumeAudioContextSafely(ctx, resolvedMode);
    return ctx;
  }, []);

  // Automatically recover AudioContext on iOS/Android when returning from background or calls
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && audioCtxRef.current) {
        const mode: MobileAudioSessionMode = cameraStreamRef.current?.active
          ? 'play-and-record'
          : 'playback';
        resumeAudioContextSafely(audioCtxRef.current, mode);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  // Synchronize live AudioNode parameters whenever config changes
  const applyAudioConfigToNodes = useCallback((cfg: AudioRoutingConfig) => {
    const ctx = audioCtxRef.current;
    if (!ctx) return;
    const now = ctx.currentTime;

    if (speakerOutGainRef.current) {
      speakerOutGainRef.current.gain.setTargetAtTime(cfg.speakerVolume, now, 0.02);
    }
    if (micGainRef.current) {
      micGainRef.current.gain.setTargetAtTime(cfg.micGain, now, 0.02);
    }
    if (highPassRef.current) {
      // 80Hz cuts table/stand rumble without thinning vocal warmth; 10Hz acts as transparent bypass
      highPassRef.current.frequency.setTargetAtTime(cfg.highPassEnabled ? 80 : 10, now, 0.02);
    }
    if (limiterRef.current) {
      limiterRef.current.threshold.setTargetAtTime(cfg.limiterEnabled ? -3.5 : 0, now, 0.02);
      limiterRef.current.ratio.setTargetAtTime(cfg.limiterEnabled ? 12 : 1, now, 0.02);
    }
    if (blendDelayRef.current && recordBlendGainRef.current) {
      if (cfg.mode === 'speaker_natural') {
        recordBlendGainRef.current.gain.setTargetAtTime(0, now, 0.02);
        blendDelayRef.current.delayTime.setTargetAtTime(0, now, 0.02);
      } else if (cfg.mode === 'speaker_blend') {
        recordBlendGainRef.current.gain.setTargetAtTime(cfg.blendRatio, now, 0.02);
        blendDelayRef.current.delayTime.setTargetAtTime(cfg.blendDelayMs / 1000, now, 0.02);
      } else {
        // headphone_mix: full clean digital backing track mixed into video
        recordBlendGainRef.current.gain.setTargetAtTime(0.92, now, 0.02);
        blendDelayRef.current.delayTime.setTargetAtTime(0, now, 0.02);
      }
    }
    if (earReturnGainRef.current) {
      // STRICT SAFETY: Never allow ear-return in speaker modes (prevents acoustic feedback screech)
      const allowMonitor = cfg.mode === 'headphone_mix' && cfg.headphoneMonitorEnabled;
      earReturnGainRef.current.gain.setTargetAtTime(allowMonitor ? 0.65 : 0, now, 0.02);
    }
    if (accSourceRef.current) {
      accSourceRef.current.playbackRate.setTargetAtTime(cfg.playbackRate, now, 0.02);
    }
  }, []);

  useEffect(() => {
    applyAudioConfigToNodes(config);
  }, [config, applyAudioConfigToNodes]);

  const updateConfig = useCallback((patch: Partial<AudioRoutingConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const updateMetronome = useCallback((patch: Partial<MetronomeConfig>) => {
    setConfig((prev) => ({
      ...prev,
      metronome: { ...prev.metronome, ...patch },
    }));
  }, []);

  const tapTempo = useCallback(() => {
    const now = performance.now();
    const recent = tapTimestampsRef.current.filter((t) => now - t < 2600);
    recent.push(now);
    tapTimestampsRef.current = recent.slice(-6);
    if (recent.length >= 2) {
      let totalDiff = 0;
      for (let i = 1; i < recent.length; i++) {
        totalDiff += recent[i] - recent[i - 1];
      }
      const avgMs = totalDiff / (recent.length - 1);
      const computedBpm = Math.max(40, Math.min(208, Math.round(60000 / avgMs)));
      updateMetronome({ bpm: computedBpm });
    }
  }, [updateMetronome]);

  const toggleMetronomeSolo = useCallback(async () => {
    await ensureAudioGraph();
    setMetronomeSolo((prev) => !prev);
  }, [ensureAudioGraph]);

  const stopMetronomeSolo = useCallback(() => {
    setMetronomeSolo(false);
  }, []);

  // Web Audio Lookahead Metronome Engine:
  // Plays strictly to speakers (never digital recorder bus), synced with accompaniment & playbackRate,
  // and obeys the user's explicit "keepDuringRecording" checkbox.
  const shouldMetronomeTick =
    (metronomeSolo && phase === 'idle') ||
    (config.metronome.enabled &&
      isPlaying &&
      (phase !== 'recording' || config.metronome.keepDuringRecording));

  useEffect(() => {
    const clearScheduledUiTimers = () => {
      metroBeatTimeoutsRef.current.forEach((id) => window.clearTimeout(id));
      metroBeatTimeoutsRef.current = [];
    };

    if (!shouldMetronomeTick) {
      if (metroSchedulerTimerRef.current !== null) {
        window.clearInterval(metroSchedulerTimerRef.current);
        metroSchedulerTimerRef.current = null;
      }
      clearScheduledUiTimers();
      setCurrentBeatIndex(-1);
      return;
    }

    let cancelled = false;

    const createClickNoiseBuffer = (ctx: AudioContext) => {
      const length = Math.max(1, Math.floor(ctx.sampleRate * 0.02));
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        // Fast exponentially decaying impulse noise for crisp mechanical wood attack
        const env = Math.exp(-i / (ctx.sampleRate * 0.0028));
        data[i] = (Math.random() * 2 - 1) * env;
      }
      return buffer;
    };

    let cachedNoiseBuffer: AudioBuffer | null = null;

    const scheduleClick = (ctx: AudioContext, time: number, beatIdx: number, volume: number) => {
      if (!cachedNoiseBuffer || cachedNoiseBuffer.sampleRate !== ctx.sampleRate) {
        cachedNoiseBuffer = createClickNoiseBuffer(ctx);
      }

      const isDownbeat = beatIdx === 0;
      const masterLevel = Math.max(0.05, Math.min(1.0, volume));

      // Layer 1: Crisp mechanical woodblock transient ("嗒 / 哒" attack)
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = cachedNoiseBuffer;

      const bandpass = ctx.createBiquadFilter();
      bandpass.type = 'bandpass';
      bandpass.frequency.setValueAtTime(isDownbeat ? 2500 : 1850, time);
      bandpass.Q.setValueAtTime(3.8, time);

      const noiseGain = ctx.createGain();
      const clickPeak = masterLevel * (isDownbeat ? 0.95 : 0.65);
      noiseGain.gain.setValueAtTime(clickPeak, time);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, time + 0.018);

      noiseSrc.connect(bandpass);
      bandpass.connect(noiseGain);
      noiseGain.connect(ctx.destination);
      noiseSrc.start(time);
      noiseSrc.stop(time + 0.02);

      // Layer 2: Ultra-short damped wooden body tap (no electronic beep tail)
      const bodyOsc = ctx.createOscillator();
      bodyOsc.type = 'sine';
      bodyOsc.frequency.setValueAtTime(isDownbeat ? 1580 : 1120, time);
      bodyOsc.frequency.exponentialRampToValueAtTime(isDownbeat ? 920 : 680, time + 0.016);

      const bodyGain = ctx.createGain();
      const bodyPeak = masterLevel * (isDownbeat ? 0.42 : 0.26);
      bodyGain.gain.setValueAtTime(0.0001, time);
      bodyGain.gain.linearRampToValueAtTime(bodyPeak, time + 0.0015);
      bodyGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.022);

      bodyOsc.connect(bodyGain);
      bodyGain.connect(ctx.destination);
      bodyOsc.start(time);
      bodyOsc.stop(time + 0.026);

      const delayMs = Math.max(0, (time - ctx.currentTime) * 1000);
      const timerId = window.setTimeout(() => {
        if (!cancelled) setCurrentBeatIndex(beatIdx);
      }, delayMs);
      metroBeatTimeoutsRef.current.push(timerId);
    };

    const startScheduler = async () => {
      const ctx = await ensureAudioGraph();
      if (cancelled) return;

      nextMetroNoteTimeRef.current = ctx.currentTime + 0.03;
      nextMetroBeatRef.current = 0;

      const lookaheadSec = 0.11;
      metroSchedulerTimerRef.current = window.setInterval(() => {
        const liveCtx = audioCtxRef.current;
        if (!liveCtx) return;
        const m = configRef.current.metronome;
        const effectiveRate = isPlayingRef.current ? configRef.current.playbackRate : 1.0;
        const effectiveBpm = Math.max(30, m.bpm * effectiveRate);
        const secondsPerBeat = 60.0 / effectiveBpm;

        while (nextMetroNoteTimeRef.current < liveCtx.currentTime + lookaheadSec) {
          scheduleClick(liveCtx, nextMetroNoteTimeRef.current, nextMetroBeatRef.current, m.volume);
          nextMetroNoteTimeRef.current += secondsPerBeat;
          nextMetroBeatRef.current = (nextMetroBeatRef.current + 1) % m.beatsPerMeasure;
        }
      }, 25);
    };

    startScheduler();

    return () => {
      cancelled = true;
      if (metroSchedulerTimerRef.current !== null) {
        window.clearInterval(metroSchedulerTimerRef.current);
        metroSchedulerTimerRef.current = null;
      }
      clearScheduledUiTimers();
      setCurrentBeatIndex(-1);
    };
  }, [shouldMetronomeTick, ensureAudioGraph]);

  // Initialize front camera + unprocessed studio microphone (AEC/NS/AGC OFF with Android/iOS fallback)
  const initDevices = useCallback(async (): Promise<boolean> => {
    const existingStream = cameraStreamRef.current;
    const existingVideo = existingStream?.getVideoTracks()[0];
    const existingAudio = existingStream?.getAudioTracks()[0];
    const tracksHealthy =
      Boolean(existingStream?.active) &&
      existingVideo?.readyState === 'live' &&
      existingVideo.enabled &&
      existingAudio?.readyState === 'live';

    if (tracksHealthy && existingStream) {
      await ensureAudioGraph('play-and-record');
      // Ensure hardware video pipeline is actively delivering frames (e.g. after backgrounding)
      await waitForLiveVideoFrame(existingStream, 700);
      return true;
    }

    // Tear down any stale or OS-reclaimed stream before requesting fresh hardware capture
    if (existingStream) {
      existingStream.getTracks().forEach((t) => t.stop());
      cameraStreamRef.current = null;
      setPreviewStream(null);
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setDiagnostics((prev) => ({
        ...prev,
        micActive: false,
        cameraActive: false,
        errorMessage: '当前浏览器不支持摄像头与麦克风采集，请使用 Safari 或 Chrome 最新版并通过 HTTPS 打开。',
      }));
      return false;
    }

    try {
      const ctx = await ensureAudioGraph('play-and-record');

      const constraintTiers: MediaStreamConstraints[] = [
        {
          video: {
            facingMode: { ideal: 'user' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
            frameRate: { ideal: 30 },
          },
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
            channelCount: 1,
            sampleRate: { ideal: 48000 },
          },
        },
        {
          video: { facingMode: 'user' },
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
        },
        {
          video: true,
          audio: true,
        },
      ];

      let stream: MediaStream | null = null;
      let lastConstraintErr: unknown = null;
      for (const constraints of constraintTiers) {
        try {
          stream = await navigator.mediaDevices.getUserMedia(constraints);
          break;
        } catch (err) {
          lastConstraintErr = err;
          // If permission was explicitly denied, do not retry fallback tiers
          if (err instanceof Error && err.name === 'NotAllowedError') {
            throw err;
          }
        }
      }

      if (!stream) {
        throw lastConstraintErr instanceof Error
          ? lastConstraintErr
          : new Error('无法拉起前置摄像头与麦克风');
      }

      cameraStreamRef.current = stream;
      setPreviewStream(stream);

      const audioTrack = stream.getAudioTracks()[0];
      const videoTrack = stream.getVideoTracks()[0];

      // Build studio mic chain inside Web Audio
      if (audioTrack && recorderAudioDestRef.current) {
        // Disconnect any previous mic source
        micSourceRef.current?.disconnect();

        const micOnlyStream = new MediaStream([audioTrack]);
        const micSource = ctx.createMediaStreamSource(micOnlyStream);

        const highPass = ctx.createBiquadFilter();
        highPass.type = 'highpass';
        highPass.frequency.value = configRef.current.highPassEnabled ? 80 : 10;
        highPass.Q.value = 0.707;

        const micGain = ctx.createGain();
        micGain.gain.value = configRef.current.micGain;

        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = configRef.current.limiterEnabled ? -3.5 : 0;
        limiter.knee.value = 6;
        limiter.ratio.value = configRef.current.limiterEnabled ? 12 : 1;
        limiter.attack.value = 0.003;
        limiter.release.value = 0.14;

        const analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        analyser.smoothingTimeConstant = 0.55;

        const earReturnGain = ctx.createGain();
        earReturnGain.gain.value = 0;

        micSource.connect(highPass);
        highPass.connect(micGain);
        micGain.connect(limiter);
        limiter.connect(analyser);
        limiter.connect(recorderAudioDestRef.current);
        limiter.connect(earReturnGain);
        earReturnGain.connect(ctx.destination);

        micSourceRef.current = micSource;
        highPassRef.current = highPass;
        micGainRef.current = micGain;
        limiterRef.current = limiter;
        micAnalyserRef.current = analyser;
        earReturnGainRef.current = earReturnGain;
      }

      const audioSettings = audioTrack?.getSettings?.() ?? {};
      const videoSettings = videoTrack?.getSettings?.() ?? {};

      setDiagnostics({
        micActive: Boolean(audioTrack),
        cameraActive: Boolean(videoTrack),
        sampleRate: audioSettings.sampleRate ?? ctx.sampleRate ?? null,
        echoCancellation:
          typeof audioSettings.echoCancellation === 'boolean'
            ? audioSettings.echoCancellation
            : false,
        noiseSuppression:
          typeof audioSettings.noiseSuppression === 'boolean'
            ? audioSettings.noiseSuppression
            : false,
        autoGainControl:
          typeof audioSettings.autoGainControl === 'boolean'
            ? audioSettings.autoGainControl
            : false,
        videoResolution:
          videoSettings.width && videoSettings.height
            ? `${videoSettings.width} × ${videoSettings.height}`
            : null,
        recorderMimeType: getBestRecorderMimeType().mimeType || 'video/webm',
        errorMessage: null,
      });

      if (videoTrack) {
        videoTrack.onended = () => {
          if (cameraStreamRef.current === stream) {
            setDiagnostics((prev) => ({ ...prev, cameraActive: false }));
          }
        };
      }

      // Wait for the camera hardware ISP to emit its first real non-black video frame
      await waitForLiveVideoFrame(stream, 1200);

      applyAudioConfigToNodes(configRef.current);
      return true;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.name === 'NotAllowedError'
            ? '摄像头或麦克风权限被拒绝，请在浏览器地址栏允许访问后重试。'
            : err.name === 'NotFoundError'
              ? '未检测到可用的前置摄像头或麦克风设备。'
              : `设备初始化失败：${err.message}`
          : '无法访问摄像头或麦克风，请检查系统权限。';
      setDiagnostics((prev) => ({
        ...prev,
        micActive: false,
        cameraActive: false,
        errorMessage: msg,
      }));
      return false;
    }
  }, [ensureAudioGraph, applyAudioConfigToNodes]);

  const teardownMirroredCapture = useCallback(() => {
    if (mirroredCaptureRef.current) {
      mirroredCaptureRef.current.stop();
      mirroredCaptureRef.current = null;
    }
  }, []);

  const stopDevices = useCallback(() => {
    teardownMirroredCapture();
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((t) => t.stop());
      cameraStreamRef.current = null;
    }
    setPreviewStream(null);
    micSourceRef.current?.disconnect();
    micSourceRef.current = null;
    micAnalyserRef.current = null;
    setMicLevelDb(-60);
    setIsClipping(false);
    configureMobileAudioSession('playback');
    setDiagnostics((prev) => ({
      ...prev,
      micActive: false,
      cameraActive: false,
    }));
  }, [teardownMirroredCapture]);

  // Stop accompaniment audio source cleanly
  const stopAccompanimentNode = useCallback(() => {
    if (accSourceRef.current) {
      try {
        accSourceRef.current.onended = null;
        accSourceRef.current.stop();
        accSourceRef.current.disconnect();
      } catch {
        // ignore if already stopped
      }
      accSourceRef.current = null;
    }
    isPlayingRef.current = false;
    setIsPlaying(false);
  }, []);

  // Decode audioData whenever active piece changes
  useEffect(() => {
    let cancelled = false;

    const decode = async () => {
      stopAccompanimentNode();
      playOffsetSecRef.current = 0;
      currentTimeRef.current = 0;
      setCurrentTime(0);

      if (!audioData) {
        audioBufferRef.current = null;
        durationRef.current = 0;
        setDuration(0);
        setWaveformPeaks([]);
        return;
      }

      setIsDecodingAudio(true);
      try {
        // Use OfflineAudioContext or active AudioContext to decode safely without mutating caller ArrayBuffer
        const copy = audioData.slice(0);
        const AudioCtxCtor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const decodeCtx = audioCtxRef.current ?? new AudioCtxCtor();
        if (!audioCtxRef.current) {
          // If AudioContext not yet wired, close temp decode ctx after decoding
          const decoded = await decodeCtx.decodeAudioData(copy);
          await decodeCtx.close().catch(() => {});
          if (cancelled) return;
          audioBufferRef.current = decoded;
          durationRef.current = decoded.duration;
          setDuration(decoded.duration);
          setWaveformPeaks(computeWaveformPeaks(decoded, 140));
        } else {
          const decoded = await decodeCtx.decodeAudioData(copy);
          if (cancelled) return;
          audioBufferRef.current = decoded;
          durationRef.current = decoded.duration;
          setDuration(decoded.duration);
          setWaveformPeaks(computeWaveformPeaks(decoded, 140));
        }
      } catch (err) {
        console.error('Accompaniment decode error:', err);
      } finally {
        if (!cancelled) setIsDecodingAudio(false);
      }
    };

    decode();
    return () => {
      cancelled = true;
    };
  }, [audioData, stopAccompanimentNode]);

  // Internal helper: start accompaniment from a specific timestamp
  const playAccompanimentFrom = useCallback(
    async (startSec: number) => {
      const buffer = audioBufferRef.current;
      if (!buffer) return;
      const ctx = await ensureAudioGraph();
      stopAccompanimentNode();

      const safeStart = Math.max(0, Math.min(startSec, Math.max(0, buffer.duration - 0.05)));
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = configRef.current.playbackRate;
      if (accBusGainRef.current) {
        src.connect(accBusGainRef.current);
      } else {
        src.connect(ctx.destination);
      }

      playOffsetSecRef.current = safeStart;
      playStartCtxTimeRef.current = ctx.currentTime;
      currentTimeRef.current = safeStart;
      setCurrentTime(safeStart);

      src.onended = () => {
        // Ignore if replaced by a newer source
        if (accSourceRef.current !== src) return;
        accSourceRef.current = null;
        isPlayingRef.current = false;
        setIsPlaying(false);
        playOffsetSecRef.current = buffer.duration;
        currentTimeRef.current = buffer.duration;
        setCurrentTime(buffer.duration);

        // If recording reached end of accompaniment, finalize segment for review automatically
        if (phaseRef.current === 'recording') {
          pauseAndReviewInternal();
        }
      };

      accSourceRef.current = src;
      isPlayingRef.current = true;
      setIsPlaying(true);
      src.start(0, safeStart);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ensureAudioGraph, stopAccompanimentNode]
  );

  const pauseAccompaniment = useCallback(() => {
    if (!isPlayingRef.current) return;
    const ctx = audioCtxRef.current;
    if (ctx) {
      const elapsed = (ctx.currentTime - playStartCtxTimeRef.current) * configRef.current.playbackRate;
      const pos = Math.min(durationRef.current, playOffsetSecRef.current + elapsed);
      playOffsetSecRef.current = pos;
      currentTimeRef.current = pos;
      setCurrentTime(pos);
    }
    stopAccompanimentNode();
  }, [stopAccompanimentNode]);

  const togglePlayAccompaniment = useCallback(async () => {
    if (phaseRef.current === 'recording' || phaseRef.current === 'countdown' || phaseRef.current === 'preroll') {
      return;
    }
    if (isPlayingRef.current) {
      pauseAccompaniment();
    } else {
      const startAt =
        currentTimeRef.current >= durationRef.current - 0.1 ? 0 : currentTimeRef.current;
      await playAccompanimentFrom(startAt);
    }
  }, [pauseAccompaniment, playAccompanimentFrom]);

  const seekAccompaniment = useCallback(
    (targetSec: number) => {
      if (phaseRef.current === 'recording' || phaseRef.current === 'preroll') return;
      const clamped = Math.max(0, Math.min(durationRef.current, targetSec));
      playOffsetSecRef.current = clamped;
      currentTimeRef.current = clamped;
      setCurrentTime(clamped);
      if (isPlayingRef.current) {
        playAccompanimentFrom(clamped);
      }
    },
    [playAccompanimentFrom]
  );

  // Start MediaRecorder pass with front camera video + routed Web Audio track (Android/iOS resilient)
  const beginMediaRecorderCapture = useCallback(
    (startSec: number, pdfPage: number, scrollRatio: number) => {
      const camStream = cameraStreamRef.current;
      const recAudioDest = recorderAudioDestRef.current;
      if (!camStream) {
        const msg = '摄像头未就绪，请重新开启镜头后再录制。';
        setDiagnostics((prev) => ({ ...prev, errorMessage: msg }));
        onRecordingError?.(msg);
        pauseAccompaniment();
        setPhase('idle');
        return;
      }

      const rawVideoTracks = camStream
        .getVideoTracks()
        .filter((t) => t.readyState === 'live' && t.enabled);
      if (rawVideoTracks.length === 0) {
        teardownMirroredCapture();
        const msg = '摄像头画面通道已中断，请点击录制重新唤起镜头。';
        setDiagnostics((prev) => ({ ...prev, cameraActive: false, errorMessage: msg }));
        onRecordingError?.(msg);
        pauseAccompaniment();
        setPhase('idle');
        return;
      }

      // If mirror flip is enabled, prefer the pre-warmed mirrored canvas stream so the recorded
      // video file itself is horizontally flipped across review, preview, and export.
      const wantMirror = configRef.current.mirrorPreview;
      const mirroredTracks =
        wantMirror && mirroredCaptureRef.current
          ? mirroredCaptureRef.current.stream
              .getVideoTracks()
              .filter((t) => t.readyState === 'live' && t.enabled)
          : [];
      const usingMirroredCanvas = mirroredTracks.length > 0;
      const videoTracks = usingMirroredCanvas ? mirroredTracks : rawVideoTracks;
      const needsMirrorDisplay = wantMirror && !usingMirroredCanvas;
      if (!usingMirroredCanvas) {
        teardownMirroredCapture();
      }

      const audioTracks =
        recAudioDest && recAudioDest.stream.getAudioTracks().length > 0
          ? recAudioDest.stream.getAudioTracks()
          : camStream.getAudioTracks();

      const combinedStream = new MediaStream([...videoTracks, ...audioTracks]);
      const { mimeType } = getBestRecorderMimeType();

      let recorder: MediaRecorder;
      try {
        recorder = createResilientMediaRecorder(combinedStream, mimeType, 2_800_000, 128_000);
      } catch (err) {
        teardownMirroredCapture();
        const msg =
          err instanceof Error ? `录像启动失败：${err.message}` : '当前设备不支持视频录制编码。';
        setDiagnostics((prev) => ({
          ...prev,
          errorMessage: msg,
        }));
        onRecordingError?.(msg);
        pauseAccompaniment();
        setPhase('idle');
        return;
      }

      recorderChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recorderChunksRef.current.push(ev.data);
        }
      };

      recorder.onerror = () => {
        const msg = '录制编码遇到系统中断，已安全停止，请重新开始录制。';
        recorderRef.current = null;
        activeTakeMetaRef.current = null;
        teardownMirroredCapture();
        pauseAccompaniment();
        setPhase('idle');
        setDiagnostics((prev) => ({ ...prev, errorMessage: msg }));
        onRecordingError?.(msg);
      };

      activeTakeMetaRef.current = {
        startSec,
        pdfPage,
        scrollRatio,
        startedAtMs: performance.now(),
        needsMirrorDisplay,
      };

      recorderRef.current = recorder;
      try {
        startMediaRecorderCompat(recorder, recorder.mimeType || mimeType);
      } catch (err) {
        const msg =
          err instanceof Error ? `录像未能启动：${err.message}` : '录像启动异常，请重试。';
        recorderRef.current = null;
        activeTakeMetaRef.current = null;
        teardownMirroredCapture();
        setDiagnostics((prev) => ({ ...prev, errorMessage: msg }));
        onRecordingError?.(msg);
        pauseAccompaniment();
        setPhase('idle');
        return;
      }

      setActiveTakeElapsed(0);
      setPhase('recording');
    },
    [onRecordingError, pauseAccompaniment, teardownMirroredCapture]
  );

  // Internal stop & commit segment for instant review
  const pauseAndReviewInternal = useCallback(() => {
    pauseAccompaniment();
    const recorder = recorderRef.current;
    const meta = activeTakeMetaRef.current;

    if (!recorder || !meta) {
      setPhase('idle');
      return;
    }

    const endSec = currentTimeRef.current;
    const wallDurationSec = Math.max(0.4, (performance.now() - meta.startedAtMs) / 1000);

    recorder.onstop = () => {
      const resolvedMime = recorder.mimeType || getBestRecorderMimeType().mimeType || 'video/webm';
      const blob = new Blob(recorderChunksRef.current, { type: resolvedMime });

      recorderRef.current = null;
      activeTakeMetaRef.current = null;
      teardownMirroredCapture();

      // Reject empty / corrupt 0-frame captures instead of entering a black review screen
      if (blob.size < 1024) {
        const msg = '本次录制未能采集到有效视频画面，已自动回到起点，请重新录制。';
        playOffsetSecRef.current = meta.startSec;
        currentTimeRef.current = meta.startSec;
        setCurrentTime(meta.startSec);
        onRestoreScorePosition?.(meta.pdfPage, meta.scrollRatio);
        setDiagnostics((prev) => ({ ...prev, errorMessage: msg }));
        onRecordingError?.(msg);
        setPhase('idle');
        return;
      }

      const url = URL.createObjectURL(blob);
      const nextIndex = segmentsRef.current.length + 1;

      const newSegment: TakeSegment = {
        id: uid('seg'),
        index: nextIndex,
        blob,
        url,
        mimeType: resolvedMime,
        startSec: meta.startSec,
        endSec: Math.max(meta.startSec + 0.2, endSec),
        durationSec: wallDurationSec,
        pdfPage: meta.pdfPage,
        scrollRatio: meta.scrollRatio,
        createdAt: Date.now(),
        needsMirrorDisplay: meta.needsMirrorDisplay || undefined,
      };

      // Switch to loud speaker playback mode while reviewing recorded video on iOS
      configureMobileAudioSession('playback');
      setPendingReviewSegment(newSegment);
      setPhase('reviewing');
    };

    stopMediaRecorderCompat(recorder);
  }, [onRecordingError, onRestoreScorePosition, pauseAccompaniment, teardownMirroredCapture]);

  // Cancel countdown / preroll if user aborts before recording starts
  const cancelLeadIn = useCallback(() => {
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    preRollTargetSecRef.current = null;
    preRollScoreMetaRef.current = null;
    teardownMirroredCapture();
    pauseAccompaniment();
    setCountdownValue(0);
    setPreRollRemainingSec(0);
    setPhase('idle');
  }, [pauseAccompaniment, teardownMirroredCapture]);

  // Start a new take OR continue seamlessly from last approved segment
  const startOrContinueRecording = useCallback(
    async (pdfPage: number, scrollRatio: number, explicitPunchInSec?: number) => {
      setMetronomeSolo(false);
      const ready = await initDevices();
      if (!ready) return;

      // Pre-warm mirrored canvas stream before countdown/preroll so punch-in starts with zero delay
      teardownMirroredCapture();
      if (configRef.current.mirrorPreview && cameraStreamRef.current) {
        mirroredCaptureRef.current = await createMirroredVideoStream(cameraStreamRef.current, 30);
      }

      const hasApproved = segmentsRef.current.length > 0;
      const defaultStart =
        explicitPunchInSec !== undefined
          ? explicitPunchInSec
          : hasApproved
            ? segmentsRef.current[segmentsRef.current.length - 1].endSec
            : currentTimeRef.current >= durationRef.current - 0.3
              ? 0
              : currentTimeRef.current;

      // Case 1: Continuing after an approved segment with 2s Pre-Roll lead-in
      if (hasApproved && configRef.current.preRollEnabled && defaultStart >= 0.8 && audioBufferRef.current) {
        const leadInSec = Math.min(2.0, defaultStart);
        const preRollStart = Math.max(0, defaultStart - leadInSec);
        preRollTargetSecRef.current = defaultStart;
        preRollScoreMetaRef.current = { pdfPage, scrollRatio };
        setPreRollRemainingSec(leadInSec);
        setPhase('preroll');
        await playAccompanimentFrom(preRollStart);
        return;
      }

      // Case 2: 3-second visual countdown before take
      if (configRef.current.countdownEnabled) {
        setPhase('countdown');
        setCountdownValue(3);
        let remaining = 3;
        countdownTimerRef.current = window.setInterval(async () => {
          remaining -= 1;
          if (remaining > 0) {
            setCountdownValue(remaining);
          } else {
            if (countdownTimerRef.current !== null) {
              window.clearInterval(countdownTimerRef.current);
              countdownTimerRef.current = null;
            }
            setCountdownValue(0);
            if (audioBufferRef.current) {
              await playAccompanimentFrom(defaultStart);
            }
            beginMediaRecorderCapture(defaultStart, pdfPage, scrollRatio);
          }
        }, 1000);
        return;
      }

      // Case 3: Immediate start
      if (audioBufferRef.current) {
        await playAccompanimentFrom(defaultStart);
      }
      beginMediaRecorderCapture(defaultStart, pdfPage, scrollRatio);
    },
    [initDevices, playAccompanimentFrom, beginMediaRecorderCapture, teardownMirroredCapture]
  );

  // User approves the reviewed take -> lock into timeline & set playhead to endSec
  const keepPendingSegment = useCallback(() => {
    if (!pendingReviewSegment) return null;
    const approved = pendingReviewSegment;
    setSegments((prev) => [...prev, approved]);
    setPendingReviewSegment(null);
    setPhase('idle');

    // Lock playhead cleanly at the exact end of the kept segment
    playOffsetSecRef.current = approved.endSec;
    currentTimeRef.current = approved.endSec;
    setCurrentTime(approved.endSec);
    return approved;
  }, [pendingReviewSegment]);

  // One-click approve & immediately punch-in next segment
  const keepAndContinueRecording = useCallback(
    async (pdfPage: number, scrollRatio: number) => {
      if (!pendingReviewSegment) return;
      const approved = pendingReviewSegment;
      const nextSegments = [...segmentsRef.current, approved];
      segmentsRef.current = nextSegments;
      setSegments(nextSegments);
      setPendingReviewSegment(null);

      playOffsetSecRef.current = approved.endSec;
      currentTimeRef.current = approved.endSec;
      setCurrentTime(approved.endSec);

      await startOrContinueRecording(pdfPage, scrollRatio, approved.endSec);
    },
    [pendingReviewSegment, startOrContinueRecording]
  );

  // User rejects the reviewed take -> delete & auto-rewind MP3 + PDF score to segment start!
  const discardPendingSegment = useCallback(() => {
    if (!pendingReviewSegment) return;
    const { url, startSec, pdfPage, scrollRatio } = pendingReviewSegment;
    URL.revokeObjectURL(url);
    setPendingReviewSegment(null);
    setPhase('idle');

    playOffsetSecRef.current = startSec;
    currentTimeRef.current = startSec;
    setCurrentTime(startSec);
    onRestoreScorePosition?.(pdfPage, scrollRatio);
  }, [pendingReviewSegment, onRestoreScorePosition]);

  // Delete last approved segment (or from a given index to the tail) & rewind cleanly
  const deleteSegmentsFromIndex = useCallback(
    (startIndex: number) => {
      const current = segmentsRef.current;
      if (startIndex < 0 || startIndex >= current.length) return;

      const removed = current.slice(startIndex);
      const remaining = current.slice(0, startIndex);
      const firstRemoved = removed[0];

      removed.forEach((seg) => URL.revokeObjectURL(seg.url));
      setSegments(remaining);

      const rewindSec = firstRemoved.startSec;
      playOffsetSecRef.current = rewindSec;
      currentTimeRef.current = rewindSec;
      setCurrentTime(rewindSec);
      onRestoreScorePosition?.(firstRemoved.pdfPage, firstRemoved.scrollRatio);
    },
    [onRestoreScorePosition]
  );

  const clearAllSegments = useCallback(() => {
    if (pendingReviewSegment) {
      URL.revokeObjectURL(pendingReviewSegment.url);
      setPendingReviewSegment(null);
    }
    segmentsRef.current.forEach((s) => URL.revokeObjectURL(s.url));
    setSegments([]);
    setPhase('idle');
    playOffsetSecRef.current = 0;
    currentTimeRef.current = 0;
    setCurrentTime(0);
    onRestoreScorePosition?.(1, 0);
  }, [pendingReviewSegment, onRestoreScorePosition]);

  // Animation loop: updates playback clock, A-B loop, Pre-Roll auto punch-in, and live dB VU meter
  useEffect(() => {
    let rafId = 0;
    const meterBuffer = new Float32Array(1024);

    const tick = () => {
      // 1. Update accompaniment playhead & check Pre-Roll punch-in / A-B Loop
      if (isPlayingRef.current && audioCtxRef.current) {
        const elapsed =
          (audioCtxRef.current.currentTime - playStartCtxTimeRef.current) *
          configRef.current.playbackRate;
        const pos = Math.min(durationRef.current, playOffsetSecRef.current + elapsed);
        currentTimeRef.current = pos;
        setCurrentTime(pos);

        // Pre-Roll automatic seamless punch-in!
        if (phaseRef.current === 'preroll' && preRollTargetSecRef.current !== null) {
          const target = preRollTargetSecRef.current;
          const remaining = Math.max(0, target - pos);
          setPreRollRemainingSec(remaining);
          if (pos >= target - 0.03) {
            const scoreMeta = preRollScoreMetaRef.current ?? { pdfPage: 1, scrollRatio: 0 };
            preRollTargetSecRef.current = null;
            preRollScoreMetaRef.current = null;
            setPreRollRemainingSec(0);
            beginMediaRecorderCapture(target, scoreMeta.pdfPage, scoreMeta.scrollRatio);
          }
        }

        // Practice A-B Loop (only when not recording)
        const loop = loopRangeRef.current;
        if (
          phaseRef.current === 'idle' &&
          loop.enabled &&
          loop.aSec !== null &&
          loop.bSec !== null &&
          loop.bSec > loop.aSec + 0.5 &&
          pos >= loop.bSec
        ) {
          playAccompanimentFrom(loop.aSec);
        }
      }

      // 2. Update active recording elapsed counter
      if (phaseRef.current === 'recording' && activeTakeMetaRef.current) {
        setActiveTakeElapsed((performance.now() - activeTakeMetaRef.current.startedAtMs) / 1000);
      }

      // 3. Update live microphone RMS dB & peak clipping guard
      const analyser = micAnalyserRef.current;
      if (analyser) {
        analyser.getFloatTimeDomainData(meterBuffer);
        let sumSq = 0;
        let peak = 0;
        for (let i = 0; i < meterBuffer.length; i++) {
          const v = Math.abs(meterBuffer[i]);
          sumSq += v * v;
          if (v > peak) peak = v;
        }
        const rms = Math.sqrt(sumSq / meterBuffer.length);
        const db = rms > 0.00001 ? Math.max(-60, Math.min(0, 20 * Math.log10(rms))) : -60;
        setMicLevelDb(db);
        setIsClipping(peak >= 0.94);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [beginMediaRecorderCapture, playAccompanimentFrom]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (countdownTimerRef.current !== null) {
        window.clearInterval(countdownTimerRef.current);
      }
      stopAccompanimentNode();
      stopDevices();
      audioCtxRef.current?.close().catch(() => {});
    };
  }, [stopAccompanimentNode, stopDevices]);

  return {
    config,
    updateConfig,
    updateMetronome,
    tapTempo,
    metronomeSolo,
    toggleMetronomeSolo,
    stopMetronomeSolo,
    currentBeatIndex,
    isMetronomeTicking: shouldMetronomeTick,
    previewStream,
    diagnostics,
    initDevices,
    stopDevices,
    isPlaying,
    currentTime,
    duration,
    waveformPeaks,
    isDecodingAudio,
    togglePlayAccompaniment,
    pauseAccompaniment,
    seekAccompaniment,
    loopRange,
    setLoopRange,
    phase,
    countdownValue,
    preRollRemainingSec,
    activeTakeElapsed,
    segments,
    pendingReviewSegment,
    micLevelDb,
    isClipping,
    startOrContinueRecording,
    pauseAndReview: pauseAndReviewInternal,
    cancelLeadIn,
    keepPendingSegment,
    keepAndContinueRecording,
    discardPendingSegment,
    deleteSegmentsFromIndex,
    clearAllSegments,
  };
}

function computeWaveformPeaks(buffer: AudioBuffer, bars: number): number[] {
  const channelData = buffer.getChannelData(0);
  const blockSize = Math.max(1, Math.floor(channelData.length / bars));
  const peaks: number[] = [];
  let maxPeak = 0.001;

  for (let i = 0; i < bars; i++) {
    const start = i * blockSize;
    const end = Math.min(channelData.length, start + blockSize);
    let localMax = 0;
    // Sample stride for fast decoding on long MP3 files
    const stride = Math.max(1, Math.floor((end - start) / 200));
    for (let j = start; j < end; j += stride) {
      const val = Math.abs(channelData[j]);
      if (val > localMax) localMax = val;
    }
    peaks.push(localMax);
    if (localMax > maxPeak) maxPeak = localMax;
  }

  return peaks.map((p) => Math.max(0.08, p / maxPeak));
}
