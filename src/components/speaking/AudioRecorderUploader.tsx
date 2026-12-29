'use client';

import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  CheckCircle2,
  FileAudio,
  Mic,
  RotateCcw,
  Send,
  Square,
  Upload,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { pickSupportedAudioMimeType } from '@/lib/audio-recorder';
import { stopBrowserSpeech } from '@/lib/speaking-service';
import type { PendingGuestSpeakingAudio } from '@/lib/speaking-guest-audio';

const MAX_SPEAKING_UPLOAD_FILE_BYTES = 3_500_000;

export interface PendingSpeakingAudio {
  blob: Blob;
  durationSeconds: number;
  isUpload: boolean;
  fileName?: string;
  restored?: boolean;
}

export interface AudioRecorderUploaderHandle {
  stopAndSave: () => Promise<PendingSpeakingAudio | null>;
  stopAndDiscard: () => void;
}

export interface AudioRecorderUploaderProps {
  minRecordingSeconds: number;
  maxRecordingSeconds: number;
  isSubmitting: boolean;
  hasGradedResult: boolean;
  pendingAudio?: PendingSpeakingAudio | null;
  onPendingAudioChange?: (audio: PendingSpeakingAudio | null) => void;
  restoredAudio?: PendingGuestSpeakingAudio | null;
  savedAudio?: { blob: Blob; durationSeconds: number } | null;
  onSubmitAudio: (audioBlob: Blob | File, durationSeconds: number) => void;
  onActivityChange?: (state: { isRecording: boolean; hasPendingAudio: boolean }) => void;
}

const WAVE_BAR_MULTIPLIERS = [0.45, 0.72, 0.92, 1, 0.88, 0.68, 0.42] as const;

export const AudioRecorderUploader = forwardRef<
  AudioRecorderUploaderHandle,
  AudioRecorderUploaderProps
>(function AudioRecorderUploader(
  {
    minRecordingSeconds,
    maxRecordingSeconds,
    isSubmitting,
    hasGradedResult,
    pendingAudio = null,
    onPendingAudioChange,
    restoredAudio = null,
    savedAudio = null,
    onSubmitAudio,
    onActivityChange,
  },
  ref
) {
  const isControlledPending = typeof onPendingAudioChange === 'function';

  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const [retakeExpandedFor, setRetakeExpandedFor] = useState<Blob | 'none' | null>(null);
  const [confirmShortSubmit, setConfirmShortSubmit] = useState(false);

  // Uncontrolled fallback state if parent does not pass onPendingAudioChange
  const [localPendingAudio, setLocalPendingAudio] = useState<PendingSpeakingAudio | null>(null);
  const effectivePending = isControlledPending ? pendingAudio : localPendingAudio;

  const updatePendingAudio = useCallback(
    (next: PendingSpeakingAudio | null) => {
      setConfirmShortSubmit(false);
      if (isControlledPending) {
        onPendingAudioChange(next);
      } else {
        setLocalPendingAudio(next);
      }
    },
    [isControlledPending, onPendingAudioChange]
  );

  // Leak-free ObjectURLs paired with deterministic useEffect cleanup
  const [pendingUrl, setPendingUrl] = useState<string | null>(null);
  const pendingBlob = effectivePending?.blob ?? null;
  useEffect(() => {
    if (typeof window === 'undefined' || !pendingBlob) {
      setPendingUrl(null);
      return;
    }
    const url = URL.createObjectURL(pendingBlob);
    setPendingUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [pendingBlob]);

  const [savedAudioUrl, setSavedAudioUrl] = useState<string | null>(null);
  const savedBlob = savedAudio?.blob ?? null;
  useEffect(() => {
    if (typeof window === 'undefined' || !savedBlob) {
      setSavedAudioUrl(null);
      return;
    }
    const url = URL.createObjectURL(savedBlob);
    setSavedAudioUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [savedBlob]);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const startingMicRef = useRef(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const levelRafRef = useRef<number | null>(null);
  const waveBarRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const micStatusRef = useRef<HTMLSpanElement | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const secondsRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const appliedRestoredKeyRef = useRef<string | null>(null);
  const discardOnStopRef = useRef(false);
  const pendingStopResolverRef = useRef<((audio: PendingSpeakingAudio | null) => void) | null>(
    null
  );
  const updatePendingAudioRef = useRef(updatePendingAudio);

  useEffect(() => {
    updatePendingAudioRef.current = updatePendingAudio;
  }, [updatePendingAudio]);

  // POST-044: Update live mic visualizer bars directly via DOM refs (0 React re-renders/frame)
  const applyMicLevelToDom = useCallback((scaled: number) => {
    const active = scaled > 0.05;
    for (let i = 0; i < WAVE_BAR_MULTIPLIERS.length; i += 1) {
      const bar = waveBarRefs.current[i];
      if (!bar) continue;
      const pct = Math.max(
        18,
        Math.min(100, Math.round((0.15 + scaled * WAVE_BAR_MULTIPLIERS[i]) * 100))
      );
      bar.style.height = `${pct}%`;
      bar.classList.toggle('bg-emerald-500', active);
      bar.classList.toggle('dark:bg-emerald-400', active);
      bar.classList.toggle('bg-slate-300', !active);
      bar.classList.toggle('dark:bg-slate-600', !active);
    }
    if (micStatusRef.current) {
      micStatusRef.current.textContent = active
        ? 'Mic đang thu tốt'
        : 'Hãy nói gần micro...';
    }
  }, []);

  const stopMeter = useCallback(() => {
    if (levelRafRef.current !== null) {
      window.cancelAnimationFrame(levelRafRef.current);
      levelRafRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    applyMicLevelToDom(0);
  }, [applyMicLevelToDom]);

  const stopTracks = useCallback(() => {
    stopMeter();
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, [stopMeter]);

  const startMeter = useCallback((stream: MediaStream) => {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    try {
      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.72;
      source.connect(analyser);
      audioCtxRef.current = ctx;

      const samples = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (!audioCtxRef.current) return;
        analyser.getByteTimeDomainData(samples);
        let sumSquares = 0;
        for (let i = 0; i < samples.length; i += 1) {
          const normalized = (samples[i] - 128) / 128;
          sumSquares += normalized * normalized;
        }
        const rms = Math.sqrt(sumSquares / samples.length);
        const scaled = Math.min(1, rms * 4.2);
        applyMicLevelToDom(scaled);
        levelRafRef.current = window.requestAnimationFrame(tick);
      };
      levelRafRef.current = window.requestAnimationFrame(tick);
    } catch {
      // Gracefully fall back if Web Audio API is unavailable
    }
  }, [applyMicLevelToDom]);

  // Restore pending audio captured before guest sign-in
  useEffect(() => {
    if (!restoredAudio) return;
    const token = `${restoredAudio.key}:${restoredAudio.savedAt}`;
    if (appliedRestoredKeyRef.current === token) return;
    appliedRestoredKeyRef.current = token;

    const rafId = window.requestAnimationFrame(() => {
      if (restoredAudio.isUpload && typeof File !== 'undefined') {
        const restoredFile =
          restoredAudio.blob instanceof File
            ? restoredAudio.blob
            : new File([restoredAudio.blob], restoredAudio.fileName || 'speaking-answer.m4a', {
                type: restoredAudio.blob.type || 'audio/mp4',
              });
        updatePendingAudioRef.current({
          blob: restoredFile,
          durationSeconds: restoredAudio.durationSeconds,
          isUpload: true,
          fileName: restoredFile.name,
          restored: true,
        });
      } else {
        updatePendingAudioRef.current({
          blob: restoredAudio.blob,
          durationSeconds: Math.max(1, restoredAudio.durationSeconds),
          isUpload: false,
          restored: true,
        });
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [restoredAudio]);

  // Cleanup on unmount — always stop MediaRecorder and release microphone tracks
  const unmountedRef = useRef(false);
  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      discardOnStopRef.current = true;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore stop race on unmount
        }
      }
      mediaRecorderRef.current = null;
      stopTracks();
      if (pendingStopResolverRef.current) {
        pendingStopResolverRef.current(null);
        pendingStopResolverRef.current = null;
      }
    };
  }, [stopTracks]);

  const savedAudioToken: Blob | 'none' = savedAudio?.blob ?? 'none';
  const retakeExpanded =
    retakeExpandedFor !== null && retakeExpandedFor === savedAudioToken;

  const activeAudioRaw = effectivePending?.blob ?? null;
  const hasPendingAudio = Boolean(
    activeAudioRaw && (!hasGradedResult || savedAudio?.blob !== activeAudioRaw)
  );

  useEffect(() => {
    onActivityChange?.({
      isRecording,
      hasPendingAudio,
    });
  }, [isRecording, hasPendingAudio, onActivityChange]);

  const stopRecording = useCallback(() => {
    discardOnStopRef.current = false;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore already-stopped recorder
      }
    }
    stopTracks();
    setIsRecording(false);
  }, [stopTracks]);

  const stopAndDiscard = useCallback(() => {
    discardOnStopRef.current = true;
    chunksRef.current = [];
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore already-stopped recorder
      }
    }
    stopTracks();
    setIsRecording(false);
    setRecordSeconds(0);
    if (pendingStopResolverRef.current) {
      pendingStopResolverRef.current(null);
      pendingStopResolverRef.current = null;
    }
  }, [stopTracks]);

  const stopAndSave = useCallback((): Promise<PendingSpeakingAudio | null> => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === 'inactive') {
      stopTracks();
      setIsRecording(false);
      return Promise.resolve(effectivePending ?? null);
    }

    discardOnStopRef.current = false;
    return new Promise<PendingSpeakingAudio | null>((resolve) => {
      let settled = false;
      const finish = (audio: PendingSpeakingAudio | null) => {
        if (settled) return;
        settled = true;
        pendingStopResolverRef.current = null;
        resolve(audio);
      };
      pendingStopResolverRef.current = finish;

      const timeoutId = window.setTimeout(() => {
        stopTracks();
        setIsRecording(false);
        finish(null);
      }, 1000);

      const originalResolve = pendingStopResolverRef.current;
      pendingStopResolverRef.current = (audio) => {
        window.clearTimeout(timeoutId);
        originalResolve(audio);
      };

      try {
        recorder.stop();
      } catch {
        stopTracks();
        setIsRecording(false);
        finish(null);
      }
      setIsRecording(false);
    });
  }, [effectivePending, stopTracks]);

  useImperativeHandle(
    ref,
    () => ({
      stopAndSave,
      stopAndDiscard,
    }),
    [stopAndSave, stopAndDiscard]
  );

  const startRecording = async () => {
    if (startingMicRef.current || isRecording) return;
    startingMicRef.current = true;
    stopBrowserSpeech();
    setMicError(null);
    setConfirmShortSubmit(false);
    if (
      typeof window === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      startingMicRef.current = false;
      setMicError(
        'Trình duyệt của bạn không hỗ trợ thu âm trực tiếp (MediaRecorder API). Bạn có thể tải file âm thanh lên ở nút bên dưới.'
      );
      return;
    }

    try {
      stopTracks();
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      } catch (constraintErr) {
        const errName = constraintErr instanceof Error ? constraintErr.name : '';
        if (
          errName === 'NotAllowedError' ||
          errName === 'PermissionDeniedError' ||
          errName === 'NotFoundError'
        ) {
          throw constraintErr;
        }
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }
      if (unmountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      if (streamRef.current && streamRef.current !== stream) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      streamRef.current = stream;
      startMeter(stream);

      const selectedMime = pickSupportedAudioMimeType();
      const recorder = selectedMime
        ? new MediaRecorder(stream, { mimeType: selectedMime })
        : new MediaRecorder(stream);

      discardOnStopRef.current = false;
      chunksRef.current = [];
      secondsRef.current = 0;
      setRecordSeconds(0);

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        stopTracks();
        const shouldDiscard = discardOnStopRef.current || unmountedRef.current;
        if (shouldDiscard) {
          chunksRef.current = [];
          if (pendingStopResolverRef.current) {
            pendingStopResolverRef.current(null);
          }
          return;
        }
        const effectiveMime =
          recorder.mimeType ||
          selectedMime ||
          chunksRef.current[0]?.type ||
          'audio/mp4';
        const blob = new Blob(chunksRef.current, {
          type: effectiveMime,
        });
        chunksRef.current = [];
        if (blob.size > 0) {
          const nextPending: PendingSpeakingAudio = {
            blob,
            durationSeconds: Math.max(1, secondsRef.current),
            isUpload: false,
          };
          updatePendingAudioRef.current(nextPending);
          if (pendingStopResolverRef.current) {
            pendingStopResolverRef.current(nextPending);
          }
        } else if (pendingStopResolverRef.current) {
          pendingStopResolverRef.current(null);
        }
      };

      mediaRecorderRef.current = recorder;
      // Avoid 250ms timeslice on Safari/WebKit audio/mp4 (known to produce corrupt/empty chunks)
      const isWebmOrOgg = /^audio\/(?:webm|ogg)/i.test(selectedMime);
      if (isWebmOrOgg) {
        recorder.start(250);
      } else {
        recorder.start();
      }
      setIsRecording(true);

      timerRef.current = window.setInterval(() => {
        secondsRef.current += 1;
        setRecordSeconds(secondsRef.current);
        if (secondsRef.current >= maxRecordingSeconds) {
          stopRecording();
        }
      }, 1000);
    } catch (err) {
      stopTracks();
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setMicError(
          'Trình duyệt đang chặn quyền truy cập Micro. Vui lòng cấp quyền Micro trên thanh địa chỉ rồi bấm thử lại, hoặc tải file âm thanh lên.'
        );
      } else if (name === 'NotFoundError') {
        setMicError(
          'Không tìm thấy thiết bị Micro trên máy của bạn. Hãy kết nối tai nghe/mic hoặc tải file âm thanh lên.'
        );
      } else {
        setMicError(
          'Không thể khởi động Micro. Vui lòng kiểm tra quyền truy cập hoặc sử dụng tùy chọn tải file âm thanh.'
        );
      }
    } finally {
      startingMicRef.current = false;
    }
  };

  const clearPendingAudio = () => {
    setRecordSeconds(0);
    updatePendingAudio(null);
  };

  const handleUploadChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_SPEAKING_UPLOAD_FILE_BYTES) {
      setMicError(
        'Tệp âm thanh vượt quá 3,5 MB. Vui lòng chọn tệp gọn hơn (dưới 3,5 MB dạng .m4a, .mp3 hoặc .wav).'
      );
      return;
    }
    setMicError(null);
    updatePendingAudio({
      blob: file,
      durationSeconds: 0,
      isUpload: true,
      fileName: file.name,
    });
  };

  const isRecordedPending = Boolean(effectivePending && !effectivePending.isUpload);
  const isUploadedPending = Boolean(effectivePending && effectivePending.isUpload);
  const restoredNotice = Boolean(effectivePending?.restored);

  const activeAudio = effectivePending?.blob ?? null;
  const activeDuration = effectivePending
    ? effectivePending.isUpload
      ? effectivePending.durationSeconds || minRecordingSeconds
      : effectivePending.durationSeconds
    : 0;
  const playbackUrl = pendingUrl ?? savedAudioUrl;
  const showCompactGradedBar =
    hasGradedResult && !isRecording && !retakeExpanded && !hasPendingAudio;

  const progressPct = Math.min(
    100,
    Math.round((recordSeconds / Math.max(1, maxRecordingSeconds)) * 100)
  );
  const reachedMin = recordSeconds >= minRecordingSeconds;

  if (showCompactGradedBar) {
    return (
      <div className="space-y-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-3.5 dark:border-emerald-900/70 dark:bg-emerald-950/30">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            Đã chấm câu này
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={isSubmitting}
            onClick={() => setRetakeExpandedFor(savedAudioToken)}
            className="h-8 shrink-0 px-2.5 text-xs"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Thu lại câu này
          </Button>
        </div>
        {playbackUrl && (
          <audio
            controls
            src={playbackUrl}
            aria-label="Nghe lại bài nói bạn vừa thu"
            className="block h-10 w-full"
          />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {/* Microphone Error Banner */}
      {micError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{micError}</span>
        </div>
      )}

      {restoredNotice && hasPendingAudio && !isRecording && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-2.5 text-xs font-medium text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>
            Đã khôi phục bản thu âm vừa làm của bạn — bấm <strong>Gửi chấm điểm</strong> ngay bên dưới.
          </span>
        </div>
      )}

      {/* Center Microphone Recorder + Upload Box */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        {hasGradedResult && retakeExpanded && !isRecording && (
          <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2.5 dark:border-slate-800">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
              Thu lại câu trả lời mới
            </span>
            <button
              type="button"
              onClick={() => setRetakeExpandedFor(null)}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              Thu gọn
            </button>
          </div>
        )}
        <div className="flex flex-col items-center text-center">
          {/* Clear Recorder State Pill */}
          <span
            className={`mb-3.5 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
              isSubmitting
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                : isRecording
                ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300'
                : hasPendingAudio
                ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200'
                : 'border-rose-200 bg-rose-50/70 text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200'
            }`}
          >
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${
                isSubmitting
                  ? 'animate-pulse bg-emerald-600'
                  : isRecording
                  ? 'animate-pulse bg-red-600'
                  : hasPendingAudio
                  ? 'bg-amber-500'
                  : 'bg-rose-500'
              }`}
            />
            {isSubmitting
              ? 'Đang chấm AI'
              : isRecording
              ? 'Đang thu âm'
              : hasPendingAudio
              ? 'Đã thu · chờ chấm'
              : 'Sẵn sàng thu âm'}
          </span>

          {/* Animated Breathing Mic Button (Rose Speaking Identity) */}
          <div className="relative flex items-center justify-center">
            {isRecording && (
              <>
                <span className="absolute h-24 w-24 animate-ping rounded-full bg-red-500/20" />
                <span className="absolute h-20 w-20 animate-pulse rounded-full bg-red-500/25" />
              </>
            )}

            {!isRecording ? (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => void startRecording()}
                aria-label="Bắt đầu thu âm câu trả lời"
                className="relative flex h-16 w-16 items-center justify-center rounded-full bg-rose-600 text-white shadow-lg shadow-rose-600/25 transition hover:scale-105 hover:bg-rose-700 active:scale-95 disabled:opacity-50 cursor-pointer"
              >
                <Mic className="h-7 w-7" />
              </button>
            ) : (
              <button
                type="button"
                onClick={stopRecording}
                aria-label="Dừng thu âm"
                className="relative flex h-16 w-16 items-center justify-center rounded-full bg-red-600 text-white shadow-lg shadow-red-600/30 transition hover:scale-105 hover:bg-red-700 active:scale-95 cursor-pointer"
              >
                <Square className="h-6 w-6 fill-current" />
              </button>
            )}
          </div>

          <p className="mt-3 text-sm font-bold text-slate-900 dark:text-white">
            {isRecording
              ? 'Đang thu âm câu trả lời của bạn...'
              : isRecordedPending
              ? `Đã thu âm xong (${effectivePending?.durationSeconds ?? 0}s) — nghe lại hoặc gửi chấm`
              : isUploadedPending
              ? 'Đã chọn tệp âm thanh — nghe lại hoặc gửi chấm'
              : 'Bấm Micro để bắt đầu trả lời'}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Thời lượng khuyến nghị: tối thiểu{' '}
            <strong className="text-slate-700 dark:text-slate-200">
              {minRecordingSeconds}s
            </strong>{' '}
            · tối đa{' '}
            <strong className="text-slate-700 dark:text-slate-200">
              {maxRecordingSeconds}s
            </strong>
          </p>

          {/* Live Microphone Level Visualizer + Progress Bar + Stop Button */}
          {isRecording && (
            <div className="mt-4 w-full max-w-md space-y-2.5">
              <div
                aria-label="Tín hiệu âm thanh micro trực tiếp"
                className="flex h-8 items-center justify-center gap-1.5"
              >
                {WAVE_BAR_MULTIPLIERS.map((_, idx) => (
                  <span
                    key={idx}
                    ref={(el) => {
                      waveBarRefs.current[idx] = el;
                    }}
                    style={{ height: '18%' }}
                    className="w-1.5 rounded-full bg-slate-300 transition-[height] duration-75 dark:bg-slate-600"
                  />
                ))}
                <span
                  ref={micStatusRef}
                  className="ml-2 text-[11px] font-medium text-slate-500 dark:text-slate-400"
                >
                  Hãy nói gần micro...
                </span>
              </div>

              <div className="flex items-center justify-between text-xs font-bold tabular-nums">
                <span className="inline-flex items-center gap-1.5 text-red-600 dark:text-red-400">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-red-600" />
                  {recordSeconds}s / {maxRecordingSeconds}s
                </span>
                <span
                  className={
                    reachedMin
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }
                >
                  {reachedMin
                    ? 'Đủ thời lượng tối thiểu'
                    : `Cần tối thiểu ${minRecordingSeconds}s`}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    reachedMin ? 'bg-emerald-600' : 'bg-amber-500'
                  }`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={stopRecording}
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                Dừng thu âm
              </Button>
            </div>
          )}

          {/* Recorded Audio Preview + Re-record / Delete */}
          {!isRecording && isRecordedPending && pendingUrl && (
            <div className="mt-4 flex w-full max-w-lg items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/50 p-2.5 dark:border-emerald-900 dark:bg-emerald-950/30">
              <audio
                controls
                src={pendingUrl}
                aria-label="Nghe lại bản ghi âm chưa gửi"
                className="h-9 min-w-0 flex-1"
              />
              <button
                type="button"
                onClick={clearPendingAudio}
                aria-label="Xóa bản ghi âm để thu lại"
                title="Thu lại"
                className="inline-flex min-h-10 items-center gap-1 rounded-lg bg-white px-2.5 text-xs font-semibold text-slate-600 shadow-2xs transition hover:bg-red-50 hover:text-red-600 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-red-950 dark:hover:text-red-400 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Thu lại</span>
              </button>
            </div>
          )}

          {/* Alternative: Or upload an audio file */}
          {!isRecording && (
            <div className="mt-3.5 w-full max-w-lg border-t border-slate-100 pt-3.5 dark:border-slate-800">
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*"
                onChange={handleUploadChange}
                className="hidden"
              />

              {!(isUploadedPending && pendingUrl) ? (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-slate-50/80 px-4 py-2 text-xs font-semibold text-slate-700 transition hover:border-emerald-400 hover:bg-emerald-50/40 hover:text-emerald-800 dark:border-slate-700 dark:bg-slate-950/50 dark:text-slate-300 dark:hover:border-emerald-700 cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  Hoặc tải file âm thanh lên
                </button>
              ) : (
                <div className="space-y-1.5 text-left">
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <FileAudio className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span className="truncate">
                        {effectivePending?.fileName || 'speaking-audio'}
                      </span>
                    </span>
                    {effectivePending && effectivePending.durationSeconds > 0 && (
                      <span className="shrink-0 tabular-nums text-[11px] text-slate-500">
                        {effectivePending.durationSeconds}s
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2 dark:border-slate-700 dark:bg-slate-950">
                    <audio
                      controls
                      src={pendingUrl}
                      aria-label="Nghe lại tệp âm thanh đã chọn"
                      onLoadedMetadata={(e) => {
                        const dur = Math.round(e.currentTarget.duration || 0);
                        if (
                          Number.isFinite(dur) &&
                          dur > 0 &&
                          effectivePending &&
                          effectivePending.durationSeconds !== dur
                        ) {
                          updatePendingAudio({
                            ...effectivePending,
                            durationSeconds: dur,
                          });
                        }
                      }}
                      className="h-9 min-w-0 flex-1"
                    />
                    <button
                      type="button"
                      onClick={clearPendingAudio}
                      aria-label="Xóa file âm thanh đã tải lên"
                      title="Xóa file"
                      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-slate-500 shadow-2xs transition hover:bg-red-50 hover:text-red-600 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-red-950 dark:hover:text-red-400 cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Submit Answer Button — shown once audio is ready to keep pre-recording view compact */}
          {activeAudio && !isRecording && (
            <div className="mt-4 w-full max-w-lg space-y-2.5">
              {confirmShortSubmit && activeDuration < minRecordingSeconds ? (
                <div
                  role="alert"
                  className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-left text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
                >
                  <p className="font-bold">
                    Bản ghi mới dài {activeDuration}s (khuyến nghị tối thiểu {minRecordingSeconds}s)
                  </p>
                  <p className="mt-1 leading-relaxed">
                    Gửi bản ghi quá ngắn có thể cho điểm chưa chính xác và tốn lượt chấm AI. Bạn muốn thu lại hay vẫn gửi chấm?
                  </p>
                  <div className="mt-2.5 flex flex-wrap justify-end gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setConfirmShortSubmit(false)}
                    >
                      Quay lại thu thêm
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={isSubmitting}
                      onClick={() => {
                        setConfirmShortSubmit(false);
                        onSubmitAudio(activeAudio, activeDuration);
                      }}
                    >
                      Vẫn gửi chấm điểm
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2">
                  <Button
                    type="button"
                    size="lg"
                    disabled={isSubmitting}
                    onClick={() => {
                      if (activeDuration > 0 && activeDuration < minRecordingSeconds) {
                        setConfirmShortSubmit(true);
                        return;
                      }
                      onSubmitAudio(activeAudio, activeDuration);
                    }}
                    className="px-7"
                  >
                    <Send className="h-4 w-4" />
                    {hasGradedResult ? 'Chấm lại câu trả lời' : 'Gửi chấm điểm'}
                  </Button>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Bản ghi được gửi tới AI để chấm phát âm &amp; ngữ nghĩa. Xem{' '}
                    <Link
                      href="/legal/privacy"
                      className="underline hover:text-emerald-700 dark:hover:text-emerald-400"
                    >
                      Chính sách bảo mật
                    </Link>
                    .
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
