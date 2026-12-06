'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  FileAudio,
  Mic,
  Send,
  Square,
  Upload,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MAX_AUDIO_BYTES, pickSupportedAudioMimeType } from '@/lib/audio-recorder';

export interface AudioRecorderUploaderProps {
  minRecordingSeconds: number;
  maxRecordingSeconds: number;
  isSubmitting: boolean;
  hasGradedResult: boolean;
  onSubmitAudio: (audioBlob: Blob | File, durationSeconds: number) => void;
  onActivityChange?: (state: { isRecording: boolean; hasPendingAudio: boolean }) => void;
}

export function AudioRecorderUploader({
  minRecordingSeconds,
  maxRecordingSeconds,
  isSubmitting,
  hasGradedResult,
  onSubmitAudio,
  onActivityChange,
}: AudioRecorderUploaderProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);

  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [recordedDuration, setRecordedDuration] = useState(0);

  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [uploadedUrl, setUploadedUrl] = useState<string | null>(null);
  const [uploadedDuration, setUploadedDuration] = useState(0);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const secondsRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopTracks = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      stopTracks();
    };
  }, [stopTracks]);

  useEffect(() => {
    return () => {
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
    };
  }, [recordedUrl]);

  useEffect(() => {
    return () => {
      if (uploadedUrl) URL.revokeObjectURL(uploadedUrl);
    };
  }, [uploadedUrl]);

  useEffect(() => {
    onActivityChange?.({
      isRecording,
      hasPendingAudio: Boolean(recordedBlob || uploadedFile),
    });
  }, [isRecording, recordedBlob, uploadedFile, onActivityChange]);

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    stopTracks();
    setIsRecording(false);
  }, [stopTracks]);

  const startRecording = async () => {
    setMicError(null);
    if (
      typeof window === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setMicError(
        'Trình duyệt của bạn không hỗ trợ thu âm trực tiếp (MediaRecorder API). Bạn có thể tải file audio lên ở nút bên dưới.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const selectedMime = pickSupportedAudioMimeType();
      const recorder = selectedMime
        ? new MediaRecorder(stream, { mimeType: selectedMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      secondsRef.current = 0;
      setRecordSeconds(0);

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const effectiveMime =
          recorder.mimeType ||
          selectedMime ||
          chunksRef.current[0]?.type ||
          'audio/mp4';
        const blob = new Blob(chunksRef.current, {
          type: effectiveMime,
        });
        if (blob.size > 0) {
          const url = URL.createObjectURL(blob);
          setRecordedBlob(blob);
          setRecordedUrl(url);
          setRecordedDuration(Math.max(1, secondsRef.current));
          // Clear uploaded file if user records fresh audio
          setUploadedFile(null);
          setUploadedUrl(null);
          setUploadedDuration(0);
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
          'Trình duyệt đang chặn quyền truy cập Micro. Vui lòng cấp quyền Micro trên thanh địa chỉ rồi bấm thử lại, hoặc tải file audio lên.'
        );
      } else if (name === 'NotFoundError') {
        setMicError(
          'Không tìm thấy thiết bị Micro trên máy của bạn. Hãy kết nối tai nghe/mic hoặc tải file audio lên.'
        );
      } else {
        setMicError(
          'Không thể khởi động Micro. Vui lòng kiểm tra quyền truy cập hoặc sử dụng tùy chọn tải file audio.'
        );
      }
    }
  };

  const clearRecordedAudio = () => {
    setRecordedBlob(null);
    setRecordedUrl(null);
    setRecordedDuration(0);
    setRecordSeconds(0);
  };

  const clearUploadedAudio = () => {
    setUploadedFile(null);
    setUploadedUrl(null);
    setUploadedDuration(0);
  };

  const handleUploadChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_AUDIO_BYTES) {
      setMicError(
        'Tệp âm thanh vượt quá 10 MB. Vui lòng chọn tệp gọn hơn (khuyến nghị dưới 3,5 MB dạng .m4a hoặc .mp3).'
      );
      return;
    }
    setMicError(null);
    clearRecordedAudio();
    const url = URL.createObjectURL(file);
    setUploadedFile(file);
    setUploadedUrl(url);
    setUploadedDuration(0);
  };

  const activeAudio = recordedBlob ?? uploadedFile;
  const activeDuration = recordedBlob
    ? recordedDuration
    : uploadedDuration || minRecordingSeconds;

  const progressPct = Math.min(
    100,
    Math.round((recordSeconds / Math.max(1, maxRecordingSeconds)) * 100)
  );
  const reachedMin = recordSeconds >= minRecordingSeconds;

  return (
    <div className="space-y-4">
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

      {/* Center Microphone Recorder + Upload Box */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col items-center text-center">
          {/* Animated Breathing Mic Button */}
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
                className="relative flex h-16 w-16 items-center justify-center rounded-full bg-emerald-600 text-white shadow-lg shadow-emerald-600/25 transition hover:scale-105 hover:bg-emerald-700 active:scale-95 disabled:opacity-50 cursor-pointer"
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
              : recordedBlob
              ? 'Đã thu âm xong — nghe lại hoặc nộp bài'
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

          {/* Live Recording Progress Bar + Stop Button */}
          {isRecording && (
            <div className="mt-4 w-full max-w-md space-y-2.5">
              <div className="flex items-center justify-between text-xs font-bold tabular-nums">
                <span className="inline-flex items-center gap-1.5 text-red-600 dark:text-red-400">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-red-600" />
                  {recordSeconds}s / {maxRecordingSeconds}s
                </span>
                <span
                  className={
                    reachedMin
                      ? 'text-emerald-600 dark:text-emerald-400'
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
                Stop recording
              </Button>
            </div>
          )}

          {/* Recorded Audio Preview + Delete */}
          {!isRecording && recordedUrl && (
            <div className="mt-4 flex w-full max-w-lg items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/50 p-2.5 dark:border-emerald-900 dark:bg-emerald-950/30">
              <audio controls src={recordedUrl} className="h-9 flex-1" />
              <button
                type="button"
                onClick={clearRecordedAudio}
                aria-label="Xóa bản ghi âm để thu lại"
                title="Xóa bản ghi âm"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-slate-500 shadow-2xs transition hover:bg-red-50 hover:text-red-600 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-red-950 dark:hover:text-red-400 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Alternative: Or upload an audio file */}
          {!isRecording && (
            <div className="mt-4 w-full max-w-lg border-t border-slate-100 pt-4 dark:border-slate-800">
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*"
                onChange={handleUploadChange}
                className="hidden"
              />

              {!uploadedUrl ? (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-slate-50/80 px-4 py-2 text-xs font-semibold text-slate-700 transition hover:border-emerald-400 hover:bg-emerald-50/40 hover:text-emerald-800 dark:border-slate-700 dark:bg-slate-950/50 dark:text-slate-300 dark:hover:border-emerald-700 cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  Or upload an audio file
                </button>
              ) : (
                <div className="space-y-1.5 text-left">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <FileAudio className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span className="truncate">{uploadedFile?.name}</span>
                  </div>
                  <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2 dark:border-slate-700 dark:bg-slate-950">
                    <audio
                      controls
                      src={uploadedUrl}
                      onLoadedMetadata={(e) => {
                        const dur = Math.round(e.currentTarget.duration || 0);
                        if (Number.isFinite(dur) && dur > 0) {
                          setUploadedDuration(dur);
                        }
                      }}
                      className="h-9 flex-1"
                    />
                    <button
                      type="button"
                      onClick={clearUploadedAudio}
                      aria-label="Xóa file audio đã tải lên"
                      title="Xóa file audio"
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-slate-500 shadow-2xs transition hover:bg-red-50 hover:text-red-600 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-red-950 dark:hover:text-red-400 cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Submit Answer Button */}
          <div className="mt-5">
            <Button
              type="button"
              size="lg"
              disabled={!activeAudio || isRecording || isSubmitting}
              onClick={() => {
                if (activeAudio) {
                  onSubmitAudio(activeAudio, activeDuration);
                }
              }}
              className="px-7"
            >
              <Send className="h-4 w-4" />
              {hasGradedResult ? 'Chấm lại câu trả lời (Submit Answer)' : 'Submit Answer'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
