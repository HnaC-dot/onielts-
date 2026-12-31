"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useLocale } from "next-intl";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cloud,
  FileText,
  Headphones,
  Languages,
  Lightbulb,
  Loader2,
  LogIn,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  RotateCcw,
  Settings,
  StickyNote,
  Volume2,
} from "lucide-react";
import {
  applyCambridgeHintWord,
  evaluateCambridgeDictationInput,
  readLocalCambridgeProgress,
  writeLocalCambridgeProgress,
  type CambridgeDictationCue,
  type CambridgeDictationMeta,
  type CambridgeDictationPart,
  type CambridgeDictationProgressData,
} from "@/lib/cambridge-dictation";
import {
  formatCueTimestamp,
  normalizeDictationWord,
  type DictationEvalResult,
} from "@/lib/youtube-dictation";
import { createMascotCheckReporter } from "@/lib/mascot-activity";
import { LISTENING_HUB, listeningHubHref } from "@/lib/public-navigation";
import { Card } from "../ui/card";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";

interface DictionaryLookupResult {
  word: string;
  phonetic: string;
  audioUrl: string | null;
}

const SPEED_OPTIONS = [0.5, 0.75, 0.9, 1, 1.15, 1.25] as const;
const SPEED_PREFS_KEY = "on-ielts:cam-dictation:speed";

export interface CambridgeDictationPlayerProps {
  testSlug: string;
  testTitleVi: string;
  testTitleEn: string;
  meta: CambridgeDictationMeta;
  parts: CambridgeDictationPart[];
  initialPartNumber: number;
  isAuthenticated: boolean;
  ownerId?: string | null;
}

function readSavedSpeed(): number {
  if (typeof window === "undefined") return 1;
  try {
    const raw = Number(window.localStorage.getItem(SPEED_PREFS_KEY));
    if ((SPEED_OPTIONS as readonly number[]).includes(raw)) return raw;
  } catch {
    // ignore
  }
  return 1;
}

function writeSavedSpeed(rate: number) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SPEED_PREFS_KEY, String(rate));
  } catch {
    // ignore
  }
}

export function CambridgeDictationPlayer({
  testSlug,
  testTitleVi,
  testTitleEn,
  meta,
  parts,
  initialPartNumber,
  isAuthenticated,
  ownerId,
}: CambridgeDictationPlayerProps) {
  const locale = useLocale();
  const isEn = locale === "en";
  const resolvedOwnerId = isAuthenticated
    ? ownerId?.trim() || null
    : ownerId?.trim() || "guest";

  const initialPart =
    parts.find((p) => p.partNumber === initialPartNumber) ?? parts[0];
  const [partNumber, setPartNumber] = useState<number>(
    initialPart?.partNumber ?? 1
  );

  const activePart = useMemo(
    () => parts.find((p) => p.partNumber === partNumber) ?? parts[0],
    [parts, partNumber]
  );

  const cues = useMemo(() => activePart?.cues ?? [], [activePart]);
  const sources = useMemo(() => {
    if (!activePart) return [];
    return Array.from(
      new Set([activePart.audioUrl, ...activePart.fallbackAudioUrls].filter(Boolean))
    );
  }, [activePart]);

  // Audio playback state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [sourceIndex, setSourceIndex] = useState(0);
  const [retryNonce, setRetryNonce] = useState(0);
  const [audioStatus, setAudioStatus] = useState<"loading" | "ready" | "error">(
    sources.length > 0 ? "loading" : "error"
  );
  const [buffering, setBuffering] = useState(false);
  const [playError, setPlayError] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentAudioTime, setCurrentAudioTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(
    activePart?.audioDuration ?? 0
  );
  const [speed, setSpeed] = useState<number>(1);
  const [autoReplay, setAutoReplay] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Navigation & progress state
  const [activeTab, setActiveTab] = useState<"dictation" | "transcript">(
    "dictation"
  );
  const [currentIndex, setCurrentIndex] = useState(0);
  const [completedIndices, setCompletedIndices] = useState<number[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [noteOpen, setNoteOpen] = useState(false);
  const [syncStatus, setSyncStatus] = useState<
    "idle" | "saving" | "saved" | "error"
  >("idle");

  // Input & grading state
  const [typed, setTyped] = useState("");
  const [evaluation, setEvaluation] = useState<DictationEvalResult | null>(null);
  const [showFullSentence, setShowFullSentence] = useState(false);
  const [reportCheck] = useState(createMascotCheckReporter);

  // Translation & IPA lookup state
  const [translation, setTranslation] = useState("");
  const [translating, setTranslating] = useState(false);
  const [translateError, setTranslateError] = useState("");
  const [showPronunciationWords, setShowPronunciationWords] = useState(false);
  const [activeWordInfo, setActiveWordInfo] =
    useState<DictionaryLookupResult | null>(null);
  const [lookingUpWord, setLookingUpWord] = useState<string | null>(null);

  // Refs for accurate audio clip control & safe concurrency
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const settingsContainerRef = useRef<HTMLDivElement | null>(null);
  const settingsTriggerRef = useRef<HTMLButtonElement | null>(null);
  const cuesRef = useRef<CambridgeDictationCue[]>(cues);
  const safeIndexRef = useRef(0);
  const speedRef = useRef(speed);
  const autoReplayRef = useRef(autoReplay);
  const segmentStartRef = useRef<number>(0);
  const segmentEndRef = useRef<number | null>(null);
  const seekingToClipRef = useRef(false);
  const pendingClipRef = useRef<{ start: number; end: number } | null>(null);
  const clipRafRef = useRef<number | null>(null);
  const pausedAtEndRef = useRef(false);
  const ctrlPressedAloneRef = useRef(false);

  const progressLoadedRef = useRef(false);
  const revisionRef = useRef<number | undefined>(undefined);
  const pendingSyncRef = useRef<CambridgeDictationProgressData | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const translationCacheRef = useRef<Map<string, string>>(new Map());
  const dictCacheRef = useRef<Map<string, DictionaryLookupResult>>(new Map());
  const dictAudioRef = useRef<HTMLAudioElement | null>(null);
  const translateAbortRef = useRef<AbortController | null>(null);
  const dictAbortRef = useRef<AbortController | null>(null);

  const safeIndex = cues.length > 0 ? Math.min(currentIndex, cues.length - 1) : 0;
  const currentCue = cues[safeIndex] ?? null;
  const completedSet = useMemo(
    () => new Set(completedIndices),
    [completedIndices]
  );
  const isExactMatch = Boolean(evaluation?.isExactMatch);
  const progressPct =
    cues.length > 0
      ? Math.min(100, Math.round((completedIndices.length / cues.length) * 100))
      : 0;

  // Restore saved playback speed after mount (hydration-safe)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const rafId = window.requestAnimationFrame(() => {
      const saved = readSavedSpeed();
      setSpeed(saved);
      speedRef.current = saved;
    });
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  useEffect(() => {
    cuesRef.current = cues;
  }, [cues]);

  useEffect(() => {
    safeIndexRef.current = safeIndex;
  }, [safeIndex]);

  useEffect(() => {
    autoReplayRef.current = autoReplay;
  }, [autoReplay]);

  useEffect(() => {
    speedRef.current = speed;
    if (audioRef.current) {
      audioRef.current.playbackRate = speed;
    }
  }, [speed]);

  const stopClipMonitor = useCallback(() => {
    if (clipRafRef.current !== null && typeof window !== "undefined") {
      window.cancelAnimationFrame(clipRafRef.current);
      clipRafRef.current = null;
    }
  }, []);

  const computeCueBounds = useCallback(
    (
      idx: number,
      list: CambridgeDictationCue[] = cuesRef.current
    ): { start: number; end: number } | null => {
      const cue = list[idx];
      if (!cue) return null;
      const prevCue = idx > 0 ? list[idx - 1] : null;
      const nextCue = list[idx + 1];

      const start =
        prevCue && prevCue.end < cue.start
          ? Math.max(prevCue.end + 0.02, cue.start - 0.06)
          : Math.max(0, cue.start);

      let end: number;
      if (nextCue && nextCue.start > start + 0.35) {
        if (nextCue.start > cue.end + 0.12) {
          end = Math.min(cue.end + 0.1, nextCue.start - 0.1);
        } else {
          end = Math.max(start + 0.35, nextCue.start - 0.04);
        }
      } else {
        end = Math.max(start + 0.4, cue.end + 0.12);
      }

      return { start, end };
    },
    []
  );

  const startClipMonitor = useCallback(() => {
    stopClipMonitor();
    if (typeof window === "undefined") return;

    const tick = () => {
      const el = audioRef.current;
      const endLimit = segmentEndRef.current;
      if (!el || el.paused || endLimit === null) {
        clipRafRef.current = null;
        return;
      }

      if (!el.seeking && !seekingToClipRef.current && el.currentTime >= endLimit) {
        if (autoReplayRef.current) {
          seekingToClipRef.current = true;
          el.currentTime = segmentStartRef.current;
          setCurrentAudioTime(segmentStartRef.current);
        } else {
          el.pause();
          pausedAtEndRef.current = true;
          clipRafRef.current = null;
          return;
        }
      }

      clipRafRef.current = window.requestAnimationFrame(tick);
    };

    clipRafRef.current = window.requestAnimationFrame(tick);
  }, [stopClipMonitor]);

  const playClipRange = useCallback(
    (bounds: { start: number; end: number }, fromUserGesture: boolean) => {
      const el = audioRef.current;
      if (!el) return;

      segmentStartRef.current = bounds.start;
      segmentEndRef.current = bounds.end;
      pausedAtEndRef.current = false;
      setPlayError(false);

      if (el.readyState >= 1 && Number.isFinite(el.duration) && el.duration > 0) {
        const clampedStart = Math.max(0, Math.min(bounds.start, Math.max(0, el.duration - 0.2)));
        const clampedEnd = Math.min(bounds.end, el.duration);
        segmentStartRef.current = clampedStart;
        segmentEndRef.current = clampedEnd;
        pendingClipRef.current = null;
        seekingToClipRef.current = true;
        el.playbackRate = speedRef.current;
        el.currentTime = clampedStart;
        setCurrentAudioTime(clampedStart);
        void el.play().catch((err) => {
          if (err?.name !== "AbortError") setPlayError(true);
        });
        startClipMonitor();
        return;
      }

      // Queue clip for onLoadedMetadata; invoke play() inside user gesture to unlock iOS Safari
      pendingClipRef.current = bounds;
      if (fromUserGesture) {
        el.preload = "auto";
        el.playbackRate = speedRef.current;
        void el.play().catch((err) => {
          if (err?.name !== "AbortError") setPlayError(true);
        });
      } else if (el.networkState !== el.NETWORK_LOADING) {
        el.preload = "metadata";
        el.load();
      }
    },
    [startClipMonitor]
  );

  const playSentenceAt = useCallback(
    (idx: number, fromUserGesture = true) => {
      const bounds = computeCueBounds(idx);
      if (!bounds) return;
      playClipRange(bounds, fromUserGesture);
    },
    [computeCueBounds, playClipRange]
  );

  const togglePlayPause = useCallback(() => {
    const el = audioRef.current;
    if (!el || !currentCue || audioStatus === "error") return;

    if (!el.paused) {
      el.pause();
      stopClipMonitor();
      return;
    }

    const bounds = computeCueBounds(safeIndex);
    if (!bounds) return;

    // If paused mid-sentence, resume cleanly; if at start/end or outside bounds, play from sentence start
    const inMidSentence =
      !pausedAtEndRef.current &&
      el.readyState >= 1 &&
      el.currentTime >= bounds.start - 0.15 &&
      el.currentTime < bounds.end - 0.15;

    if (inMidSentence) {
      segmentStartRef.current = bounds.start;
      segmentEndRef.current = bounds.end;
      el.playbackRate = speedRef.current;
      void el.play().catch((err) => {
        if (err?.name !== "AbortError") setPlayError(true);
      });
      startClipMonitor();
    } else {
      playClipRange(bounds, true);
    }
  }, [
    audioStatus,
    computeCueBounds,
    currentCue,
    playClipRange,
    safeIndex,
    startClipMonitor,
    stopClipMonitor,
  ]);

  // Pause & cleanup on unmount or audio source change
  useEffect(() => {
    const el = audioRef.current;
    return () => {
      stopClipMonitor();
      if (el) el.pause();
    };
  }, [partNumber, sourceIndex, retryNonce, stopClipMonitor]);

  // Cleanup translation / dictionary requests on unmount
  useEffect(() => {
    return () => {
      translateAbortRef.current?.abort();
      dictAbortRef.current?.abort();
      if (dictAudioRef.current) dictAudioRef.current.pause();
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  // Load saved progress whenever part changes
  useEffect(() => {
    let cancelled = false;
    progressLoadedRef.current = false;
    revisionRef.current = undefined;
    pendingSyncRef.current = null;

    const loadProgress = async () => {
      await Promise.resolve();
      if (cancelled) return;
      setSyncStatus("idle");

      const local = resolvedOwnerId
        ? readLocalCambridgeProgress(testSlug, partNumber, resolvedOwnerId)
        : null;

      setCurrentIndex(local?.currentIndex ?? 0);
      setCompletedIndices(local?.completedIndices ?? []);
      setNotes(local?.notes ?? {});
      setTyped("");
      setEvaluation(null);
      setShowFullSentence(false);
      setTranslation("");
      setTranslateError("");
      setActiveWordInfo(null);
      setShowPronunciationWords(false);
      setNoteOpen(Boolean(local?.notes?.[String(local.currentIndex ?? 0)]?.trim()));

      if (!isAuthenticated) {
        progressLoadedRef.current = true;
        return;
      }

      try {
        const res = await fetch(
          `/api/dictation/cambridge-progress?slug=${encodeURIComponent(
            testSlug
          )}&part=${partNumber}`
        );
        const data = res.ok
          ? ((await res.json()) as {
              ok?: boolean;
              progress?: CambridgeDictationProgressData | null;
            })
          : null;
        if (cancelled) return;

        if (data?.progress) {
          const remote = data.progress;
          revisionRef.current = remote.revision;
          const mergedCompleted = Array.from(
            new Set([
              ...(local?.completedIndices ?? []),
              ...remote.completedIndices,
            ])
          ).sort((a, b) => a - b);
          const mergedNotes = { ...(local?.notes ?? {}), ...remote.notes };
          const remoteNewer =
            !local ||
            Date.parse(remote.updatedAt) >= Date.parse(local.updatedAt);
          const nextIdx = remoteNewer ? remote.currentIndex : local.currentIndex;

          setCurrentIndex(nextIdx);
          setCompletedIndices(mergedCompleted);
          setNotes(mergedNotes);
          setNoteOpen(Boolean(mergedNotes[String(nextIdx)]?.trim()));
        } else if (local) {
          revisionRef.current = local.revision;
        }
      } catch {
        // Keep local progress on transient network error
      } finally {
        if (!cancelled) progressLoadedRef.current = true;
      }
    };

    void loadProgress();
    return () => {
      cancelled = true;
    };
  }, [testSlug, partNumber, isAuthenticated, resolvedOwnerId]);

  // Persist progress (localStorage immediately + debounced cloud sync for signed-in users)
  useEffect(() => {
    if (!progressLoadedRef.current || cues.length === 0) return;

    const payload: CambridgeDictationProgressData = {
      testSlug,
      partNumber,
      currentIndex: safeIndex,
      completedIndices,
      notes,
      updatedAt: new Date().toISOString(),
    };

    if (resolvedOwnerId) {
      writeLocalCambridgeProgress(payload, resolvedOwnerId);
    }

    if (!isAuthenticated) return;

    const sendSync = (syncPayload: CambridgeDictationProgressData) => {
      pendingSyncRef.current = syncPayload;
      setSyncStatus("saving");
      fetch("/api/dictation/cambridge-progress", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...syncPayload,
          baseRevision: revisionRef.current,
        }),
      })
        .then(async (res) => {
          if (!res.ok) {
            setSyncStatus("error");
            return;
          }
          const body = (await res.json().catch(() => null)) as {
            tablePending?: boolean;
            progress?: CambridgeDictationProgressData;
          } | null;
          if (body?.progress?.revision !== undefined) {
            revisionRef.current = body.progress.revision;
          }
          pendingSyncRef.current = null;
          setSyncStatus(body?.tablePending ? "idle" : "saved");
        })
        .catch(() => setSyncStatus("error"));
    };

    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    pendingSyncRef.current = payload;
    saveTimerRef.current = setTimeout(() => sendSync(payload), 3000);

    const onOnline = () => {
      if (pendingSyncRef.current) sendSync(pendingSyncRef.current);
    };
    const onPageHide = () => {
      const pending = pendingSyncRef.current;
      if (!pending || !isAuthenticated) return;
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      pendingSyncRef.current = null;
      try {
        void fetch("/api/dictation/cambridge-progress", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...pending,
            baseRevision: revisionRef.current,
          }),
          keepalive: true,
        });
      } catch {
        // ignore pagehide flush errors
      }
    };

    window.addEventListener("online", onOnline);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [
    testSlug,
    partNumber,
    safeIndex,
    completedIndices,
    notes,
    cues.length,
    isAuthenticated,
    resolvedOwnerId,
  ]);

  // Switch Part smoothly without full page reload
  const handleSwitchPart = useCallback(
    (nextPartNum: number) => {
      if (nextPartNum === partNumber) return;
      if (!parts.some((p) => p.partNumber === nextPartNum)) return;

      // Flush pending sync for current part before switching
      if (pendingSyncRef.current && isAuthenticated) {
        const snap = pendingSyncRef.current;
        pendingSyncRef.current = null;
        if (saveTimerRef.current) {
          clearTimeout(saveTimerRef.current);
          saveTimerRef.current = null;
        }
        void fetch("/api/dictation/cambridge-progress", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...snap, baseRevision: revisionRef.current }),
        }).catch(() => {});
      }

      if (audioRef.current) audioRef.current.pause();
      stopClipMonitor();
      translateAbortRef.current?.abort();
      dictAbortRef.current?.abort();
      pendingClipRef.current = null;
      segmentEndRef.current = null;
      pausedAtEndRef.current = false;

      const targetPart = parts.find((p) => p.partNumber === nextPartNum);
      setIsPlaying(false);
      setBuffering(false);
      setPlayError(false);
      setSourceIndex(0);
      setRetryNonce(0);
      setAudioStatus(targetPart?.audioUrl ? "loading" : "error");
      setCurrentAudioTime(0);
      setAudioDuration(targetPart?.audioDuration ?? 0);
      setPartNumber(nextPartNum);

      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.set("part", String(nextPartNum));
        window.history.replaceState(null, "", url.pathname + url.search);
      }
    },
    [isAuthenticated, partNumber, parts, stopClipMonitor]
  );

  const goToSentence = useCallback(
    (nextIdx: number, autoPlay = true) => {
      if (cues.length === 0) return;
      const clamped = Math.max(0, Math.min(cues.length - 1, nextIdx));
      translateAbortRef.current?.abort();
      dictAbortRef.current?.abort();
      safeIndexRef.current = clamped;
      pausedAtEndRef.current = false;
      setCurrentIndex(clamped);
      setTyped("");
      setEvaluation(null);
      setShowFullSentence(false);
      setTranslation("");
      setTranslateError("");
      setActiveWordInfo(null);
      setShowPronunciationWords(false);
      setNoteOpen(Boolean(notes[String(clamped)]?.trim()));

      if (autoPlay) {
        playSentenceAt(clamped, true);
      } else {
        const bounds = computeCueBounds(clamped);
        if (bounds) {
          segmentStartRef.current = bounds.start;
          segmentEndRef.current = bounds.end;
        }
      }
      setTimeout(() => textareaRef.current?.focus(), 60);
    },
    [computeCueBounds, cues.length, notes, playSentenceAt]
  );

  const handleCheck = useCallback(() => {
    if (!currentCue) return;
    const res = evaluateCambridgeDictationInput(currentCue.text, typed);
    setEvaluation(res);
    if (typed.trim()) reportCheck(currentCue, res.isExactMatch);
    if (res.isExactMatch) {
      setCompletedIndices((prev) =>
        prev.includes(safeIndex) ? prev : [...prev, safeIndex].sort((a, b) => a - b)
      );
      setShowPronunciationWords(true);
    }
  }, [currentCue, reportCheck, safeIndex, typed]);

  const handleHint = useCallback(() => {
    if (!currentCue) return;
    const { nextInput } = applyCambridgeHintWord(currentCue.text, typed);
    setTyped(nextInput);
    const res = evaluateCambridgeDictationInput(currentCue.text, nextInput);
    setEvaluation(res);
    if (res.isExactMatch) {
      setCompletedIndices((prev) =>
        prev.includes(safeIndex) ? prev : [...prev, safeIndex].sort((a, b) => a - b)
      );
      setShowPronunciationWords(true);
    }
    textareaRef.current?.focus();
  }, [currentCue, safeIndex, typed]);

  const handleTranslate = useCallback(async () => {
    if (!currentCue) return;
    const cached = translationCacheRef.current.get(currentCue.text);
    if (cached) {
      setTranslation(cached);
      setTranslateError("");
      return;
    }

    translateAbortRef.current?.abort();
    const controller = new AbortController();
    translateAbortRef.current = controller;

    setTranslating(true);
    setTranslateError("");
    try {
      const res = await fetch("/api/dictation/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: currentCue.text, sl: "en", tl: "vi" }),
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      const data = (await res.json()) as {
        ok?: boolean;
        translatedText?: string;
        error?: string;
      };
      if (controller.signal.aborted) return;
      if (res.ok && data.translatedText) {
        translationCacheRef.current.set(currentCue.text, data.translatedText);
        setTranslation(data.translatedText);
      } else {
        setTranslateError(
          data.error ||
            (isEn
              ? "Could not translate this sentence right now."
              : "Không thể dịch câu này lúc này.")
        );
      }
    } catch (err) {
      if (
        controller.signal.aborted ||
        (err instanceof DOMException && err.name === "AbortError")
      ) {
        return;
      }
      setTranslateError(
        isEn
          ? "Could not reach translation service."
          : "Lỗi kết nối dịch vụ dịch thuật."
      );
    } finally {
      if (translateAbortRef.current === controller) {
        setTranslating(false);
      }
    }
  }, [currentCue, isEn]);

  const speakFallback = useCallback((word: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(word);
      utter.lang = "en-GB";
      utter.rate = 0.9;
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore
    }
  }, []);

  const handleLookupWord = useCallback(
    async (rawWord: string) => {
      const clean = normalizeDictationWord(rawWord).replace(/^'+|'+$/g, "");
      if (!clean) return;

      const playResult = (info: DictionaryLookupResult) => {
        setActiveWordInfo(info);
        if (info.audioUrl) {
          try {
            if (dictAudioRef.current) dictAudioRef.current.pause();
            const audio = new Audio(info.audioUrl);
            dictAudioRef.current = audio;
            void audio.play().catch(() => speakFallback(clean));
            return;
          } catch {
            // fallback to speechSynthesis
          }
        }
        speakFallback(clean);
      };

      const cached = dictCacheRef.current.get(clean);
      if (cached) {
        playResult(cached);
        return;
      }

      dictAbortRef.current?.abort();
      const controller = new AbortController();
      dictAbortRef.current = controller;

      setLookingUpWord(clean);
      try {
        const res = await fetch(
          `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(
            clean
          )}`,
          { signal: controller.signal }
        );
        if (controller.signal.aborted) return;
        if (!res.ok) {
          const fallbackInfo: DictionaryLookupResult = {
            word: clean,
            phonetic: "",
            audioUrl: null,
          };
          dictCacheRef.current.set(clean, fallbackInfo);
          playResult(fallbackInfo);
          return;
        }
        const entries = (await res.json()) as Array<{
          phonetic?: string;
          phonetics?: Array<{ text?: string; audio?: string }>;
        }>;
        if (controller.signal.aborted) return;
        const first = entries[0];
        const phonetic =
          first?.phonetic?.trim() ||
          first?.phonetics?.find((p) => p.text?.trim())?.text?.trim() ||
          "";
        const audioUrl =
          first?.phonetics?.find((p) => p.audio?.trim())?.audio?.trim() || null;

        const info: DictionaryLookupResult = { word: clean, phonetic, audioUrl };
        dictCacheRef.current.set(clean, info);
        playResult(info);
      } catch (err) {
        if (
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === "AbortError")
        ) {
          return;
        }
        playResult({ word: clean, phonetic: "", audioUrl: null });
      } finally {
        if (dictAbortRef.current === controller) setLookingUpWord(null);
      }
    },
    [speakFallback]
  );

  // Keyboard shortcuts: solo Ctrl tap or Alt+R -> replay current sentence
  useEffect(() => {
    if (activeTab !== "dictation" || !currentCue) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Control") {
        ctrlPressedAloneRef.current = true;
      } else if (ctrlPressedAloneRef.current) {
        ctrlPressedAloneRef.current = false;
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === "r") {
        e.preventDefault();
        playSentenceAt(safeIndexRef.current, true);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "Control" && ctrlPressedAloneRef.current) {
        ctrlPressedAloneRef.current = false;
        playSentenceAt(safeIndexRef.current, true);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [activeTab, currentCue, playSentenceAt]);

  // Close settings popover on outside click / Escape
  useEffect(() => {
    if (!settingsOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (
        settingsContainerRef.current &&
        target &&
        !settingsContainerRef.current.contains(target)
      ) {
        setSettingsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setSettingsOpen(false);
        settingsTriggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [settingsOpen]);

  const handleSpeedSelect = (nextRate: number) => {
    setSpeed(nextRate);
    writeSavedSpeed(nextRate);
  };

  const handleRetryAudio = () => {
    setSourceIndex(0);
    setAudioStatus("loading");
    setPlayError(false);
    setRetryNonce((n) => n + 1);
  };

  const currentSrc = sources[sourceIndex] ?? "";
  const displayTitle = isEn ? testTitleEn || testTitleVi : testTitleVi || testTitleEn;
  const knownIssue = isEn
    ? activePart?.knownAudioIssueEn
    : activePart?.knownAudioIssueVi;

  const clickableWords = useMemo(() => {
    if (!currentCue) return [];
    return currentCue.text.split(/\s+/).filter(Boolean);
  }, [currentCue]);

  if (!activePart || cues.length === 0) {
    return (
      <Card className="p-8 text-center space-y-3">
        <Headphones className="mx-auto h-8 w-8 text-slate-400" />
        <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
          {isEn
            ? "Transcript cues are not available for this Cambridge test yet."
            : "Đề Cambridge này chưa có transcript đồng bộ theo câu."}
        </p>
        <Link
          href={listeningHubHref("cambridge")}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
        >
          <ArrowLeft className="h-4 w-4" />
          {isEn ? "Back to Cambridge Dictation" : "Quay lại kho Cambridge 10–21"}
        </Link>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      {/* Hidden/controlled HTML5 Audio element pointing to Cloudflare R2 */}
      <audio
        key={`${partNumber}-${sourceIndex}-${retryNonce}`}
        ref={audioRef}
        src={currentSrc}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const el = e.currentTarget;
          if (Number.isFinite(el.duration) && el.duration > 0) {
            setAudioDuration(el.duration);
          }
          el.playbackRate = speedRef.current;
          setAudioStatus("ready");
          setBuffering(false);

          if (pendingClipRef.current) {
            const clip = pendingClipRef.current;
            pendingClipRef.current = null;
            const clampedStart = Math.max(
              0,
              Math.min(clip.start, Math.max(0, el.duration - 0.2))
            );
            const clampedEnd = Math.min(clip.end, el.duration);
            segmentStartRef.current = clampedStart;
            segmentEndRef.current = clampedEnd;
            seekingToClipRef.current = true;
            el.currentTime = clampedStart;
            setCurrentAudioTime(clampedStart);
            void el.play().catch((err) => {
              if (err?.name !== "AbortError") setPlayError(true);
            });
            startClipMonitor();
          }
        }}
        onSeeked={() => {
          seekingToClipRef.current = false;
        }}
        onPlay={() => {
          setIsPlaying(true);
          setPlayError(false);
          startClipMonitor();
        }}
        onPause={() => {
          setIsPlaying(false);
          stopClipMonitor();
        }}
        onWaiting={() => setBuffering(true)}
        onPlaying={() => setBuffering(false)}
        onCanPlay={() => {
          setBuffering(false);
          setAudioStatus("ready");
        }}
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          setCurrentAudioTime(el.currentTime);
          const endLimit = segmentEndRef.current;
          if (
            !el.seeking &&
            !seekingToClipRef.current &&
            endLimit !== null &&
            el.currentTime >= endLimit
          ) {
            if (autoReplayRef.current) {
              seekingToClipRef.current = true;
              el.currentTime = segmentStartRef.current;
            } else {
              el.pause();
              pausedAtEndRef.current = true;
            }
          }
        }}
        onEnded={() => {
          setIsPlaying(false);
          pausedAtEndRef.current = true;
          stopClipMonitor();
        }}
        onError={() => {
          setBuffering(false);
          if (sourceIndex + 1 < sources.length) {
            setSourceIndex((s) => s + 1);
            setAudioStatus("loading");
          } else {
            setAudioStatus("error");
            setIsPlaying(false);
          }
        }}
      />

      {/* Top Navigation & Part Switcher Bar */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={listeningHubHref("cambridge")}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              {isEn ? "All Cambridge 10–21" : "Kho Cambridge 10–21"}
            </Link>
            <Badge className="border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300">
              {meta.bookLabel} · {meta.testLabel}
            </Badge>
            <Badge variant="secondary">
              {isEn ? "100% Free" : "Miễn phí"}
            </Badge>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isAuthenticated && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                <Cloud className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                {syncStatus === "saving"
                  ? isEn
                    ? "Syncing..."
                    : "Đang lưu..."
                  : syncStatus === "error"
                  ? isEn
                    ? "Saved locally"
                    : "Lưu tạm máy"
                  : isEn
                  ? "Synced"
                  : "Đã đồng bộ"}
              </span>
            )}
            <Link
              href={`/tests/${encodeURIComponent(testSlug)}`}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-800 transition hover:bg-sky-100 dark:border-sky-800/70 dark:bg-sky-950/50 dark:text-sky-300 dark:hover:bg-sky-950"
            >
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              {isEn ? "Take full Listening test" : "Làm đề thi 40 câu"}
            </Link>
          </div>
        </div>

        {/* Title & Part Tabs */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="ht-tests-h1 text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
              {displayTitle} — Part {activePart.partNumber}
            </h1>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              {activePart.title} · {cues.length}{" "}
              {isEn ? "sentences" : "câu"} ·{" "}
              {isEn
                ? "Press Ctrl or Alt+R to replay, Enter to check & advance."
                : "Nhấn Ctrl hoặc Alt+R để nghe lại câu, Enter để kiểm tra và chuyển câu."}
            </p>
          </div>

          <div
            role="tablist"
            aria-label={isEn ? "Listening parts" : "Chọn Part luyện nghe"}
            className="flex flex-wrap items-center gap-1.5"
          >
            {parts.map((p) => {
              const active = p.partNumber === activePart.partNumber;
              return (
                <button
                  key={p.partNumber}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleSwitchPart(p.partNumber)}
                  className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold transition cursor-pointer ${
                    active
                      ? "bg-emerald-700 text-white shadow-sm"
                      : "border border-slate-200 bg-white text-slate-700 hover:border-emerald-400 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-emerald-600"
                  }`}
                >
                  <span>Part {p.partNumber}</span>
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[10px] tabular-nums ${
                      active
                        ? "bg-emerald-800/80 text-emerald-100"
                        : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                    }`}
                  >
                    {p.cues.length}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Guest banner (non-blocking — 100% free) */}
        {!isAuthenticated && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
            <span>
              {isEn
                ? "Free access — progress is saved in this browser. Sign in if you want to sync across devices."
                : "Miễn phí hoàn toàn — tiến độ đang lưu trên trình duyệt này. Đăng nhập nếu muốn đồng bộ sang thiết bị khác."}
            </span>
            <Link
              href={`/auth?next=${encodeURIComponent(
                `${LISTENING_HUB}/cambridge/${testSlug}?part=${activePart.partNumber}`
              )}`}
              rel="nofollow"
              prefetch={false}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-700"
            >
              <LogIn className="h-3 w-3" aria-hidden="true" />
              {isEn ? "Sign in" : "Đăng nhập đồng bộ"}
            </Link>
          </div>
        )}

        {knownIssue && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>{knownIssue}</span>
          </div>
        )}
      </div>

      {/* Main 2-Column Studio */}
      <div className="grid items-start gap-6 lg:grid-cols-12">
        {/* LEFT COLUMN: Audio Deck & Progress */}
        <div className="space-y-4 lg:col-span-5 lg:sticky lg:top-20">
          <Card className="overflow-hidden border-slate-200 dark:border-slate-800">
            <div className="bg-gradient-to-br from-emerald-950 via-slate-900 to-slate-950 p-5 text-white">
              <div className="flex items-center justify-between gap-2 text-xs text-emerald-300">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <Headphones className="h-4 w-4" aria-hidden="true" />
                  {meta.bookLabel} · {meta.testLabel} · Part {activePart.partNumber}
                </span>
                <span className="rounded-md bg-white/10 px-2 py-0.5 font-mono text-[11px] font-bold text-white tabular-nums">
                  {speed}x
                </span>
              </div>

              <p className="mt-2 line-clamp-2 text-sm font-semibold text-white/95">
                {activePart.title}
              </p>

              {/* Sentence playback progress bar */}
              <div className="mt-4 space-y-1.5">
                <div className="flex items-center justify-between font-mono text-[11px] text-slate-300 tabular-nums">
                  <span>
                    {currentCue
                      ? `${formatCueTimestamp(currentCue.start)} – ${formatCueTimestamp(
                          currentCue.end
                        )}`
                      : "0:00"}
                  </span>
                  <span>
                    {formatCueTimestamp(currentAudioTime)} /{" "}
                    {formatCueTimestamp(audioDuration)}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full rounded-full bg-emerald-400 transition-all duration-150"
                    style={{
                      width: `${
                        audioDuration > 0
                          ? Math.min(100, (currentAudioTime / audioDuration) * 100)
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>

              {/* Primary Play Controls */}
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={audioStatus === "error" || !currentCue}
                  onClick={togglePlayPause}
                  className="min-h-10 bg-emerald-500 text-slate-950 hover:bg-emerald-400 font-bold"
                >
                  {buffering ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : isPlaying ? (
                    <Pause className="h-4 w-4" />
                  ) : (
                    <Play className="h-4 w-4" />
                  )}
                  {isPlaying
                    ? isEn
                      ? "Pause"
                      : "Tạm dừng"
                    : isEn
                    ? "Play sentence"
                    : "Phát câu này"}
                </Button>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={audioStatus === "error" || !currentCue}
                  onClick={() => playSentenceAt(safeIndex, true)}
                  className="min-h-10 border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {isEn ? "Replay" : "Nghe lại"}
                </Button>

                <button
                  type="button"
                  onClick={() => setAutoReplay((v) => !v)}
                  aria-pressed={autoReplay}
                  className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition cursor-pointer ${
                    autoReplay
                      ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                      : "border-white/20 bg-white/5 text-slate-200 hover:bg-white/10"
                  }`}
                >
                  <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
                  {isEn ? "Loop" : "Lặp câu"}
                </button>
              </div>

              {playError && (
                <p className="mt-2.5 text-xs text-amber-300">
                  {isEn
                    ? "Browser blocked autoplay. Click 'Play sentence' to start."
                    : "Trình duyệt tạm chặn tự phát âm thanh. Hãy bấm 'Phát câu này'."}
                </p>
              )}

              {audioStatus === "error" && (
                <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-red-950/60 px-3 py-2 text-xs text-red-200">
                  <span>
                    {isEn
                      ? "Failed to load audio. Check your connection."
                      : "Không tải được file audio. Kiểm tra mạng và thử lại."}
                  </span>
                  <button
                    type="button"
                    onClick={handleRetryAudio}
                    className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1 font-bold text-white hover:bg-red-500 cursor-pointer"
                  >
                    <RefreshCw className="h-3 w-3" />
                    {isEn ? "Retry" : "Thử lại"}
                  </button>
                </div>
              )}
            </div>

            {/* Speed Selector Row */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/80 px-4 py-3 text-xs dark:border-slate-800 dark:bg-slate-900/60">
              <span className="font-semibold text-slate-600 dark:text-slate-400">
                {isEn ? "Speed" : "Tốc độ"}
              </span>
              <div className="flex flex-wrap items-center gap-1">
                {SPEED_OPTIONS.map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => handleSpeedSelect(rate)}
                    className={`rounded-lg px-2 py-1 font-mono text-[11px] font-bold transition cursor-pointer ${
                      speed === rate
                        ? "bg-emerald-700 text-white"
                        : "bg-white text-slate-700 border border-slate-200 hover:border-emerald-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
                    }`}
                  >
                    {rate}x
                  </button>
                ))}
              </div>
            </div>
          </Card>

          {/* Progress Card */}
          <Card className="p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                {isEn
                  ? `Part ${activePart.partNumber} Progress`
                  : `Tiến độ Part ${activePart.partNumber}`}
              </span>
              <span className="font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                {completedIndices.length}/{cues.length} ({progressPct}%)
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {/* Compact sentence jumper dots */}
            <div className="pt-1 flex flex-wrap gap-1 max-h-28 overflow-y-auto">
              {cues.map((cue) => {
                const isCurrent = cue.index === safeIndex;
                const isDone = completedSet.has(cue.index);
                return (
                  <button
                    key={cue.id}
                    type="button"
                    onClick={() => {
                      setActiveTab("dictation");
                      goToSentence(cue.index, true);
                    }}
                    title={`${isEn ? "Sentence" : "Câu"} ${cue.index + 1}`}
                    className={`h-6 min-w-[26px] rounded-md px-1 text-[10px] font-bold tabular-nums transition cursor-pointer ${
                      isCurrent
                        ? "bg-emerald-700 text-white ring-2 ring-emerald-400/50"
                        : isDone
                        ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400"
                    }`}
                  >
                    {cue.index + 1}
                  </button>
                );
              })}
            </div>
          </Card>
        </div>

        {/* RIGHT COLUMN: Dictation Workspace / Full Transcript */}
        <div className="space-y-4 lg:col-span-7">
          {/* Workspace Mode Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setActiveTab("dictation")}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold transition cursor-pointer ${
                  activeTab === "dictation"
                    ? "bg-emerald-700 text-white"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
                }`}
              >
                <Headphones className="h-3.5 w-3.5" />
                {isEn ? "Dictation" : "Chép từng câu"}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("transcript")}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold transition cursor-pointer ${
                  activeTab === "transcript"
                    ? "bg-emerald-700 text-white"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                {isEn
                  ? `Transcript (${cues.length})`
                  : `Toàn bộ Transcript (${cues.length})`}
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={safeIndex <= 0}
                onClick={() => goToSentence(safeIndex - 1)}
                aria-label={isEn ? "Previous sentence" : "Câu trước"}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="min-w-[76px] text-center text-xs font-bold tabular-nums text-slate-800 dark:text-slate-100">
                {safeIndex + 1} / {cues.length}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={safeIndex >= cues.length - 1}
                onClick={() => goToSentence(safeIndex + 1)}
                aria-label={isEn ? "Next sentence" : "Câu tiếp theo"}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {activeTab === "transcript" ? (
            <Card className="p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  {isEn
                    ? `Full Transcript — Part ${activePart.partNumber}`
                    : `Toàn bộ bản chép lời — Part ${activePart.partNumber}`}
                </h2>
                <span className="text-[11px] text-slate-500">
                  {isEn
                    ? "Click any sentence to listen"
                    : "Bấm vào câu bất kỳ để nghe đoạn đó"}
                </span>
              </div>

              <div className="max-h-[580px] space-y-2 overflow-y-auto pr-1">
                {cues.map((cue) => {
                  const isCurrent = cue.index === safeIndex;
                  const isDone = completedSet.has(cue.index);
                  const hasNote = Boolean(notes[String(cue.index)]?.trim());
                  return (
                    <button
                      key={cue.id}
                      type="button"
                      onClick={() => {
                        safeIndexRef.current = cue.index;
                        setCurrentIndex(cue.index);
                        playSentenceAt(cue.index, true);
                      }}
                      className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition cursor-pointer ${
                        isCurrent
                          ? "border-emerald-500 bg-emerald-50/70 dark:border-emerald-700 dark:bg-emerald-950/40"
                          : "border-slate-200 bg-white hover:border-emerald-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900/60 dark:hover:border-slate-700"
                      }`}
                    >
                      <span className="mt-0.5 inline-flex shrink-0 items-center rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-700 dark:bg-slate-800 dark:text-emerald-400">
                        {formatCueTimestamp(cue.start)}
                      </span>
                      <div className="min-w-0 flex-1 space-y-1">
                        {cue.speaker && (
                          <span className="inline-block rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-sky-700 dark:bg-sky-950/70 dark:text-sky-300">
                            {cue.speaker}
                          </span>
                        )}
                        <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-100">
                          {cue.text}
                        </p>
                        {hasNote && (
                          <p className="text-[11px] text-amber-700 dark:text-amber-300">
                            📝 {notes[String(cue.index)]}
                          </p>
                        )}
                      </div>
                      {isDone && (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                      )}
                    </button>
                  );
                })}
              </div>
            </Card>
          ) : (
            currentCue && (
              <Card className="p-5 sm:p-6 space-y-4">
                {/* Cue Metadata Row: Speaker badge, Long-sentence notice, Settings */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                      {isEn
                        ? `Sentence ${safeIndex + 1}`
                        : `Câu ${safeIndex + 1}`}
                    </span>
                    {currentCue.speaker && (
                      <Badge className="border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/70 dark:bg-sky-950/60 dark:text-sky-300">
                        {currentCue.speaker}
                      </Badge>
                    )}
                    {currentCue.isLong && (
                      <Badge variant="amber">
                        {isEn
                          ? `Long · ${currentCue.wordCount} words`
                          : `Câu dài · ${currentCue.wordCount} từ`}
                      </Badge>
                    )}
                    {completedSet.has(safeIndex) && (
                      <Badge variant="default">
                        <Check className="mr-0.5 h-3 w-3" />
                        {isEn ? "Done" : "Đã xong"}
                      </Badge>
                    )}
                  </div>

                  <div ref={settingsContainerRef} className="relative">
                    <Button
                      ref={settingsTriggerRef}
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setSettingsOpen((v) => !v)}
                      aria-expanded={settingsOpen}
                      aria-label={isEn ? "Playback settings" : "Cài đặt phát"}
                    >
                      <Settings className="h-3.5 w-3.5" />
                    </Button>
                    {settingsOpen && (
                      <div className="absolute right-0 top-full z-20 mt-2 w-56 rounded-xl border border-slate-200 bg-white p-3 shadow-lg dark:border-slate-700 dark:bg-slate-900 space-y-2.5 text-xs">
                        <label className="flex items-center justify-between gap-2 cursor-pointer">
                          <span className="font-medium text-slate-700 dark:text-slate-200">
                            {isEn ? "Auto-loop sentence" : "Tự động lặp câu"}
                          </span>
                          <input
                            type="checkbox"
                            checked={autoReplay}
                            onChange={(e) => setAutoReplay(e.target.checked)}
                            className="h-4 w-4 accent-emerald-600"
                          />
                        </label>
                        <p className="border-t border-slate-100 pt-2 text-[11px] leading-relaxed text-slate-500 dark:border-slate-800 dark:text-slate-400">
                          {isEn
                            ? "Shortcuts: Solo Ctrl or Alt+R to replay. Enter to check / next sentence."
                            : "Phím tắt: Nhấn đơn Ctrl hoặc Alt+R để nghe lại. Enter để kiểm tra / qua câu kế."}
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Dictation Input Area */}
                <div className="space-y-2">
                  <textarea
                    ref={textareaRef}
                    rows={currentCue.isLong ? 4 : 3}
                    value={typed}
                    onChange={(e) => {
                      setTyped(e.target.value);
                      if (evaluation) setEvaluation(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        if (isExactMatch && safeIndex < cues.length - 1) {
                          goToSentence(safeIndex + 1, true);
                        } else {
                          handleCheck();
                        }
                      }
                    }}
                    placeholder={
                      isEn
                        ? "Type what you hear... (Press Ctrl / Alt+R to replay, Enter to check)"
                        : "Gõ lại chính xác những gì bạn nghe được... (Nhấn Ctrl / Alt+R để nghe lại, Enter để kiểm tra)"
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white p-3.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        onClick={handleCheck}
                        disabled={!typed.trim()}
                      >
                        <Check className="h-4 w-4" />
                        {isEn ? "Check" : "Kiểm tra"}
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={handleHint}
                      >
                        <Lightbulb className="h-3.5 w-3.5 text-amber-500" />
                        {isEn ? "Hint word" : "Gợi ý 1 từ"}
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setShowFullSentence((v) => !v);
                          if (!showFullSentence) setShowPronunciationWords(true);
                        }}
                      >
                        {showFullSentence
                          ? isEn
                            ? "Hide answer"
                            : "Ẩn đáp án"
                          : isEn
                          ? "Show answer"
                          : "Hiện đáp án"}
                      </Button>
                    </div>

                    {isExactMatch && safeIndex < cues.length - 1 && (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => goToSentence(safeIndex + 1, true)}
                        className="bg-emerald-700 hover:bg-emerald-800 text-white"
                      >
                        {isEn ? "Next sentence" : "Câu tiếp theo"}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>

                {/* Word-by-word Diff Feedback */}
                {evaluation && (
                  <div
                    className={`rounded-xl border p-4 space-y-2.5 ${
                      evaluation.isExactMatch
                        ? "border-emerald-200 bg-emerald-50/70 dark:border-emerald-800/70 dark:bg-emerald-950/40"
                        : "border-slate-200 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-900/60"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span
                        className={`font-bold ${
                          evaluation.isExactMatch
                            ? "text-emerald-700 dark:text-emerald-300"
                            : "text-slate-800 dark:text-slate-200"
                        }`}
                      >
                        {evaluation.isExactMatch
                          ? isEn
                            ? "Exact match! Press Enter for next sentence."
                            : "Chính xác 100%! Nhấn Enter để sang câu tiếp theo."
                          : isEn
                          ? `Accuracy: ${evaluation.accuracyPercent}% (${evaluation.correctCount}/${evaluation.totalExpected} words)`
                          : `Độ chính xác: ${evaluation.accuracyPercent}% (${evaluation.correctCount}/${evaluation.totalExpected} từ)`}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {isEn
                          ? "UK/US spelling & contractions accepted"
                          : "Chấp nhận Anh–Mỹ & dạng viết tắt"}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5 text-sm leading-relaxed">
                      {evaluation.tokens.map((tok, i) => {
                        if (tok.status === "correct") {
                          return (
                            <span
                              key={i}
                              className="rounded-md bg-emerald-100 px-1.5 py-0.5 font-medium text-emerald-900 dark:bg-emerald-900/60 dark:text-emerald-200"
                            >
                              {tok.word}
                            </span>
                          );
                        }
                        if (tok.status === "missing") {
                          return (
                            <span
                              key={i}
                              className="rounded-md border border-dashed border-amber-400 bg-amber-50 px-1.5 py-0.5 font-medium text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
                              title={isEn ? "Missing word" : "Từ còn thiếu"}
                            >
                              {showFullSentence ? tok.word : "___"}
                            </span>
                          );
                        }
                        return (
                          <span
                            key={i}
                            className="inline-flex items-center gap-1 rounded-md bg-red-100 px-1.5 py-0.5 font-medium text-red-800 dark:bg-red-950/70 dark:text-red-300"
                          >
                            <span className="line-through">{tok.word}</span>
                            {showFullSentence && tok.expected && (
                              <span className="font-bold text-emerald-700 dark:text-emerald-300">
                                → {tok.expected}
                              </span>
                            )}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Full Answer Reveal + Clickable Word IPA Lookup */}
                {(showFullSentence || showPronunciationWords) && (
                  <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5 dark:border-slate-800 dark:bg-slate-950/70">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      <span>
                        {isEn
                          ? "Original transcript (click any word for IPA & audio)"
                          : "Đáp án gốc (bấm vào từ bất kỳ để tra IPA & nghe phát âm)"}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {clickableWords.map((word, idx) => {
                        const clean = normalizeDictationWord(word);
                        const active = activeWordInfo?.word === clean;
                        return (
                          <button
                            key={`${idx}-${word}`}
                            type="button"
                            onClick={() => void handleLookupWord(word)}
                            className={`rounded-md px-1.5 py-0.5 text-sm transition cursor-pointer ${
                              active
                                ? "bg-sky-100 font-bold text-sky-900 dark:bg-sky-900/70 dark:text-sky-200"
                                : "text-slate-900 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800"
                            }`}
                          >
                            {word}
                          </button>
                        );
                      })}
                    </div>

                    {(lookingUpWord || activeWordInfo) && (
                      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5 text-xs dark:border-slate-800">
                        {lookingUpWord ? (
                          <span className="inline-flex items-center gap-1.5 text-slate-500">
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            {isEn ? "Looking up" : "Đang tra"} “{lookingUpWord}”...
                          </span>
                        ) : (
                          activeWordInfo && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleLookupWord(activeWordInfo.word)
                                }
                                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-50 px-2.5 py-1 font-bold text-sky-800 hover:bg-sky-100 dark:bg-sky-950/60 dark:text-sky-300 cursor-pointer"
                              >
                                <Volume2 className="h-3.5 w-3.5" />
                                {activeWordInfo.word}
                              </button>
                              {activeWordInfo.phonetic && (
                                <span className="font-mono text-slate-600 dark:text-slate-300">
                                  {activeWordInfo.phonetic}
                                </span>
                              )}
                            </>
                          )
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Secondary Tools: Translate & Personal Note */}
                <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={translating}
                    onClick={() => void handleTranslate()}
                  >
                    {translating ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Languages className="h-3.5 w-3.5 text-sky-600" />
                    )}
                    {isEn ? "Translate to Vietnamese" : "Dịch tiếng Việt"}
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setNoteOpen((v) => !v)}
                  >
                    <StickyNote className="h-3.5 w-3.5 text-amber-600" />
                    {isEn ? "Note" : "Ghi chú"}
                    {notes[String(safeIndex)]?.trim() ? " •" : ""}
                  </Button>
                </div>

                {translateError && (
                  <p className="text-xs text-red-600 dark:text-red-400">
                    {translateError}
                  </p>
                )}

                {translation && (
                  <div className="rounded-xl border border-sky-200/80 bg-sky-50/70 px-3.5 py-2.5 text-sm text-sky-950 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-100">
                    <span className="mr-1.5 text-[11px] font-bold uppercase text-sky-700 dark:text-sky-300">
                      VI:
                    </span>
                    {translation}
                  </div>
                )}

                {noteOpen && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      {isEn
                        ? `Personal note for sentence ${safeIndex + 1}`
                        : `Ghi chú cá nhân cho câu ${safeIndex + 1}`}
                    </label>
                    <textarea
                      rows={2}
                      value={notes[String(safeIndex)] ?? ""}
                      onChange={(e) => {
                        const val = e.target.value.slice(0, 2000);
                        setNotes((prev) => {
                          const next = { ...prev };
                          if (val.trim()) next[String(safeIndex)] = val;
                          else delete next[String(safeIndex)];
                          return next;
                        });
                      }}
                      placeholder={
                        isEn
                          ? "Save new vocabulary, linking sounds, or idioms..."
                          : "Ghi lại từ vựng mới, nối âm hoặc cấu trúc hay..."
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-900 focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                )}
              </Card>
            )
          )}
        </div>
      </div>
    </div>
  );
}
