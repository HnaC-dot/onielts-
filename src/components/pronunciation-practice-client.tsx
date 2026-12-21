"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useLocale } from "next-intl";
import { CheckCircle2, Loader2, Mic, Sparkles, Square, Volume2 } from "lucide-react";
import type { PronunciationSound } from "@/lib/types";
import {
  blobToBase64,
  normalizeAudioMimeForGemini,
  pickSupportedAudioMimeType,
  speakEnglish,
} from "@/lib/audio-recorder";
import { convertAudioBlobToWav } from "@/lib/audio-wav";
import { Card } from "./ui/card";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";

const MAX_PRONUNCIATION_AUDIO_BYTES = 2_800_000;
const MAX_PRONUNCIATION_RECORD_MS = 20_000;

interface PronResult {
  referenceScore: number;
  estimatedBand: number;
  labelVi: string;
  feedbackVi: string;
  mouthAdjustmentVi: string;
}

export function PronunciationPracticeClient({ sound }: { sound: PronunciationSound }) {
  const locale = useLocale();
  const isEn = locale === "en";

  const [isRecording, setIsRecording] = useState(false);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PronResult | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [loginRequired, setLoginRequired] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const startingMicRef = useRef(false);
  const autoStopTimerRef = useRef<number | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const unmountedRef = useRef(false);
  const chunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      if (autoStopTimerRef.current !== null) {
        window.clearTimeout(autoStopTimerRef.current);
        autoStopTimerRef.current = null;
      }
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
        audioUrlRef.current = null;
      }
    };
  }, []);

  const toggleRecord = async () => {
    if (isRecording) {
      if (autoStopTimerRef.current !== null) {
        window.clearTimeout(autoStopTimerRef.current);
        autoStopTimerRef.current = null;
      }
      recorderRef.current?.stop();
      setIsRecording(false);
      return;
    }
    if (startingMicRef.current) return;
    startingMicRef.current = true;
    setErrorMsg("");
    if (
      typeof window === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      startingMicRef.current = false;
      setErrorMsg(
        isEn
          ? "Your browser does not support direct microphone recording."
          : "Trình duyệt của bạn không hỗ trợ thu âm trực tiếp bằng micro."
      );
      return;
    }
    try {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (unmountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      const mime = pickSupportedAudioMimeType();
      const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        if (autoStopTimerRef.current !== null) {
          window.clearTimeout(autoStopTimerRef.current);
          autoStopTimerRef.current = null;
        }
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        if (unmountedRef.current) return;
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || mime || "audio/webm" });
        const nextUrl = URL.createObjectURL(blob);
        if (audioUrlRef.current) {
          URL.revokeObjectURL(audioUrlRef.current);
        }
        audioUrlRef.current = nextUrl;
        setAudioBlob(blob);
        setAudioUrl(nextUrl);
      };
      recorderRef.current = rec;
      rec.start();
      setIsRecording(true);
      autoStopTimerRef.current = window.setTimeout(() => {
        if (recorderRef.current && recorderRef.current.state !== "inactive") {
          recorderRef.current.stop();
        }
        setIsRecording(false);
      }, MAX_PRONUNCIATION_RECORD_MS);
    } catch (err) {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setIsRecording(false);
      const name = err instanceof Error ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setErrorMsg(
          isEn
            ? "Microphone permission was denied. Please allow microphone access in your browser address bar and try again."
            : "Trình duyệt đang chặn quyền truy cập Micro. Hãy bật quyền Micro trên thanh địa chỉ rồi bấm thử lại."
        );
      } else if (name === "NotFoundError") {
        setErrorMsg(
          isEn
            ? "No microphone device was found on your computer."
            : "Không tìm thấy thiết bị Micro trên máy của bạn. Hãy kiểm tra kết nối tai nghe/micro."
        );
      } else {
        setErrorMsg(
          isEn
            ? "Unable to start microphone recording. Please check your browser permissions."
            : "Không thể khởi động Micro lúc này. Vui lòng kiểm tra quyền truy cập micro của trình duyệt."
        );
      }
    } finally {
      startingMicRef.current = false;
    }
  };

  const evaluatePronunciation = async () => {
    if (!audioBlob) {
      setErrorMsg(
        isEn
          ? "Please record your voice before requesting pronunciation feedback."
          : "Vui lòng ghi âm giọng đọc của bạn trước khi gửi chấm phát âm."
      );
      return;
    }
    setLoading(true);
    setErrorMsg("");
    setLoginRequired(false);
    try {
      const wavBlob = await convertAudioBlobToWav(audioBlob, MAX_PRONUNCIATION_AUDIO_BYTES);
      const isRawWav = normalizeAudioMimeForGemini(audioBlob.type) === "audio/wav";
      const preparedBlob = wavBlob ?? (isRawWav ? audioBlob : null);
      if (!preparedBlob) {
        setErrorMsg(
          isEn
            ? "Could not convert your recording to PCM WAV. Please record again."
            : "Không thể chuyển bản ghi âm sang chuẩn PCM WAV. Vui lòng thử thu âm lại."
        );
        return;
      }
      if (preparedBlob.size > MAX_PRONUNCIATION_AUDIO_BYTES) {
        setErrorMsg(
          isEn
            ? "Recording is too large (max ~2.8 MB). Please record a shorter sentence."
            : "Bản ghi âm quá dài (tối đa ~2,8 MB). Vui lòng thu âm ngắn hơn."
        );
        return;
      }
      const audioBase64 = await blobToBase64(preparedBlob);
      const audioMimeType = "audio/wav";
      const res = await fetch("/api/pronunciation/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol: sound.symbol,
          targetSentence: sound.practiceSentence,
          audioBase64,
          audioMimeType,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401 || data.loginRequired) {
          setLoginRequired(true);
        }
        setErrorMsg(
          data.error ||
            (isEn ? "Onie is temporarily unavailable." : "Không thể chấm phát âm với Onie lúc này.")
        );
        return;
      }
      setResult(data.result);
    } catch {
      setErrorMsg(isEn ? "Network connection error." : "Lỗi kết nối máy chủ.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Example words with instant audio */}
      <Card className="p-6">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          {isEn ? "Example Words (tap to listen)" : "Từ ví dụ tiêu biểu (nhấn để nghe phát âm chuẩn)"}
        </h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {sound.examples.map((ex) => (
            <button
              key={ex.word}
              type="button"
              onClick={() => speakEnglish(ex.word, "en-GB", 0.9)}
              className="rounded-xl border border-slate-200 p-4 text-left transition hover:border-emerald-400 hover:bg-emerald-50/40 dark:border-slate-800 dark:hover:bg-emerald-950/30 cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <span className="text-base font-bold text-slate-900 dark:text-white">
                  {ex.word}
                </span>
                <Volume2 className="h-4 w-4 text-emerald-600" />
              </div>
              <p className="mt-1 font-mono text-xs text-emerald-700 dark:text-emerald-400">
                {ex.ipa}
              </p>
              <p className="mt-1 text-xs text-slate-500">{ex.meaning_vi}</p>
            </button>
          ))}
        </div>
      </Card>

      {/* Practice Sentence + Record + AI Reference Feedback */}
      <Card className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            {isEn ? "Practice Sentence & Onie Feedback" : "Luyện đọc câu & Chấm phát âm với Onie"}
          </h2>
          <Badge variant="amber">
            {isEn ? "Reference Score Estimate" : "điểm tham khảo"}
          </Badge>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-50 p-4 dark:bg-slate-950">
          <p className="text-base font-semibold text-slate-900 dark:text-white">
            “{sound.practiceSentence}”
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => speakEnglish(sound.practiceSentence, "en-GB", 0.92)}
          >
            <Volume2 className="h-4 w-4 text-emerald-600" />
            {isEn ? "Listen Model" : "Nghe câu mẫu"}
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant={isRecording ? "destructive" : "default"}
            onClick={toggleRecord}
          >
            {isRecording ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            {isRecording
              ? isEn
                ? "Stop Recording"
                : "Dừng ghi âm"
              : isEn
              ? "Record Your Voice"
              : "Ghi âm giọng đọc"}
          </Button>

          <Button
            type="button"
            variant="secondary"
            disabled={loading || isRecording || !audioBlob}
            onClick={evaluatePronunciation}
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {isEn ? "Get pronunciation feedback from Onie" : "Chấm phát âm với Onie (điểm tham khảo)"}
          </Button>
        </div>

        {audioUrl && <audio controls src={audioUrl} className="w-full" />}

        {errorMsg && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
            <span>{errorMsg}</span>
            {loginRequired && (
              <Link
                href={`/auth?next=${encodeURIComponent(`/pronunciation/${sound.slug}`)}`}
                rel="nofollow"
                prefetch={false}
                className="inline-flex items-center rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
              >
                {isEn ? "Sign in now" : "Đăng nhập ngay"}
              </Link>
            )}
          </div>
        )}

        {result && (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5 space-y-2 dark:border-emerald-900 dark:bg-emerald-950/30">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 text-lg font-bold text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="h-5 w-5" />
                {result.referenceScore}/100 (Band ~{result.estimatedBand.toFixed(1)})
              </span>
              <Badge variant="amber">{result.labelVi}</Badge>
            </div>
            <p className="text-sm text-slate-800 dark:text-slate-200">{result.feedbackVi}</p>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              <strong>Điều chỉnh khẩu hình:</strong> {result.mouthAdjustmentVi}
            </p>
          </div>
        )}
      </Card>
    </div>
  );
}
