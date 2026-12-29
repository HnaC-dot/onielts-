"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, ArrowLeft, CheckCircle2, Headphones, ListChecks, Loader2, RotateCcw, Volume2 } from "lucide-react";
import { resolveDictationCuePlayback, type ClozeCue, type ClozePart, type DictationPlayback } from "@/lib/listening/dictation";
import { activeListeningCue } from "@/lib/listening/playback";
import { scopeExamStorageKey } from "@/lib/exam-session";
import { trackStartTest } from "@/lib/analytics";
import type { ListeningEvidence } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ExamLeaveDialog, useExamLeaveGuard } from "./exam-leave-guard";
import { ListeningPlayer, type ListeningPlayerHandle } from "./listening-player";
import { ExamSkillBadge, ExamThemeToggle, examRoomClassName, examRoomStyles } from "./exam-chrome";

const modeClass = "inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition";
const inactiveMode = `${modeClass} text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800`;
const AUDIO_PREFS_STORAGE_KEY = "onielts_dictation_audio_prefs_v1";
const CHECK_TIMEOUT_MS = 15_000;

interface DictationResultItem {
  expected: string;
  correct: boolean;
}

interface StoredDictationDraft {
  answers: Record<string, string>;
  updatedAt: string;
}

function readAudioPrefs(): { playbackRate: number; volume: number } {
  if (typeof window === "undefined") return { playbackRate: 1, volume: 1 };
  try {
    const raw = window.localStorage.getItem(AUDIO_PREFS_STORAGE_KEY);
    if (!raw) return { playbackRate: 1, volume: 1 };
    const parsed = JSON.parse(raw) as { playbackRate?: unknown; volume?: unknown };
    const rate = typeof parsed.playbackRate === "number" && [0.75, 1, 1.25, 1.5, 2].includes(parsed.playbackRate)
      ? parsed.playbackRate
      : 1;
    const vol = typeof parsed.volume === "number" && parsed.volume >= 0 && parsed.volume <= 1
      ? parsed.volume
      : 1;
    return { playbackRate: rate, volume: vol };
  } catch {
    return { playbackRate: 1, volume: 1 };
  }
}

function writeAudioPrefs(playbackRate: number, volume: number) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(AUDIO_PREFS_STORAGE_KEY, JSON.stringify({ playbackRate, volume }));
  } catch {
    // Ignore storage quota/privacy restrictions
  }
}

function readSavedDraft(storageKey: string, validQuestions: Set<number>): Record<string, string> | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredDictationDraft>;
    if (!parsed || typeof parsed.answers !== "object" || !parsed.answers) return null;
    const restored: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed.answers)) {
      const num = Number(k);
      if (validQuestions.has(num) && typeof v === "string" && v.trim().length > 0) {
        restored[String(num)] = v.slice(0, 300);
      }
    }
    return Object.keys(restored).length > 0 ? restored : null;
  } catch {
    return null;
  }
}

function writeSavedDraft(storageKey: string, answers: Record<string, string>) {
  if (typeof window === "undefined") return;
  try {
    const nonEmpty: Record<string, string> = {};
    for (const [k, v] of Object.entries(answers)) {
      if (typeof v === "string" && v.trim().length > 0) {
        nonEmpty[k] = v.slice(0, 300);
      }
    }
    if (Object.keys(nonEmpty).length === 0) {
      window.localStorage.removeItem(storageKey);
      return;
    }
    const payload: StoredDictationDraft = {
      answers: nonEmpty,
      updatedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(storageKey, JSON.stringify(payload));
  } catch {
    // Ignore storage quota/privacy restrictions
  }
}

export function ListeningDictationClient({
  title,
  slug,
  parts,
  initialPart,
  questionCount,
  draftOwnerId,
  isEn,
}: {
  title: string;
  slug: string;
  parts: ClozePart[];
  initialPart: number;
  questionCount: number;
  draftOwnerId?: string;
  isEn: boolean;
}) {
  const playerRef = useRef<ListeningPlayerHandle | null>(null);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const answersRef = useRef<Record<string, string>>({});
  const jumpNonceRef = useRef(0);

  useEffect(() => {
    return trackStartTest({
      testSlug: slug,
      skill: "listening",
      mode: "dictation",
      attemptKey: `dictation:${slug}`,
    });
  }, [slug]);

  const [playbackRate, setPlaybackRate] = useState(1);
  const [volume, setVolume] = useState(1);
  const [index, setIndex] = useState(() =>
    Math.max(0, parts.findIndex((entry) => entry.partNumber === initialPart + 1))
  );
  const [pendingFocusBlank, setPendingFocusBlank] = useState<{
    partIdx: number;
    questionNumber: number;
    nonce: number;
  } | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [results, setResults] = useState<Record<number, DictationResultItem>>();
  const [evidence, setEvidence] = useState<ListeningEvidence>();
  const [activeCueId, setActiveCueId] = useState<string>();
  const [focusedBlank, setFocusedBlank] = useState<number | null>(null);
  const [draftRestored, setDraftRestored] = useState(false);
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [needsReauth, setNeedsReauth] = useState(false);

  const part = parts[index];
  const total = useMemo(() => parts.reduce((count, entry) => count + entry.questions.length, 0), [parts]);
  const validQuestionSet = useMemo(
    () => new Set(parts.flatMap((entry) => entry.questions)),
    [parts],
  );
  const blankLocations = useMemo(
    () => parts.flatMap((entry, partIdx) => entry.questions.map((number) => ({ number, partIdx }))),
    [parts],
  );
  const storageKey = useMemo(
    () => scopeExamStorageKey(draftOwnerId, `onielts_dictation_draft_v1:${slug}`),
    [draftOwnerId, slug],
  );

  const completed = useMemo(
    () => Object.values(answers).filter((value) => value.trim()).length,
    [answers],
  );
  const checkedCount = results ? Object.keys(results).length : 0;
  const score = results ? Object.values(results).filter((r) => r.correct).length : 0;
  const accuracyPct = checkedCount > 0 ? Math.round((score / checkedCount) * 100) : 0;
  const wrongBlanks = useMemo(
    () =>
      results
        ? blankLocations.filter(({ number }) => {
            const r = results[number];
            return Boolean(r && !r.correct);
          })
        : [],
    [results, blankLocations],
  );
  const uncheckedFilledCount = useMemo(
    () =>
      Object.entries(answers).filter(
        ([k, v]) => v.trim().length > 0 && !results?.[Number(k)],
      ).length,
    [answers, results],
  );

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  // Restore persisted audio prefs and locally saved draft after mount (hydration-safe).
  useEffect(() => {
    if (typeof window === "undefined") return;
    const rafId = window.requestAnimationFrame(() => {
      const prefs = readAudioPrefs();
      setPlaybackRate(prefs.playbackRate);
      setVolume(prefs.volume);
      const restored = readSavedDraft(storageKey, validQuestionSet);
      if (restored) {
        setAnswers(restored);
        setDraftRestored(true);
      }
      setDraftLoaded(true);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [storageKey, validQuestionSet]);

  // Debounced client-only localStorage persistence (0 DB/egress).
  useEffect(() => {
    if (!draftLoaded) return;
    const timer = window.setTimeout(() => {
      writeSavedDraft(storageKey, answers);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [answers, draftLoaded, storageKey]);

  // Cleanup in-flight requests on unmount.
  useEffect(() => {
    return () => {
      fetchAbortRef.current?.abort();
    };
  }, []);

  const flushDraftAndPause = useCallback(() => {
    writeSavedDraft(storageKey, answersRef.current);
    playerRef.current?.pause();
  }, [storageKey]);

  const leaveGuard = useExamLeaveGuard({
    enabled: uncheckedFilledCount > 0 || busy,
    onBeforeLeave: flushDraftAndPause,
  });

  const handlePlaybackRateChange = useCallback(
    (nextRate: number) => {
      setPlaybackRate(nextRate);
      writeAudioPrefs(nextRate, volume);
    },
    [volume],
  );

  const handleVolumeChange = useCallback(
    (nextVolume: number) => {
      setVolume(nextVolume);
      writeAudioPrefs(playbackRate, nextVolume);
    },
    [playbackRate],
  );

  const replay = useCallback((cue: ClozeCue, playback: DictationPlayback = cue, samePart = true) => {
    const nextEvidence: ListeningEvidence = {
      transcriptId: cue.id,
      text: "",
      startTime: playback.startTime,
      endTime: playback.endTime,
    };
    setEvidence(nextEvidence);
    setActiveCueId(cue.id);
    if (samePart) {
      playerRef.current?.playEvidence(nextEvidence);
    }
  }, []);

  const replayLine = useCallback(
    (cue: ClozeCue) => {
      replay(cue, resolveDictationCuePlayback(cue, part?.blankPlayback), true);
    },
    [part?.blankPlayback, replay],
  );

  const jumpToBlank = useCallback(
    (partIdx: number, questionNumber: number, autoPlay = true) => {
      const targetPart = parts[partIdx];
      const targetCue = targetPart?.cues.find((cue) =>
        cue.segments.some((seg) => "blank" in seg && seg.blank === questionNumber),
      );
      const samePart = partIdx === index;
      if (!samePart) {
        setActiveCueId(undefined);
        setIndex(partIdx);
      }
      if (autoPlay && targetCue) {
        replay(targetCue, targetPart.blankPlayback?.[questionNumber] ?? targetCue, samePart);
      }
      jumpNonceRef.current += 1;
      setPendingFocusBlank({ partIdx, questionNumber, nonce: jumpNonceRef.current });
    },
    [index, parts, replay],
  );

  useEffect(() => {
    if (!pendingFocusBlank || pendingFocusBlank.partIdx !== index) return;
    let cancelled = false;
    const rafId = window.requestAnimationFrame(() => {
      if (cancelled) return;
      const input = document.getElementById(`dictation-${pendingFocusBlank.questionNumber}`);
      if (input instanceof HTMLElement) {
        const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth";
        input.scrollIntoView({ behavior, block: "center" });
        input.focus({ preventScroll: true });
      }
      setPendingFocusBlank(null);
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [pendingFocusBlank, index]);

  // Safe global keyboard shortcuts (never hijack regular typing or Vietnamese IME composition).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      const isReplayShortcut =
        (event.altKey && !event.ctrlKey && !event.metaKey && event.key.toLowerCase() === "r") ||
        (event.ctrlKey && !event.altKey && !event.metaKey && event.code === "Space");
      if (!isReplayShortcut) return;

      event.preventDefault();
      if (focusedBlank !== null && part) {
        const cue = part.cues.find((c) =>
          c.segments.some((seg) => "blank" in seg && seg.blank === focusedBlank),
        );
        if (cue) {
          replay(cue, part.blankPlayback?.[focusedBlank] ?? cue, true);
          return;
        }
      }
      playerRef.current?.togglePlay();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [focusedBlank, part, replay]);

  async function checkAnswers() {
    setError("");
    setNeedsReauth(false);
    setConfirmReset(false);
    setBusy(true);
    writeSavedDraft(storageKey, answers);

    fetchAbortRef.current?.abort();
    const controller = new AbortController();
    fetchAbortRef.current = controller;
    const timeoutId = window.setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS);

    try {
      const res = await fetch("/api/tests/listening-dictation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, answers }),
        signal: controller.signal,
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok) {
        if (res.status === 401) {
          setNeedsReauth(true);
          throw new Error(
            isEn
              ? "Your session expired. Your typed answers are saved locally — please sign in again to check them."
              : "Phiên đăng nhập đã hết hạn. Bài bạn đã chép vẫn được lưu tạm trên trình duyệt — hãy đăng nhập lại để kiểm tra đáp án.",
          );
        }
        if (res.status === 429) {
          const retryAfter = Number(res.headers.get("Retry-After") ?? "0");
          throw new Error(
            isEn
              ? retryAfter > 0
                ? `You are checking answers too quickly. Please wait ${retryAfter}s and try again.`
                : "You are checking answers too quickly. Please try again shortly."
              : retryAfter > 0
                ? `Bạn kiểm tra đáp án quá nhanh. Hãy thử lại sau ${retryAfter} giây.`
                : "Bạn kiểm tra đáp án quá nhanh. Hãy thử lại sau.",
          );
        }
        if (res.status === 404) {
          throw new Error(
            isEn
              ? "This test does not have a dictation exercise yet."
              : "Đề này chưa có bài nghe chép.",
          );
        }
        if (res.status === 400) {
          throw new Error(
            isEn
              ? "Please fill in at least one blank before checking your answers."
              : "Vui lòng điền ít nhất 1 ô trống trước khi kiểm tra đáp án.",
          );
        }
        const serverMsg =
          !isEn &&
          payload &&
          typeof payload === "object" &&
          "error" in payload &&
          typeof payload.error === "string"
            ? payload.error
            : null;
        throw new Error(
          serverMsg ??
            (isEn
              ? "Could not check the answers. Please try again."
              : "Chưa kiểm tra được đáp án. Bạn hãy thử lại."),
        );
      }
      setResults(payload as Record<number, DictationResultItem>);
    } catch (cause) {
      if (cause instanceof Error && cause.name === "AbortError") {
        setError(
          isEn
            ? "Request timed out due to a slow connection. Your answers are saved locally — please try again."
            : "Kết nối quá chậm hoặc bị gián đoạn. Bài làm của bạn đã được lưu tạm — hãy bấm Kiểm tra lại.",
        );
      } else {
        setError(
          cause instanceof Error
            ? cause.message
            : isEn
              ? "Unable to check answers. Please check your network connection."
              : "Chưa kiểm tra được đáp án. Vui lòng kiểm tra kết nối mạng.",
        );
      }
    } finally {
      window.clearTimeout(timeoutId);
      if (fetchAbortRef.current === controller) {
        fetchAbortRef.current = null;
      }
      setBusy(false);
    }
  }

  function handleReset() {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    setAnswers({});
    setResults(undefined);
    setError("");
    setNeedsReauth(false);
    setDraftRestored(false);
    setConfirmReset(false);
    writeSavedDraft(storageKey, {});
  }

  function handleInputKeyDown(event: React.KeyboardEvent<HTMLInputElement>, questionNumber: number) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "Enter") {
      event.preventDefault();
      const pos = blankLocations.findIndex((item) => item.number === questionNumber);
      if (pos < 0) return;
      const nextPos = event.shiftKey ? pos - 1 : pos + 1;
      const target = blankLocations[nextPos];
      if (target) {
        jumpToBlank(target.partIdx, target.number, false);
      }
    }
  }

  const handleProgress = useCallback(
    (seconds: number) => {
      if (!part?.cues.length) return;
      const cueIdx = activeListeningCue(part.cues, seconds);
      const nextCueId = cueIdx >= 0 ? part.cues[cueIdx]?.id : undefined;
      setActiveCueId((prev) => (prev === nextCueId ? prev : nextCueId));
    },
    [part],
  );

  const examUrl = `/tests/${slug}`;
  const currentDictationPath = `/tests/${slug}?mode=dictation&part=${part?.partNumber ?? initialPart + 1}`;
  const hasEmptyDictation = parts.length === 0 || total === 0;

  return (
    <div data-exam-room="true" data-exam-standalone="true" className={`${examRoomClassName("listening")} min-h-dvh`}>
      <ExamLeaveDialog
        open={leaveGuard.isOpen}
        isEn={isEn}
        draftSavedNote={true}
        onStay={leaveGuard.cancelLeave}
        onConfirmLeave={leaveGuard.confirmLeave}
      />
      <div className="sticky top-0 z-30">
        <header className={`${examRoomStyles.topBar} flex flex-wrap items-center justify-between gap-2 py-2`}>
          <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
            <Link
              href="/tests/listening"
              onClick={flushDraftAndPause}
              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <ArrowLeft className="size-3.5" aria-hidden />
              <span className="hidden sm:inline">{isEn ? "Listening" : "Kho đề"}</span>
            </Link>
            <ExamSkillBadge skill="listening" />
            <h1 className="min-w-0 truncate text-sm font-bold text-slate-900 dark:text-white">{title}</h1>
          </div>
          {!hasEmptyDictation && (
            <div className="flex shrink-0 items-center gap-1.5">
              <ExamThemeToggle isEn={isEn} />
              {(completed > 0 || Boolean(results)) && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={handleReset}
                  onBlur={() => setConfirmReset(false)}
                  className={confirmReset ? "border-red-500 text-red-700 hover:bg-red-50 dark:border-red-500 dark:text-red-300 dark:hover:bg-red-950/40" : ""}
                >
                  <RotateCcw className="size-3.5" aria-hidden />
                  {confirmReset
                    ? isEn ? "Confirm reset?" : "Xác nhận làm lại?"
                    : isEn ? "Reset" : "Làm lại"}
                </Button>
              )}
              <Button type="button" size="sm" disabled={busy || completed === 0} onClick={checkAnswers}>
                {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
                {busy
                  ? isEn ? "Checking..." : "Đang kiểm tra..."
                  : `${isEn ? "Check answers" : "Kiểm tra đáp án"} (${completed}/${total})`}
              </Button>
            </div>
          )}
        </header>

        {part && !hasEmptyDictation && (
          <div className="border-b border-sky-200/80 bg-white dark:border-sky-900/60 dark:bg-slate-950">
            <ListeningPlayer
              key={part.id}
              section={{ ...part, questions: [] }}
              exam={false}
              autoplay={false}
              initialTime={0}
              evidence={evidence}
              hideTranscript
              isEn={isEn}
              preloadMetadata
              playbackRate={playbackRate}
              onPlaybackRateChange={handlePlaybackRateChange}
              initialVolume={volume}
              onVolumeChange={handleVolumeChange}
              playerHandleRef={playerRef}
              onEnded={() => {}}
              onProgress={handleProgress}
            />
          </div>
        )}
      </div>

      <div className="mx-auto max-w-[1440px] space-y-4 px-4 py-4 sm:px-6">
        <p className="text-xs text-slate-600 dark:text-slate-300">
          {isEn
            ? "Listen and fill the numbered blanks with the words you hear. They may express the correct IELTS answer in different words."
            : "Nghe và điền đúng từ hoặc cụm từ trong audio. Với câu chọn đáp án, lời thoại có thể diễn đạt cùng ý bằng từ khác."}
        </p>

      <Card className="space-y-3 rounded-2xl border-slate-200 bg-white p-3 shadow-none dark:border-slate-800 dark:bg-slate-900/70">
        <nav
          aria-label={isEn ? "Practice mode" : "Chế độ luyện tập"}
          className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-800 dark:bg-slate-950"
        >
          <Link className={inactiveMode} href={examUrl} onClick={flushDraftAndPause}>
            <CheckCircle2 className="size-3.5" />
            {isEn ? `Full Test (${questionCount}Q)` : `Thi đủ đề (${questionCount} câu)`}
          </Link>
          <Link
            className={inactiveMode}
            href={`${examUrl}?mode=group&part=${part?.partNumber ?? initialPart + 1}`}
            onClick={flushDraftAndPause}
          >
            <ListChecks className="size-3.5" />
            {isEn ? "Practice by Question Type" : "Luyện theo dạng"}
          </Link>
          <span aria-current="page" className={`${modeClass} bg-sky-700 text-white`}>
            <Headphones className="size-3.5" />
            {isEn ? "Dictation" : "Nghe chép"}
          </span>
        </nav>

        {parts.length > 0 && !hasEmptyDictation && (
          <nav aria-label={isEn ? "Parts" : "Chọn Part"} className="flex flex-wrap gap-1.5">
            {parts.map((entry, i) => (
              <button
                type="button"
                key={entry.id}
                aria-pressed={i === index}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  i === index
                    ? "border-sky-700 bg-sky-700 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:border-sky-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:border-sky-500"
                }`}
                onClick={() => {
                  setEvidence(undefined);
                  setActiveCueId(undefined);
                  setIndex(i);
                }}
              >
                Part {entry.partNumber}
                {entry.questions.length > 0 &&
                  ` · ${entry.questions.length} ${isEn ? "blanks" : "ô trống"}`}
              </button>
            ))}
          </nav>
        )}

        {blankLocations.length > 0 && (
          <nav
            aria-label={isEn ? "Question numbers" : "Chuyển nhanh theo số câu"}
            className="flex flex-wrap gap-1"
          >
            {blankLocations.map(({ number, partIdx }) => {
              const result = results?.[number];
              const filled = Boolean(answers[number]?.trim());
              const cls = result
                ? result.correct
                  ? "border-emerald-600 bg-emerald-600 text-white"
                  : "border-red-500 bg-red-500 text-white"
                : filled
                  ? "border-emerald-600 bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"
                  : partIdx === index
                    ? "border-emerald-400 bg-white text-slate-800 dark:border-emerald-700 dark:bg-slate-950 dark:text-slate-100"
                    : "border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300";
              return (
                <button
                  key={number}
                  type="button"
                  onClick={() => jumpToBlank(partIdx, number, true)}
                  aria-label={isEn ? `Jump to question ${number}` : `Nghe câu ${number}`}
                  className={`flex h-8 min-w-8 items-center justify-center rounded-md border px-1.5 text-xs font-bold transition hover:border-emerald-600 ${cls}`}
                >
                  {number}
                </button>
              );
            })}
          </nav>
        )}

        {!hasEmptyDictation && (
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {isEn
              ? "Shortcuts: Tab / Enter = next blank · Shift+Enter = previous blank · Alt+R or Ctrl+Space = replay current line"
              : "Phím tắt: Tab / Enter = ô tiếp theo · Shift+Enter = ô trước · Alt+R hoặc Ctrl+Space = nghe lại câu đang gõ"}
          </p>
        )}
      </Card>

      {draftRestored && !hasEmptyDictation && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2 text-xs text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
        >
          <span>
            {isEn
              ? "Restored your latest saved dictation answers on this browser."
              : "Đã khôi phục tự động bài nghe chép gần nhất lưu trên trình duyệt này."}
          </span>
          <button
            type="button"
            className="font-semibold underline hover:no-underline"
            onClick={() => setDraftRestored(false)}
          >
            {isEn ? "Dismiss" : "Ẩn"}
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
        >
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0" aria-hidden />
            {error}
          </span>
          {needsReauth && (
            <Link
              href={`/auth?next=${encodeURIComponent(currentDictationPath)}`}
              data-exam-leave-allow="true"
              onClick={flushDraftAndPause}
              className="rounded-lg bg-red-700 px-3 py-1 text-xs font-semibold text-white hover:bg-red-800 dark:bg-red-600 dark:hover:bg-red-500"
            >
              {isEn ? "Sign in again" : "Đăng nhập lại"}
            </Link>
          )}
        </div>
      )}

      {results && checkedCount > 0 && (
        <div
          role="status"
          className={`flex flex-wrap items-center justify-between gap-2.5 rounded-xl border px-4 py-3 text-sm ${
            accuracyPct >= 80
              ? "border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-200"
              : accuracyPct >= 50
              ? "border-amber-200 bg-amber-50/70 text-amber-900 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-200"
              : "border-red-200 bg-red-50/70 text-red-900 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-200"
          }`}
        >
          <div className="space-y-0.5">
            <p className="font-bold">
              {isEn
                ? `Dictation score · ${score}/${checkedCount} checked (${accuracyPct}%) · ${score}/${total} total blanks`
                : `Điểm nghe chép · ${score}/${checkedCount} câu đã kiểm tra (${accuracyPct}%) · ${score}/${total} tổng số ô`}
            </p>
            {checkedCount < total && (
              <p className="text-xs opacity-85">
                {isEn
                  ? "Only blanks you filled in are graded. Fill in the remaining blanks and click Check again to verify them."
                  : "Chỉ các ô bạn đã điền mới được chấm. Hãy nghe điền tiếp các ô còn trống rồi bấm Kiểm tra lại để đối chiếu."}
              </p>
            )}
          </div>
          {wrongBlanks.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                const nextWrong =
                  wrongBlanks.find((item) => item.number > (focusedBlank ?? 0)) ??
                  wrongBlanks[0];
                if (nextWrong) {
                  jumpToBlank(nextWrong.partIdx, nextWrong.number, true);
                }
              }}
            >
              {isEn
                ? `Review wrong blanks (${wrongBlanks.length})`
                : `Nghe lại câu sai (${wrongBlanks.length})`}
            </Button>
          )}
        </div>
      )}

      {hasEmptyDictation ? (
        <Card className="space-y-4 border-slate-200 p-6 text-center dark:border-slate-800">
          <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-300">
            <Headphones className="size-6" aria-hidden />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {isEn
                ? "Dictation mode is not available for this test yet"
                : "Đề thi này chưa hỗ trợ chế độ Nghe chép"}
            </h2>
            <p className="mx-auto max-w-lg text-sm text-slate-600 dark:text-slate-300">
              {isEn
                ? "This Listening test does not have a timestamp-synced transcript with numbered blanks yet. You can still practice it in Full Test or Question Type mode."
                : "Đề Listening này chưa có transcript đồng bộ mốc thời gian theo từng câu. Bạn vẫn có thể luyện đề ở chế độ Thi đủ đề hoặc Luyện theo dạng."}
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Link href={examUrl}>
              <Button type="button">
                <CheckCircle2 className="size-4" aria-hidden />
                {isEn ? `Go to Full Test (${questionCount}Q)` : `Chuyển sang Thi đủ đề (${questionCount} câu)`}
              </Button>
            </Link>
            <Link href={`${examUrl}?mode=group&part=1`}>
              <Button type="button" variant="outline">
                <ListChecks className="size-4" aria-hidden />
                {isEn ? "Practice by Question Type" : "Luyện theo dạng"}
              </Button>
            </Link>
          </div>
        </Card>
      ) : (
        <>
          {total < questionCount && (
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {isEn
                ? `${total}/${questionCount} blanks have a matching transcript cue.`
                : `Đã đối chiếu được ${total}/${questionCount} ô với transcript.`}
            </p>
          )}
          {part && (
            <Card className="space-y-4 border-slate-200 p-4 sm:p-6 dark:border-slate-800">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Part {part.partNumber} · {part.title}
              </h2>
              {!part.cues.length && (
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  {isEn ? "This Part does not have a transcript yet." : "Part này chưa có transcript."}
                </p>
              )}
              <ol className="space-y-2">
                {part.cues.map((cue) => {
                  const isActiveCue = cue.id === activeCueId;
                  return (
                    <li
                      key={cue.id}
                      data-active-cue={isActiveCue ? "true" : undefined}
                      className={`scroll-mt-36 flex items-start gap-2 rounded-lg border px-2 py-1.5 transition ${
                        isActiveCue
                          ? "border-emerald-300 bg-emerald-50/60 dark:border-emerald-800 dark:bg-emerald-950/30"
                          : "border-slate-100 dark:border-slate-800"
                      }`}
                    >
                      <button
                        type="button"
                        tabIndex={-1}
                        className="mt-0.5 flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded-md text-emerald-700 hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-950"
                        onClick={() => replayLine(cue)}
                        aria-label={isEn ? "Play this line" : "Nghe lại câu này"}
                        title={isEn ? "Play this line" : "Nghe lại câu này"}
                      >
                        <Volume2 className="size-4" aria-hidden />
                      </button>
                      <p className="min-w-0 flex-1 break-words text-sm leading-8 text-slate-800 dark:text-slate-100">
                        <strong className="me-2 text-xs uppercase text-slate-500 dark:text-slate-400">
                          {cue.speaker}
                        </strong>
                        {cue.segments.map((segment, i) => {
                          if ("text" in segment) return <span key={`${cue.id}-text-${i}`}>{segment.text}</span>;
                          const n = segment.blank;
                          const result = results?.[n];
                          const val = answers[n] ?? "";
                          const widthCh = Math.max(14, Math.min(52, val.length + 4));
                          const statusClass = result
                            ? result.correct
                              ? "border-emerald-600 bg-emerald-50/50 dark:border-emerald-500 dark:bg-emerald-950/30"
                              : "border-red-600 bg-red-50/50 dark:border-red-500 dark:bg-red-950/30"
                            : "border-slate-300 bg-white focus:border-emerald-600 dark:border-slate-600 dark:bg-slate-950 dark:focus:border-emerald-400";
                          return (
                            <span
                              key={`${cue.id}-blank-${n}`}
                              className="mx-1 inline-flex max-w-full flex-wrap items-center gap-1 align-middle"
                            >
                              <label
                                htmlFor={`dictation-${n}`}
                                onClick={() => replay(cue, part.blankPlayback?.[n] ?? cue, true)}
                                title={
                                  isEn
                                    ? `Play clip for blank ${n}`
                                    : `Bấm để nghe lại đoạn câu ${n}`
                                }
                                className="cursor-pointer rounded bg-slate-100 px-1.5 py-0.5 text-xs font-bold text-slate-700 hover:bg-emerald-100 hover:text-emerald-900 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-emerald-950 dark:hover:text-emerald-200"
                              >
                                {n}
                              </label>
                              <input
                                id={`dictation-${n}`}
                                aria-label={isEn ? `Answer ${n}` : `Đáp án câu ${n}`}
                                style={{ width: `${widthCh}ch` }}
                                className={`scroll-mt-36 h-8 min-w-[8.5rem] max-w-full rounded-md border px-2 text-base text-slate-900 outline-none sm:text-sm dark:text-white ${statusClass}`}
                                autoComplete="off"
                                autoCapitalize="off"
                                spellCheck={false}
                                maxLength={300}
                                disabled={busy}
                                value={val}
                                onFocus={() => setFocusedBlank(n)}
                                onKeyDown={(event) => handleInputKeyDown(event, n)}
                                onChange={(event) => {
                                  const nextVal = event.target.value;
                                  setAnswers((prev) => ({ ...prev, [n]: nextVal }));
                                  setConfirmReset(false);
                                  setResults((prev) => {
                                    if (!prev || !(n in prev)) return prev;
                                    const next = { ...prev };
                                    delete next[n];
                                    return Object.keys(next).length > 0 ? next : undefined;
                                  });
                                }}
                              />
                              {result && (
                                <span
                                  className={`break-words text-xs font-semibold ${
                                    result.correct
                                      ? "text-emerald-700 dark:text-emerald-300"
                                      : "text-red-700 dark:text-red-300"
                                  }`}
                                >
                                  {result.correct ? (isEn ? "Correct" : "Đúng") : result.expected}
                                </span>
                              )}
                            </span>
                          );
                        })}
                      </p>
                    </li>
                  );
                })}
              </ol>
            </Card>
          )}
        </>
      )}
      </div>
    </div>
  );
}
