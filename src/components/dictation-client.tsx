"use client";

import { AnnotationSurface } from "@/components/exam/annotation-surface";
import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useLocale } from "next-intl";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Headphones,
  Mic,
  Play,
  SkipBack,
  SkipForward,
  Square,
  Volume2,
} from "lucide-react";
import type { DictationLesson } from "@/lib/types";
import { diffDictationSentence, type DictationDiffResult } from "@/lib/srs";
import { createMascotCheckReporter } from "@/lib/mascot-activity";
import { pickSupportedAudioMimeType, speakEnglish } from "@/lib/audio-recorder";
import { Card } from "./ui/card";
import { Button, buttonVariants } from "./ui/button";
import { Badge } from "./ui/badge";

export function DictationClient({
  lessons,
  initialSlug,
  initialMode = "dictation",
}: {
  lessons: DictationLesson[];
  initialSlug?: string;
  initialMode?: "dictation" | "shadowing";
}) {
  const locale = useLocale();
  const isEn = locale === "en";

  const [lessonSlug, setLessonSlug] = useState(
    lessons.find((l) => l.slug === initialSlug)?.slug ?? lessons[0]?.slug ?? ""
  );
  const [mode, setMode] = useState<"dictation" | "shadowing">(initialMode);
  const [sentIdx, setSentIdx] = useState(0);
  const [speed, setSpeed] = useState(0.95);
  const [typed, setTyped] = useState("");
  const [diff, setDiff] = useState<DictationDiffResult | null>(null);
  const [reportCheck] = useState(createMascotCheckReporter);
  const [showAnswer, setShowAnswer] = useState(false);

  // Shadowing self-recording
  const [isRecording, setIsRecording] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [shadowAudioUrl, setShadowAudioUrl] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const maxDurationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const shadowAudioUrlRef = useRef<string | null>(null);
  const unmountedRef = useRef(false);
  const discardOnStopRef = useRef(false);
  const startingMicRef = useRef(false);
  const recordingSessionRef = useRef(0);
  const chunksRef = useRef<Blob[]>([]);
  const sentenceAudioRef = useRef<HTMLAudioElement | null>(null);

  const stopShadowRecording = useCallback((discard: boolean) => {
    recordingSessionRef.current += 1;
    discardOnStopRef.current = discard;
    startingMicRef.current = false;
    if (maxDurationTimerRef.current) {
      clearTimeout(maxDurationTimerRef.current);
      maxDurationTimerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      try {
        recorderRef.current.stop();
      } catch {
        // ignore stop race
      }
    }
    recorderRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (discard) {
      chunksRef.current = [];
    }
    setIsRecording(false);
  }, []);

  const stopSentenceAudio = useCallback(() => {
    if (sentenceAudioRef.current) {
      sentenceAudioRef.current.pause();
      sentenceAudioRef.current.currentTime = 0;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      stopSentenceAudio();
      stopShadowRecording(true);
      if (shadowAudioUrlRef.current) {
        URL.revokeObjectURL(shadowAudioUrlRef.current);
        shadowAudioUrlRef.current = null;
      }
    };
  }, [stopSentenceAudio, stopShadowRecording]);

  const lesson = lessons.find((l) => l.slug === lessonSlug) ?? lessons[0];
  const sentence = lesson?.sentences[sentIdx] ?? lesson?.sentences[0];

  if (!lesson || !sentence) {
    return (
      <Card className="p-8 text-center space-y-3">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
          <Headphones className="h-6 w-6" />
        </div>
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          {isEn
            ? "No sample IELTS Dictation / Shadowing lessons available yet"
            : "Chưa có bài mẫu IELTS Dictation & Shadowing khả dụng"}
        </h2>
        <p className="mx-auto max-w-md text-sm text-slate-600 dark:text-slate-400">
          {isEn
            ? "Practice right away with synced YouTube videos or browse our full Listening catalog."
            : "Bạn có thể chuyển sang tab YouTube Dictation hoặc mở kho Video chép chính tả để luyện nghe từng câu ngay bây giờ."}
        </p>
        <div className="pt-1">
          <Link href="/luyen-nghe" className={buttonVariants({ size: "sm" })}>
            {isEn ? "Go to Video Dictation" : "Về kho Video chép chính tả"}
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </Card>
    );
  }

  const switchSentence = (nextIdx: number) => {
    stopShadowRecording(true);
    stopSentenceAudio();
    setMicError(null);
    setSentIdx(nextIdx);
    setTyped("");
    setDiff(null);
    setShowAnswer(false);
    if (shadowAudioUrlRef.current) {
      URL.revokeObjectURL(shadowAudioUrlRef.current);
      shadowAudioUrlRef.current = null;
    }
    setShadowAudioUrl(null);
  };

  const switchMode = (nextMode: "dictation" | "shadowing") => {
    if (nextMode === mode) return;
    stopShadowRecording(true);
    stopSentenceAudio();
    setMicError(null);
    setMode(nextMode);
  };

  const handlePlay = () => {
    stopSentenceAudio();
    if (sentence.audioUrl) {
      try {
        const audio = new Audio(sentence.audioUrl);
        audio.playbackRate = speed;
        sentenceAudioRef.current = audio;
        void audio.play().catch(() => {
          speakEnglish(sentence.text, lesson.accent, speed);
        });
        return;
      } catch {
        // fallback to TTS below
      }
    }
    speakEnglish(sentence.text, lesson.accent, speed);
  };

  const handleCheck = (e: React.FormEvent) => {
    e.preventDefault();
    if (!typed.trim()) return;
    const result = diffDictationSentence(sentence.text, typed);
    setDiff(result);
    reportCheck(sentence, result.tokens.every((word) => word.status === "correct"));
  };

  const toggleShadowRecord = async () => {
    if (isRecording) {
      stopShadowRecording(false);
      return;
    }
    if (startingMicRef.current) return;
    setMicError(null);
    if (
      typeof window === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setMicError(
        isEn
          ? "Your browser does not support direct microphone recording."
          : "Trình duyệt của bạn không hỗ trợ thu âm trực tiếp qua Micro."
      );
      return;
    }
    startingMicRef.current = true;
    const sessionId = ++recordingSessionRef.current;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (unmountedRef.current || recordingSessionRef.current !== sessionId) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      const mime = pickSupportedAudioMimeType();
      const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      discardOnStopRef.current = false;
      chunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        if (maxDurationTimerRef.current) {
          clearTimeout(maxDurationTimerRef.current);
          maxDurationTimerRef.current = null;
        }
        stream.getTracks().forEach((t) => t.stop());
        if (streamRef.current === stream) {
          streamRef.current = null;
        }
        if (unmountedRef.current || discardOnStopRef.current) {
          chunksRef.current = [];
          return;
        }
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || mime || "audio/webm" });
        chunksRef.current = [];
        if (blob.size === 0) return;
        const nextUrl = URL.createObjectURL(blob);
        if (shadowAudioUrlRef.current) {
          URL.revokeObjectURL(shadowAudioUrlRef.current);
        }
        shadowAudioUrlRef.current = nextUrl;
        setShadowAudioUrl(nextUrl);
      };
      recorderRef.current = rec;
      rec.start();
      setIsRecording(true);
      // MASTER-115: Cap Shadowing recording at 90s to bound client RAM & Blob size
      if (maxDurationTimerRef.current) clearTimeout(maxDurationTimerRef.current);
      maxDurationTimerRef.current = setTimeout(() => {
        maxDurationTimerRef.current = null;
        if (recorderRef.current === rec && rec.state !== "inactive") {
          try {
            rec.stop();
          } catch {
            // ignore stop race
          }
          setIsRecording(false);
          setMicError(
            isEn
              ? "Recording stopped automatically at the 90-second limit."
              : "Đã tự động dừng thu âm sau giới hạn tối đa 90 giây."
          );
        }
      }, 90_000);
    } catch (err) {
      setIsRecording(false);
      const name = err instanceof Error ? err.name : "";
      setMicError(
        name === "NotAllowedError" || name === "PermissionDeniedError"
          ? isEn
            ? "Microphone permission was denied. Please allow microphone access in your browser settings."
            : "Trình duyệt đang chặn quyền Micro. Vui lòng cấp quyền truy cập Micro rồi thử lại."
          : isEn
          ? "Could not start the microphone. Please check your device and try again."
          : "Không thể khởi động Micro. Vui lòng kiểm tra thiết bị thu âm rồi thử lại."
      );
    } finally {
      startingMicRef.current = false;
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Lesson selector */}
      <Card className="p-4 lg:col-span-4 space-y-2">
        <p className="px-2 text-xs font-bold uppercase tracking-wider text-slate-500">
          {isEn ? "Lessons" : "Danh sách bài luyện"}
        </p>
        {lessons.map((l) => (
          <button
            key={l.id}
            type="button"
            onClick={() => {
              setLessonSlug(l.slug);
              switchSentence(0);
            }}
            className={`w-full rounded-xl p-3.5 text-left transition cursor-pointer ${
              l.slug === lesson.slug
                ? "bg-emerald-600 text-white"
                : "hover:bg-slate-50 dark:hover:bg-slate-800/70"
            }`}
          >
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold opacity-85">{l.category}</span>
              <span>{l.accent}</span>
            </div>
            <p className="mt-1 text-sm font-bold">
              {isEn ? l.title_en : l.title_vi}
            </p>
            <p
              className={`mt-0.5 text-xs ${
                l.slug === lesson.slug ? "text-emerald-100" : "text-slate-500"
              }`}
            >
              {l.sentences.length} {isEn ? "sentences" : "câu"} · {l.difficulty}
            </p>
          </button>
        ))}
      </Card>

      {/* Active Dictation / Shadowing Arena */}
      <Card className="p-6 lg:col-span-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div
            role="tablist"
            aria-label={isEn ? "Practice mode" : "Chế độ luyện tập"}
            className="flex gap-2"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "dictation"}
              onClick={() => switchMode("dictation")}
              className={`min-h-10 rounded-xl px-4 py-2 text-xs font-bold cursor-pointer ${
                mode === "dictation"
                  ? "bg-emerald-700 text-white"
                  : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
              }`}
            >
              <Headphones className="mr-1.5 inline h-3.5 w-3.5" />
              {isEn ? "Dictation (Diff Check)" : "Chép chính tả (So từng từ)"}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "shadowing"}
              onClick={() => switchMode("shadowing")}
              className={`min-h-10 rounded-xl px-4 py-2 text-xs font-bold cursor-pointer ${
                mode === "shadowing"
                  ? "bg-emerald-700 text-white"
                  : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
              }`}
            >
              <Mic className="mr-1.5 inline h-3.5 w-3.5" />
              {isEn ? "Shadowing Mode" : "Chế độ Shadowing (Nói đuổi)"}
            </button>
          </div>

          <Badge variant="secondary">
            {isEn ? `Sentence ${sentIdx + 1}/${lesson.sentences.length}` : `Câu ${sentIdx + 1} / ${lesson.sentences.length}`}
          </Badge>
        </div>

        {micError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{micError}</span>
          </div>
        )}

        {/* Audio Control Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-emerald-50/50 p-4 dark:bg-emerald-950/30">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              disabled={sentIdx === 0}
              onClick={() => switchSentence(sentIdx - 1)}
            >
              <SkipBack className="h-4 w-4" />
            </Button>
            <Button type="button" onClick={handlePlay}>
              <Play className="h-4 w-4" />
              {isEn ? "Play Sentence" : "Nghe câu này"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              disabled={sentIdx >= lesson.sentences.length - 1}
              onClick={() => switchSentence(sentIdx + 1)}
            >
              <SkipForward className="h-4 w-4" />
            </Button>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <Volume2 className="h-4 w-4 text-emerald-600" />
            <span className="font-semibold text-slate-600 dark:text-slate-300">
              {isEn ? "Speed:" : "Tốc độ:"}
            </span>
            {[0.75, 0.95, 1.15].map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => setSpeed(sp)}
                className={`rounded-lg px-2 py-1 font-bold cursor-pointer ${
                  speed === sp
                    ? "bg-emerald-600 text-white"
                    : "bg-white text-slate-700 dark:bg-slate-900 dark:text-slate-300"
                }`}
              >
                {sp}x
              </button>
            ))}
          </div>
        </div>

        {/* DICTATION MODE */}
        {mode === "dictation" ? (
          <form onSubmit={handleCheck} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300">
                {isEn ? "Type exactly what you hear:" : "Gõ chính xác câu tiếng Anh bạn nghe được:"}
              </label>
              <textarea
                id="dictation-input"
                rows={3}
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder="Type what you hear..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" id="dictation-check-btn" disabled={!typed.trim()}>
                <CheckCircle2 className="h-4 w-4" />
                {isEn ? "Check Word Diff" : "Kiểm tra sai khác từng từ"}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowAnswer((v) => !v)}
              >
                {showAnswer ? (isEn ? "Hide Script" : "Ẩn đáp án") : isEn ? "Reveal Script" : "Hiện câu gốc"}
              </Button>
            </div>

            {diff && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-950">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase text-slate-500">
                    {isEn ? "Word-by-Word Comparison" : "Kết quả đối chiếu từng từ"}
                  </span>
                  <Badge variant={diff.accuracyPercent >= 85 ? "default" : "amber"}>
                    {diff.accuracyPercent}% ({diff.correctCount}/{diff.totalExpected})
                  </Badge>
                </div>

                <div className="flex flex-wrap gap-1.5 text-sm leading-7">
                  {diff.tokens.map((tok, i) =>
                    tok.status === "correct" ? (
                      <span
                        key={i}
                        className="rounded-md bg-emerald-100 px-1.5 py-0.5 font-semibold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-300"
                      >
                        {tok.word}
                      </span>
                    ) : tok.status === "missing" ? (
                      <span
                        key={i}
                        className="rounded-md border border-dashed border-amber-400 bg-amber-50 px-1.5 py-0.5 font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                        title="Từ bị thiếu"
                      >
                        [{tok.word}]
                      </span>
                    ) : (
                      <span
                        key={i}
                        className="rounded-md bg-red-100 px-1.5 py-0.5 text-red-800 dark:bg-red-950/60 dark:text-red-300"
                      >
                        <span className="line-through">{tok.word}</span>
                        {tok.expected && (
                          <span className="ml-1 font-bold text-emerald-700 dark:text-emerald-400">
                            → {tok.expected}
                          </span>
                        )}
                      </span>
                    )
                  )}
                </div>

                <AnnotationSurface contextId={`dictation:${lesson.slug}:${sentIdx}:explanation`} source={`Dictation · ${lesson.slug} · ${sentIdx + 1}`}>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                  <strong>Nghĩa tiếng Việt:</strong> {sentence.translation_vi}
                  </p>
                  {sentence.tip_vi && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400">
                    💡 {sentence.tip_vi}
                  </p>
                  )}
                </AnnotationSurface>
              </div>
            )}

            {showAnswer && !diff && (
              <div className="rounded-xl bg-slate-50 p-4 text-sm space-y-1 dark:bg-slate-900">
                <p className="font-bold text-slate-900 dark:text-white">{sentence.text}</p>
                <AnnotationSurface contextId={`dictation:${lesson.slug}:${sentIdx}:translation`} source={`Dictation · ${lesson.slug} · ${sentIdx + 1}`}>
                  <p className="text-xs text-slate-500">{sentence.translation_vi}</p>
                </AnnotationSurface>
              </div>
            )}
          </form>
        ) : (
          /* SHADOWING MODE */
          <div className="space-y-5">
            <div className="rounded-2xl border border-emerald-200 bg-white p-6 space-y-2 dark:border-emerald-900 dark:bg-slate-950">
              <p className="text-xs font-bold uppercase text-emerald-700 dark:text-emerald-400">
                {isEn ? "Listen & Shadow Aloud (Focus on Rhythm & Stress)" : "Nghe và nói đuổi đồng thời (Chú ý trọng âm & nối âm)"}
              </p>
              <p className="text-lg font-bold leading-relaxed text-slate-900 dark:text-white">
                {sentence.text}
              </p>
              <AnnotationSurface contextId={`dictation:${lesson.slug}:${sentIdx}:shadow-explanation`} source={`Dictation · ${lesson.slug} · ${sentIdx + 1}`}>
                <p className="text-xs text-slate-500">{sentence.translation_vi}</p>
                {sentence.tip_vi && (
                <p className="pt-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  💡 {sentence.tip_vi}
                </p>
                )}
              </AnnotationSurface>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                variant={isRecording ? "destructive" : "default"}
                onClick={toggleShadowRecord}
              >
                {isRecording ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                {isRecording
                  ? isEn
                    ? "Stop Shadow Recording"
                    : "Dừng ghi âm nói đuổi"
                  : isEn
                  ? "Record Yourself Shadowing"
                  : "Ghi âm giọng đọc của bạn để đối chiếu"}
              </Button>
            </div>

            {shadowAudioUrl && (
              <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <p className="mb-2 text-xs font-bold text-slate-600 dark:text-slate-400">
                  {isEn ? "Your Shadowing Playback:" : "Nghe lại bản ghi Shadowing của bạn:"}
                </p>
                <audio controls src={shadowAudioUrl} className="w-full" />
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
