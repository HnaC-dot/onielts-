"use client";

import { StudyUpgrade, recordEvaluation } from "@/components/study-upgrade";
import { onieLabel } from "@/lib/onie-copy";
import { AnnotationSurface } from "@/components/exam/annotation-surface";
import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useLocale } from "next-intl";
import {
  AlertCircle,
  ArrowRight,
  BookmarkCheck,
  CheckCircle2,
  Lightbulb,
  Loader2,
  Mic,
  Sparkles,
  Square,
  Upload,
  Volume2,
  Wrench,
} from "lucide-react";
import type { SpeakingSubmission } from "@/lib/types";
import type { UsageCheckResult } from "@/lib/usage-limits";
import {
  blobToBase64,
  MAX_AUDIO_BYTES,
  MAX_AUDIO_DURATION_SEC,
  normalizeAudioMimeForGemini,
  pickSupportedAudioMimeType,
} from "@/lib/audio-recorder";
import { convertAudioBlobToWav } from "@/lib/audio-wav";
import { speakTextWithVoice, stopBrowserSpeech } from "@/lib/speaking-service";
import { formatDuration } from "@/lib/utils";
import { Card } from "./ui/card";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
import { PaywallModal } from "./paywall-modal";

const SAMPLE_SPEAKING_PROMPTS = {
  part_1: "What do you usually enjoy doing on weekends, and has that changed compared to a few years ago?",
  part_2:
    "Describe a quiet outdoor place in your hometown where you enjoy relaxing.\nYou should say:\n• Where it is located\n• How often you visit it\n• What you usually do there\n• And explain why it helps you unwind.",
  part_3:
    "Why do you think urban residents increasingly seek out green spaces, and should cities dedicate more public budgets to parks?",
};

export function SpeakingCheckerClient({
  initialUsage,
  initialSubmissions,
}: {
  initialUsage: UsageCheckResult;
  initialSubmissions: SpeakingSubmission[];
}) {
  const locale = useLocale();
  const isEn = locale === "en";

  const [part, setPart] = useState<"part_1" | "part_2" | "part_3">("part_1");
  const [promptText, setPromptText] = useState(SAMPLE_SPEAKING_PROMPTS.part_1);
  const [transcriptHint, setTranscriptHint] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioMime, setAudioMime] = useState<string>("audio/webm");
  const [recordError, setRecordError] = useState("");

  const [usage, setUsage] = useState<UsageCheckResult>(initialUsage);
  const [submissions, setSubmissions] = useState<SpeakingSubmission[]>(initialSubmissions);
  const [active, setActive] = useState<SpeakingSubmission | null>(initialSubmissions[0] ?? null);
  const [loading, setLoading] = useState(false);
  const [paywallOpen, setPaywallOpen] = useState(false);
  const [justGraded, setJustGraded] = useState<string | null>(null);
  const [playingAudio, setPlayingAudio] = useState<"prompt" | "improved" | null>(null);
  const [selectedWordIdx, setSelectedWordIdx] = useState<number | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      stopBrowserSpeech();
    };
  }, [audioUrl]);

  const handleToggleTts = (kind: "prompt" | "improved", text: string) => {
    if (playingAudio === kind) {
      stopBrowserSpeech();
      setPlayingAudio(null);
      return;
    }
    setPlayingAudio(kind);
    speakTextWithVoice(text, "female", () => {
      setPlayingAudio(null);
    });
  };

  const stopRecording = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const startRecording = async () => {
    setRecordError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chosenMime = pickSupportedAudioMimeType();
      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const finalMime = recorder.mimeType || chosenMime || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: finalMime });
        stream.getTracks().forEach((tr) => tr.stop());
        if (blob.size > MAX_AUDIO_BYTES) {
          setRecordError("Tệp ghi âm vượt quá giới hạn 10MB.");
          return;
        }
        setAudioBlob(blob);
        setAudioMime(normalizeAudioMimeForGemini(finalMime));
        setAudioUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return URL.createObjectURL(blob);
        });
      };

      recorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setElapsedSec(0);

      timerRef.current = setInterval(() => {
        setElapsedSec((prev) => {
          if (prev + 1 >= MAX_AUDIO_DURATION_SEC) {
            stopRecording();
            return MAX_AUDIO_DURATION_SEC;
          }
          return prev + 1;
        });
      }, 1000);
    } catch {
      setRecordError(
        isEn
          ? "Microphone access unavailable. You can upload an audio file or type/test a sample below."
          : "Không thể truy cập micro trên thiết bị này. Bạn có thể tải tệp âm thanh hoặc nhập/chấm thử bản ghi mẫu bên dưới."
      );
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_AUDIO_BYTES) {
      setRecordError("Tệp âm thanh vượt quá 10MB.");
      return;
    }
    setRecordError("");
    setAudioBlob(file);
    setAudioMime(normalizeAudioMimeForGemini(file.type || "audio/mpeg"));
    setElapsedSec(45);
    setAudioUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
  };

  const submitEvaluation = async (overrideTranscript?: string) => {
    setLoading(true);
    setRecordError("");
    setSelectedWordIdx(null);
    try {
      let audioBase64: string | undefined;
      let resolvedMime: string | undefined;
      if (audioBlob && !overrideTranscript) {
        const wavBlob = await convertAudioBlobToWav(audioBlob, 2_950_000);
        const targetBlob = wavBlob ?? audioBlob;
        if (targetBlob.size > 2_950_000) {
          setRecordError("Bản ghi sau chuyển đổi vượt 2,95 MB. Hãy ghi ngắn hơn để gửi được dưới 4 MB.");
          return;
        }
        resolvedMime = wavBlob ? "audio/wav" : audioMime;
        audioBase64 = await blobToBase64(targetBlob);
      }

      const body = JSON.stringify({
        part,
        promptText,
        durationSec: Math.max(10, Math.min(MAX_AUDIO_DURATION_SEC, elapsedSec || 35)),
        audioBase64,
        audioMimeType: audioBase64 ? resolvedMime : undefined,
        transcriptHint: overrideTranscript ?? (transcriptHint.trim() || undefined),
      });
      const tooLarge = "Bài nói vượt giới hạn gửi 4 MB. Hãy rút ngắn bản ghi và thử lại.";
      if (new Blob([body]).size > 4_000_000) {
        setRecordError(tooLarge);
        return;
      }
      const res = await fetch("/api/speaking/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
      });
      if (res.status === 413) {
        setRecordError(tooLarge);
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (res.status === 402 || data.limitReached) {
        if (data.usage) setUsage(data.usage);
        setPaywallOpen(true);
        return;
      }
      if (!res.ok) {
        setRecordError(data.error || "Không thể chấm bài nói.");
        return;
      }
      const created: SpeakingSubmission = data.submission;
      setJustGraded(data.mocked || !data.usage ? null : created.id);
      recordEvaluation("speaking", data.usage, data.mocked);
      setActive(created);
      setSubmissions((prev) => [created, ...prev]);
      if (data.usage) setUsage(data.usage);
    } catch {
      setRecordError("Lỗi kết nối máy chủ.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Sub-navigation + Quota */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <Link href="/speaking" className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white">
            {isEn ? "Onie Speaking Checker" : "Chấm Speaking với Onie"}
          </Link>
          <Link
            href="/speaking/generator"
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
          >
            {isEn ? "Parts 1–3 Sample Generator" : "Tạo câu trả lời mẫu Parts 1–3"}
          </Link>

        </div>

        {usage.isPremium ? (
          <Badge variant={usage.remaining === 0 ? "amber" : "default"}>
            {usage.limit !== null
              ? isEn
                ? `Premium · ${usage.remaining}/${usage.limit} checks left today`
                : `Premium · còn ${usage.remaining}/${usage.limit} lượt hôm nay`
              : isEn
              ? "Premium · Unlimited"
              : "Premium · Không giới hạn"}
          </Badge>
        ) : (
          <Badge variant={usage.remaining === 0 ? "amber" : "secondary"}>
            {isEn
              ? `Free: ${usage.remaining}/${usage.limit} speaking checks left`
              : `Free: còn ${usage.remaining}/${usage.limit} lượt chấm tháng này`}
          </Badge>
        )}
      </div>

      {/* Recorder & Input Card */}
      <Card className="p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-2">
            {(["part_1", "part_2", "part_3"] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => {
                  setPart(p);
                  setPromptText(SAMPLE_SPEAKING_PROMPTS[p]);
                }}
                className={`rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer ${
                  part === p
                    ? "bg-emerald-600 text-white"
                    : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                }`}
              >
                {p === "part_1" ? "Part 1" : p === "part_2" ? "Part 2 (Cue Card)" : "Part 3"}
              </button>
            ))}
          </div>

          <Button
            type="button"
            variant={playingAudio === "prompt" ? "default" : "ghost"}
            size="sm"
            onClick={() => handleToggleTts("prompt", promptText)}
          >
            {playingAudio === "prompt" ? (
              <Square className="h-3.5 w-3.5 fill-current" />
            ) : (
              <Volume2 className="h-4 w-4 text-emerald-600" />
            )}
            {playingAudio === "prompt"
              ? isEn
                ? "Stop"
                : "Dừng đọc"
              : isEn
              ? "Listen to examiner question"
              : "Nghe giám khảo đọc đề"}
          </Button>
        </div>

        <div>
          <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
            {isEn ? "Speaking Question / Cue Card" : "Câu hỏi / Thẻ Cue Card"}
          </label>
          <textarea
            rows={part === "part_2" ? 5 : 2}
            value={promptText}
            onChange={(e) => setPromptText(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        {/* Recording controls */}
        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5 dark:border-slate-800 dark:bg-slate-900/60">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              {!isRecording ? (
                <Button type="button" size="lg" onClick={startRecording}>
                  <Mic className="h-4 w-4" />
                  {isEn ? "Record Answer (max 3m)" : "Ghi âm câu trả lời (tối đa 3 phút)"}
                </Button>
              ) : (
                <Button type="button" size="lg" variant="destructive" onClick={stopRecording}>
                  <Square className="h-4 w-4" />
                  {isEn ? "Stop Recording" : "Dừng ghi âm"} ({formatDuration(elapsedSec)})
                </Button>
              )}

              <label className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer">
                <Upload className="h-4 w-4 text-emerald-600" />
                {isEn ? "Audio (≤10 MB input, ≤2.95 MB encoded WAV)" : "Tải âm thanh (≤10 MB gốc, ≤2,95 MB sau chuyển đổi)"}
                <input
                  type="file"
                  accept="audio/webm,audio/mp4,audio/mpeg,audio/wav,audio/ogg,.m4a,.mp3,.wav,.webm"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>

            <span className="text-xs font-medium text-slate-500">
              Safari (MP4) & Chrome (WebM) · {formatDuration(elapsedSec)} / 03:00
            </span>
          </div>

          {audioUrl && (
            <div className="mt-4">
              <audio controls src={audioUrl} className="w-full" />
            </div>
          )}
        </div>

        {/* Optional transcript / fallback */}
        <div>
          <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
            {isEn
              ? "Optional: Type or paste your spoken answer (if not recording)"
              : "Tùy chọn: Nhập câu trả lời nói (nếu không dùng micro)"}
          </label>
          <textarea
            rows={3}
            value={transcriptHint}
            onChange={(e) => setTranscriptHint(e.target.value)}
            placeholder="Honestly, I really enjoy spending my weekends..."
            className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        {recordError && (
          <p className="flex items-center gap-2 rounded-xl bg-amber-50 p-3 text-xs font-medium text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {recordError}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            type="button"
            variant="secondary"
            id="speaking-demo-eval-btn"
            disabled={loading}
            onClick={() =>
              submitEvaluation(
                "Honestly, I really enjoy spending my weekends exploring quiet riverside parks or reading in local coffee shops with close friends. It helps me recharge after a demanding week at work."
              )
            }
          >
            {isEn ? "Try with Sample Answer" : "Chấm thử bằng câu trả lời mẫu"}
          </Button>

          <Button
            type="button"
            size="lg"
            disabled={loading || (!audioBlob && transcriptHint.trim().length < 15)}
            onClick={() => submitEvaluation()}
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {isEn ? "Transcribing & Scoring..." : "Đang chuyển văn bản & chấm với Onie..."}
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                {isEn ? "Evaluate Speaking" : "Chấm điểm Speaking với Onie"}
              </>
            )}
          </Button>
        </div>
      </Card>

      {/* Evaluation Output */}
      {active && (
        <div id="speaking-eval-result" className="space-y-5">
          {/* Block 1: Overall Band + 4 Criteria Cards + Transcript & Azure Word-by-Word */}
          <Card className="p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-5 dark:border-slate-800">
              <div className="flex items-center gap-4">
                <div className="flex h-20 w-20 flex-col items-center justify-center rounded-2xl bg-emerald-600 text-white">
                  <span className="text-[11px] font-semibold uppercase opacity-85">Band</span>
                  <span className="text-3xl font-bold">{active.overall_band.toFixed(1)}</span>
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                      {isEn ? "Onie Speaking Evaluation" : "Kết quả chấm điểm Speaking với Onie"}
                    </h2>
                    <Badge variant={active.evaluation.pronunciationDetails ? "default" : "amber"}>
                      {active.evaluation.pronunciationDetails
                        ? isEn
                          ? `Onie · Accuracy ${active.evaluation.pronunciationDetails.accuracyScore}%`
                          : `Phát âm thật (Onie) · ${active.evaluation.pronunciationDetails.accuracyScore}%`
                        : isEn
                        ? "Pronunciation: reference score"
                        : "Phát âm: điểm tham khảo"}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {onieLabel(active.evaluation.criteria.pronunciation.referenceNoteVi || "")}
                  </p>
                </div>
              </div>
              <Link
                href="/progress"
                className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300"
              >
                {isEn ? "My Progress →" : "Xem Tiến độ →"}
              </Link>
            </div>

            {/* 4 Criteria Cards */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { title: "Fluency & Coherence (FC)", data: active.evaluation.criteria.fluencyCoherence },
                { title: "Lexical Resource (LR)", data: active.evaluation.criteria.lexicalResource },
                {
                  title: "Grammatical Range & Accuracy (GRA)",
                  data: active.evaluation.criteria.grammaticalRange,
                },
                {
                  title: active.evaluation.pronunciationDetails
                    ? "Pronunciation (Onie)"
                    : isEn
                    ? "Pronunciation (reference)"
                    : "Pronunciation (tham khảo)",
                  data: active.evaluation.criteria.pronunciation,
                },
              ].map((c) => (
                <div
                  key={c.title}
                  className="rounded-xl border border-slate-200 bg-slate-50/40 p-4 dark:border-slate-800 dark:bg-slate-950/40"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      {c.title}
                    </span>
                    <span className="text-lg font-bold text-emerald-600 dark:text-emerald-400">
                      {c.data.band.toFixed(1)}
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {c.data.feedbackVi}
                  </p>
                </div>
              ))}
            </div>

            {/* Transcript & Azure Word-by-Word Pronunciation */}
            <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {isEn ? "Your Spoken Transcript" : "Bản ghi lời nói của bạn"}
              </p>
              <AnnotationSurface contextId={`speaking:${active.id}:transcript`} source="Speaking · Transcript">
                <p className="rounded-xl bg-slate-50 p-4 text-sm italic leading-relaxed text-slate-700 dark:bg-slate-950 dark:text-slate-300">
                  “{active.evaluation.transcript}”
                </p>
              </AnnotationSurface>

              {active.evaluation.pronunciationDetails &&
                active.evaluation.pronunciationDetails.words.length > 0 && (() => {
                  const details = active.evaluation.pronunciationDetails;
                  const activeToken =
                    selectedWordIdx !== null ? details.words[selectedWordIdx] ?? null : null;
                  return (
                    <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                          {isEn
                            ? "Word-by-Word Pronunciation (Onie)"
                            : "Chấm phát âm từng từ (Onie — bấm vào từ để xem IPA)"}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                          <span className="rounded bg-sky-50 px-1.5 py-0.5 text-sky-800 dark:bg-sky-950/60 dark:text-sky-200">
                            Accuracy {details.accuracyScore}%
                          </span>
                          <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
                            Fluency {details.fluencyScore}%
                          </span>
                          {typeof details.completenessScore === "number" && (
                            <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
                              Completeness {details.completenessScore}%
                            </span>
                          )}
                          {typeof details.prosodyScore === "number" && (
                            <span className="rounded bg-violet-50 px-1.5 py-0.5 text-violet-800 dark:bg-violet-950/60 dark:text-violet-200">
                              Prosody {details.prosodyScore}%
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {details.words.map((token, idx) => {
                          const cls =
                            token.accuracyScore >= 80
                              ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
                              : token.accuracyScore >= 60
                              ? "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
                              : "border-red-200 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/50 dark:text-red-200";
                          return (
                            <button
                              key={`${token.word}-${idx}`}
                              type="button"
                              onClick={() =>
                                setSelectedWordIdx(selectedWordIdx === idx ? null : idx)
                              }
                              className={`rounded-lg border px-2 py-0.5 text-xs font-medium cursor-pointer transition ${cls} ${
                                selectedWordIdx === idx
                                  ? "ring-2 ring-slate-900 dark:ring-white"
                                  : ""
                              }`}
                            >
                              {token.word}
                            </button>
                          );
                        })}
                      </div>
                      {activeToken && (
                        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1.5 dark:border-slate-700 dark:bg-slate-900">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <strong className="text-sm text-slate-900 dark:text-white">
                                {activeToken.word}
                              </strong>
                              {activeToken.ipa && (
                                <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] text-emerald-700 border border-slate-200 dark:bg-slate-950 dark:text-emerald-400 dark:border-slate-700">
                                  {activeToken.ipa}
                                </span>
                              )}
                              <Badge variant={activeToken.accuracyScore >= 80 ? "default" : "amber"}>
                                {activeToken.accuracyScore}/100
                              </Badge>
                            </div>
                            <button
                              type="button"
                              onClick={() => speakTextWithVoice(activeToken.word, "female")}
                              aria-label={`Nghe phát âm từ ${activeToken.word}`}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-emerald-700 hover:bg-emerald-50 dark:border-slate-700 dark:bg-slate-950 dark:text-emerald-400 cursor-pointer"
                            >
                              <Volume2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          {activeToken.feedback && (
                            <p className="text-slate-700 dark:text-slate-300">
                              {activeToken.feedback}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}
            </div>
          </Card>
          {justGraded === active.id && <StudyUpgrade skill="speaking" usage={usage} />}

          {/* Block 2: Key Mistakes (original -> improved) */}
          <Card className="p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Wrench className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {isEn ? "Key Mistakes to Fix" : "Danh sách lỗi cần sửa"}
              </h3>
            </div>

            {active.evaluation.keyMistakes && active.evaluation.keyMistakes.length > 0 ? (
              <div className="space-y-3">
                {active.evaluation.keyMistakes.map((mistake, idx) => {
                  const typeStyles: Record<string, string> = {
                    grammar:
                      "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300",
                    vocabulary:
                      "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300",
                    pronunciation:
                      "border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-800 dark:bg-violet-950/60 dark:text-violet-300",
                    coherence:
                      "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
                  };
                  const typeLabels: Record<string, string> = {
                    grammar: "Ngữ pháp",
                    vocabulary: "Từ vựng",
                    pronunciation: "Phát âm",
                    coherence: "Mạch lạc",
                  };
                  return (
                    <div
                      key={`${mistake.original}-${idx}`}
                      className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-2 dark:border-slate-800 dark:bg-slate-950/50"
                    >
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[11px] font-bold uppercase ${
                            typeStyles[mistake.type] ??
                            "border-slate-200 bg-slate-100 text-slate-700"
                          }`}
                        >
                          {typeLabels[mistake.type] ?? mistake.type}
                        </span>
                        <span className="rounded bg-rose-100/80 px-2 py-0.5 font-medium text-rose-800 line-through dark:bg-rose-950/70 dark:text-rose-300">
                          {mistake.original}
                        </span>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span className="rounded bg-emerald-100/80 px-2 py-0.5 font-semibold text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-200">
                          {mistake.improved}
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        {mistake.explanationVi}
                      </p>
                    </div>
                  );
                })}
              </div>
            ) : active.evaluation.improvementsVi.length > 0 ? (
              <div className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                {active.evaluation.improvementsVi.map((item, i) => (
                  <p key={i} className="flex items-start gap-1.5">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                    <span>{item}</span>
                  </p>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Không phát hiện lỗi nghiêm trọng trong câu trả lời này.
              </p>
            )}
          </Card>

          {/* Block 3: Band 8.0+ Upgraded Answer (omitted when overall_band >= 8.0; lexical phrases only) */}
          {(() => {
            const isBand8Plus = active.overall_band >= 8.0;
            const upgradedText =
              active.evaluation.upgradedAnswer?.fullText || active.evaluation.improvedAnswer || "";
            const showFullRewrite = !isBand8Plus && Boolean(upgradedText.trim());
            return (
              <Card className="p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      {isBand8Plus
                        ? isEn
                          ? "Advanced Spoken Phrases Polish (Band 8.0+)"
                          : "Gợi ý nâng cấp từ & cụm diễn đạt nâng cao (Band 8.0+)"
                        : isEn
                        ? `Band ${active.evaluation.upgradedAnswer?.targetBand || "8.0+"} Upgraded Answer`
                        : `Bài nâng cấp Band ${active.evaluation.upgradedAnswer?.targetBand || "8.0+"}`}
                    </h3>
                  </div>
                  {showFullRewrite ? (
                    <Button
                      type="button"
                      variant={playingAudio === "improved" ? "default" : "outline"}
                      size="sm"
                      onClick={() => handleToggleTts("improved", upgradedText)}
                    >
                      {playingAudio === "improved" ? (
                        <Square className="h-3.5 w-3.5 fill-current" />
                      ) : (
                        <Volume2 className="h-3.5 w-3.5 text-emerald-600" />
                      )}
                      {playingAudio === "improved"
                        ? isEn
                          ? "Stop"
                          : "Dừng"
                        : isEn
                        ? "Listen (Female)"
                        : "Nghe mẫu giọng nữ"}
                    </Button>
                  ) : isBand8Plus ? (
                    <Badge variant="default">
                      {isEn
                        ? "Band 8.0+ · Vocabulary polish only"
                        : "Đã đạt Band 8.0+ · Chỉ gợi ý từ nâng cao"}
                    </Badge>
                  ) : null}
                </div>

                {isBand8Plus && (
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {isEn
                      ? "Your spoken response already achieves Band 8.0+, so no full rewrite is needed — use these advanced C1–C2 spoken expressions to polish toward 8.5–9.0."
                      : "Bài nói đã đạt Band 8.0+ nên không cần viết lại toàn bài — chỉ cần tinh chỉnh thêm các cụm từ nâng cao tự nhiên dưới đây để hướng tới 8.5–9.0."}
                  </p>
                )}

                {showFullRewrite && (
                  <AnnotationSurface
                    contextId={`speaking:${active.id}:improved`}
                    source="Speaking · Improved answer"
                  >
                    <p className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 text-sm leading-7 text-slate-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-slate-200">
                      {upgradedText}
                    </p>
                  </AnnotationSurface>
                )}

                {active.evaluation.upgradedAnswer &&
                  active.evaluation.upgradedAnswer.highlightPhrases.length > 0 && (
                    <div className="space-y-2.5 pt-1">
                      <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-emerald-800 dark:text-emerald-300">
                        <BookmarkCheck className="h-3.5 w-3.5" />
                        {isEn
                          ? "Natural Highlight Phrases"
                          : "Cụm từ & Idiom ăn điểm (bôi đen để lưu Flashcard)"}
                      </div>
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        {active.evaluation.upgradedAnswer.highlightPhrases.map((item, idx) => (
                          <div
                            key={`${item.phrase}-${idx}`}
                            className="rounded-xl border border-emerald-200/80 bg-white p-3 text-xs dark:border-emerald-900/60 dark:bg-slate-950/60"
                          >
                            <p className="font-bold text-emerald-700 dark:text-emerald-400">
                              {item.phrase}
                            </p>
                            <p className="mt-0.5 text-slate-600 dark:text-slate-400">
                              {item.meaningVi}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
              </Card>
            );
          })()}

          {/* Block 4: Next-Step Actionable Tip */}
          {(active.evaluation.nextStepTipVi || active.evaluation.improvementsVi[0]) && (
            <Card className="border-amber-200/90 bg-amber-50/70 p-5 dark:border-amber-900/70 dark:bg-amber-950/30">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-300">
                  <Lightbulb className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-amber-950 dark:text-amber-200">
                    {isEn ? "Next-Step Improvement Tip" : "Lời khuyên cải thiện cho lần nói tiếp theo"}
                  </h3>
                  <p className="mt-1 text-xs leading-6 text-amber-950/90 dark:text-amber-100/90">
                    {active.evaluation.nextStepTipVi || active.evaluation.improvementsVi[0]}
                  </p>
                </div>
              </div>
            </Card>
          )}
        </div>
      )}

      {submissions.length > 0 && (
        <Card className="p-6">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            {isEn ? "Recent Speaking Attempts" : "Bài nói gần đây"}
          </h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {submissions.slice(0, 6).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setActive(s);
                  setSelectedWordIdx(null);
                }}
                className="rounded-xl border border-slate-200 p-3 text-left text-xs hover:border-emerald-400 dark:border-slate-800 cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <Badge>Band {s.overall_band.toFixed(1)}</Badge>
                  <span className="text-slate-500">{s.part.toUpperCase()}</span>
                </div>
                <p className="mt-2 line-clamp-2 text-slate-700 dark:text-slate-300">
                  {s.prompt_text}
                </p>
              </button>
            ))}
          </div>
        </Card>
      )}

      <PaywallModal open={paywallOpen} onClose={() => setPaywallOpen(false)}
        skill="speaking" usage={usage} />
    </div>
  );
}
