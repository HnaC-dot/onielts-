"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useLocale } from "next-intl";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cloud,
  FileText,
  Languages,
  Lightbulb,
  Loader2,
  LogIn,
  Pause,
  Play,
  RotateCcw,
  Settings,
  StickyNote,
  Upload,
  Volume2,
  X,
} from "lucide-react";
import {
  applyNextHintWord,
  evaluateDictationInput,
  formatCueTimestamp,
  normalizeDictationWord,
  parseManualTranscript,
  readLocalDictationProgress,
  writeLocalDictationProgress,
  type DictationCue,
  type DictationEvalResult,
  type DictationProgressData,
} from "@/lib/youtube-dictation";
import type { YouTubeVideoMeta } from "@/lib/youtube-dictation-server";
import { createMascotCheckReporter } from "@/lib/mascot-activity";
import { Card } from "../ui/card";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";

interface YTPlayerInstance {
  loadVideoById: (opts: { videoId: string; startSeconds?: number }) => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  setPlaybackRate: (rate: number) => void;
  getCurrentTime: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

interface YTGlobal {
  Player: new (
    el: HTMLElement | string,
    options: {
      videoId: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (e: { target: YTPlayerInstance }) => void;
        onStateChange?: (e: { data: number; target: YTPlayerInstance }) => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState: {
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTGlobal;
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface DictionaryLookupResult {
  word: string;
  phonetic: string;
  audioUrl: string | null;
}

const SPEED_OPTIONS = [0.5, 0.75, 0.9, 1, 1.15, 1.25] as const;

export interface YouTubeDictationPlayerProps {
  videoId: string;
  initialMeta: YouTubeVideoMeta;
  isAuthenticated: boolean;
  /** Authenticated user ID or "guest" to scope localStorage and prevent cross-account leaks. */
  ownerId?: string | null;
  /** Pre-loaded transcript cues from Admin CMS (`learn_videos.transcript`). */
  initialCues?: DictationCue[];
  /** Optional pre-translated Vietnamese text per cue index. */
  initialTranslations?: Record<number, string>;
  /** When true, omits outer page padding & H1 (for embedding inside `/videos/[slug]`). */
  embedded?: boolean;
  /** Optional auth redirect path when guest clicks Sign in to sync. */
  authNextPath?: string;
}

export function YouTubeDictationPlayer({
  videoId,
  initialMeta,
  isAuthenticated,
  ownerId,
  initialCues,
  initialTranslations,
  embedded = false,
  authNextPath,
}: YouTubeDictationPlayerProps) {
  const resolvedOwnerId = isAuthenticated
    ? ownerId?.trim() || null
    : ownerId?.trim() || "guest";
  const locale = useLocale();
  const isEn = locale === "en";
  const hasInitialCues = Array.isArray(initialCues) && initialCues.length > 0;

  const [videoMeta, setVideoMeta] = useState<YouTubeVideoMeta>(initialMeta);
  const [cues, setCues] = useState<DictationCue[]>(() =>
    hasInitialCues ? initialCues : []
  );
  const [loadingTranscript, setLoadingTranscript] = useState(!hasInitialCues);
  const [transcriptError, setTranscriptError] = useState<string>("");
  const [showManualModal, setShowManualModal] = useState(false);
  const [manualText, setManualText] = useState("");
  const [manualParseError, setManualParseError] = useState("");

  // Navigation & mode state
  const [activeTab, setActiveTab] = useState<"dictation" | "transcript">("dictation");
  const [currentIndex, setCurrentIndex] = useState(0);
  const [completedIndices, setCompletedIndices] = useState<number[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [noteOpen, setNoteOpen] = useState(false);
  const [syncStatus, setSyncStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const revisionRef = useRef<number | undefined>(undefined);
  const pendingPayloadRef = useRef<DictationProgressData | null>(null);

  // Dictation input & evaluation state
  const [typed, setTyped] = useState("");
  const [evaluation, setEvaluation] = useState<DictationEvalResult | null>(null);
  const [reportCheck] = useState(createMascotCheckReporter);
  const [showFullSentence, setShowFullSentence] = useState(false);

  // Player controls
  const [playerReady, setPlayerReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState<number>(0.9);
  const [autoReplay, setAutoReplay] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsAlign, setSettingsAlign] = useState<"left" | "right">("right");
  const [settingsShiftX, setSettingsShiftX] = useState(0);

  // Translation & Pronunciation state
  const [translation, setTranslation] = useState<string>("");
  const [translating, setTranslating] = useState(false);
  const [translateError, setTranslateError] = useState("");
  const [showPronunciationWords, setShowPronunciationWords] = useState(false);
  const [activeWordInfo, setActiveWordInfo] = useState<DictionaryLookupResult | null>(null);
  const [lookingUpWord, setLookingUpWord] = useState<string | null>(null);

  // Refs for YouTube IFrame Player & caches
  const playerContainerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const playerReadyRef = useRef<boolean>(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const cuesRef = useRef<DictationCue[]>([]);
  const safeIndexRef = useRef<number>(0);
  const activeTabRef = useRef<"dictation" | "transcript">(activeTab);
  const segmentEndRef = useRef<number | null>(null);
  const segmentStartRef = useRef<number>(0);
  const pausedAtEndRef = useRef<boolean>(false);
  const awaitingSeekRef = useRef<{
    targetStart: number;
    targetEnd: number;
    issuedAt: number;
  } | null>(null);
  const pendingPlayIndexRef = useRef<number | null>(null);
  const autoReplayRef = useRef<boolean>(autoReplay);
  const speedRef = useRef<number>(speed);
  const translationCacheRef = useRef<Map<string, string>>(new Map());
  const dictCacheRef = useRef<Map<string, DictionaryLookupResult>>(new Map());
  const dictAudioRef = useRef<HTMLAudioElement | null>(null);
  const translateAbortRef = useRef<AbortController | null>(null);
  const dictAbortRef = useRef<AbortController | null>(null);
  const progressLoadedRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ctrlPressedAloneRef = useRef(false);
  const settingsContainerRef = useRef<HTMLDivElement | null>(null);
  const settingsTriggerRef = useRef<HTMLButtonElement | null>(null);
  const settingsPopoverRef = useRef<HTMLDivElement | null>(null);

  const safeIndex = cues.length > 0 ? Math.min(currentIndex, cues.length - 1) : 0;
  const currentCue = cues[safeIndex] ?? null;
  const completedSet = useMemo(() => new Set(completedIndices), [completedIndices]);
  const isExactMatch = Boolean(evaluation?.isExactMatch);

  useEffect(() => {
    cuesRef.current = cues;
  }, [cues]);

  useEffect(() => {
    safeIndexRef.current = safeIndex;
  }, [safeIndex]);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  useEffect(() => {
    autoReplayRef.current = autoReplay;
  }, [autoReplay]);

  useEffect(() => {
    speedRef.current = speed;
    if (playerRef.current && playerReady) {
      try {
        playerRef.current.setPlaybackRate(speed);
      } catch {
        // ignore if player not ready
      }
    }
  }, [speed, playerReady]);

  const computeCueBounds = useCallback(
    (idx: number, list: DictationCue[] = cuesRef.current): { start: number; end: number } | null => {
      const cue = list[idx];
      if (!cue) return null;
      const prevCue = idx > 0 ? list[idx - 1] : null;
      const nextCue = list[idx + 1];
      // Keep start strictly after previous sentence's end and stop strictly before next sentence starts
      const start =
        prevCue && prevCue.end < cue.start
          ? Math.max(prevCue.end + 0.02, cue.start - 0.06)
          : Math.max(0, cue.start);

      let end: number;
      if (nextCue && nextCue.start > start + 0.4) {
        if (nextCue.start > cue.end + 0.12) {
          end = Math.min(cue.end + 0.08, nextCue.start - 0.12);
        } else {
          // Back-to-back sentences: keep hard boundary slightly before next sentence's first syllable
          end = Math.max(start + 0.4, nextCue.start - 0.06);
        }
      } else {
        end = Math.max(start + 0.5, cue.end + 0.12);
      }
      return { start, end };
    },
    []
  );

  const playSentenceAt = useCallback(
    (idx: number) => {
      const bounds = computeCueBounds(idx);
      if (!bounds) return;

      segmentStartRef.current = bounds.start;
      segmentEndRef.current = bounds.end;
      pausedAtEndRef.current = false;

      const player = playerRef.current;
      if (!player || !playerReadyRef.current) {
        pendingPlayIndexRef.current = idx;
        return;
      }

      pendingPlayIndexRef.current = null;
      awaitingSeekRef.current = {
        targetStart: bounds.start,
        targetEnd: bounds.end,
        issuedAt: Date.now(),
      };

      try {
        player.setPlaybackRate(speedRef.current);
        player.seekTo(bounds.start, true);
        player.playVideo();
      } catch {
        // ignore
      }
    },
    [computeCueBounds]
  );

  // 1. Fetch transcript from /api/dictation/transcript (skipped when initialCues provided from Admin CMS)
  useEffect(() => {
    if (hasInitialCues) return;

    let cancelled = false;

    const loadTranscript = async () => {
      try {
        const res = await fetch(
          `/api/dictation/transcript?videoId=${encodeURIComponent(videoId)}`
        );
        const data = (await res.json()) as {
          ok?: boolean;
          video?: YouTubeVideoMeta;
          cues?: DictationCue[];
          blockedOrUnavailable?: boolean;
          error?: string;
        };
        if (cancelled) return;
        if (data.video) setVideoMeta(data.video);
        if (data.ok && Array.isArray(data.cues) && data.cues.length > 0) {
          setCues(data.cues);
          setTranscriptError("");
        } else {
          setCues([]);
          setTranscriptError(
            data.error ||
              "Không lấy được phụ đề tự động cho video này. Bạn có thể dán transcript/SRT thủ công bên dưới."
          );
        }
      } catch {
        if (cancelled) return;
        setTranscriptError(
          "Không thể kết nối máy chủ lấy phụ đề. Bạn có thể dán transcript/SRT thủ công bên dưới."
        );
      } finally {
        if (!cancelled) setLoadingTranscript(false);
      }
    };

    void loadTranscript();

    return () => {
      cancelled = true;
    };
  }, [videoId, hasInitialCues, initialCues]);

  // 2. Load saved progress (owner-scoped localStorage first, then Supabase if authenticated)
  useEffect(() => {
    let cancelled = false;
    progressLoadedRef.current = false;

    const loadProgress = async () => {
      await Promise.resolve();
      if (cancelled) return;
      // Never read unscoped/unowned localStorage for an authenticated user (prevents A -> B DB pollution)
      const local = resolvedOwnerId
        ? readLocalDictationProgress(videoId, resolvedOwnerId)
        : null;
      if (!isAuthenticated) {
        setCurrentIndex(local?.currentIndex ?? 0);
        setCompletedIndices(local?.completedIndices ?? []);
        setNotes(local?.notes ?? {});
        progressLoadedRef.current = true;
        return;
      }

      setCurrentIndex(local?.currentIndex ?? 0);
      setCompletedIndices(local?.completedIndices ?? []);
      setNotes(local?.notes ?? {});

      try {
        const res = await fetch(
          `/api/dictation/progress?videoId=${encodeURIComponent(videoId)}`
        );
        const data = res.ok
          ? ((await res.json()) as {
              ok?: boolean;
              authenticated?: boolean;
              progress?: DictationProgressData | null;
            })
          : null;
        if (cancelled) return;

        if (data?.progress) {
          const remote = data.progress;
          revisionRef.current = remote.revision;
          const mergedCompleted = Array.from(
            new Set([...(local?.completedIndices ?? []), ...remote.completedIndices])
          ).sort((a, b) => a - b);
          const mergedNotes = { ...(local?.notes ?? {}), ...remote.notes };
          const remoteNewer =
            !local || Date.parse(remote.updatedAt) >= Date.parse(local.updatedAt);

          setCurrentIndex(remoteNewer ? remote.currentIndex : local.currentIndex);
          setCompletedIndices(mergedCompleted);
          setNotes(mergedNotes);
        } else if (local) {
          revisionRef.current = local.revision;
          setCurrentIndex(local.currentIndex);
          setCompletedIndices(local.completedIndices);
          setNotes(local.notes);
        }
      } catch {
        if (local && !cancelled) {
          setCurrentIndex(local.currentIndex);
          setCompletedIndices(local.completedIndices);
          setNotes(local.notes);
        }
      } finally {
        if (!cancelled) progressLoadedRef.current = true;
      }
    };

    void loadProgress();

    return () => {
      cancelled = true;
    };
  }, [videoId, isAuthenticated, resolvedOwnerId]);

  // 3. Persist progress (owner-scoped localStorage immediately + Supabase debounced for authenticated users)
  useEffect(() => {
    if (!progressLoadedRef.current || cues.length === 0) return;

    const payload: DictationProgressData = {
      videoId,
      videoTitle: videoMeta.title,
      channelName: videoMeta.channelName,
      currentIndex: safeIndex,
      completedIndices,
      notes,
      updatedAt: new Date().toISOString(),
    };
    if (resolvedOwnerId) {
      writeLocalDictationProgress(payload, resolvedOwnerId);
    }

    if (!isAuthenticated) return;

    const sendSync = (syncPayload: DictationProgressData) => {
      pendingPayloadRef.current = syncPayload;
      setSyncStatus("saving");
      fetch("/api/dictation/progress", {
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
            progress?: DictationProgressData;
          } | null;
          if (body?.progress?.revision !== undefined) {
            revisionRef.current = body.progress.revision;
          }
          pendingPayloadRef.current = null;
          setSyncStatus(body?.tablePending ? "idle" : "saved");
        })
        .catch(() => setSyncStatus("error"));
    };

    // POST-040: Debounce dictation cloud sync to 3000ms (5x fewer DB writes on Supabase Free)
    // while flushing any unsent snapshot via keepalive fetch on pagehide.
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    pendingPayloadRef.current = payload;
    saveTimerRef.current = setTimeout(() => sendSync(payload), 3000);

    const onOnline = () => {
      if (pendingPayloadRef.current) {
        sendSync(pendingPayloadRef.current);
      }
    };
    const onPageHide = () => {
      const pending = pendingPayloadRef.current;
      if (!pending || !isAuthenticated) return;
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      pendingPayloadRef.current = null;
      void fetch("/api/dictation/progress", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...pending,
          baseRevision: revisionRef.current,
        }),
        keepalive: true,
      }).catch(() => {});
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("pagehide", onPageHide);

    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [
    videoId,
    videoMeta.title,
    videoMeta.channelName,
    safeIndex,
    completedIndices,
    notes,
    isAuthenticated,
    resolvedOwnerId,
    cues.length,
  ]);

  // 4. Load & mount YouTube IFrame Player API
  useEffect(() => {
    if (typeof window === "undefined") return;
    let destroyed = false;

    const mountPlayer = () => {
      if (destroyed || !playerContainerRef.current || !window.YT?.Player) return;
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {
          // ignore
        }
        playerRef.current = null;
      }

      playerRef.current = new window.YT.Player(playerContainerRef.current, {
        videoId,
        playerVars: {
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          cc_load_policy: 0,
        },
        events: {
          onReady: (ev) => {
            if (destroyed) return;
            playerReadyRef.current = true;
            setPlayerReady(true);
            try {
              ev.target.setPlaybackRate(speedRef.current);
            } catch {
              // ignore
            }
            if (pendingPlayIndexRef.current !== null) {
              const idx = pendingPlayIndexRef.current;
              pendingPlayIndexRef.current = null;
              playSentenceAt(idx);
            }
          },
          onStateChange: (ev) => {
            if (destroyed || !window.YT) return;
            const playing = ev.data === window.YT.PlayerState.PLAYING;
            setIsPlaying(playing);

            if (playing && activeTabRef.current === "dictation") {
              const bounds = computeCueBounds(safeIndexRef.current);
              if (!bounds) return;

              segmentStartRef.current = bounds.start;
              segmentEndRef.current = bounds.end;

              if (!awaitingSeekRef.current) {
                try {
                  const now = ev.target.getCurrentTime();
                  if (
                    pausedAtEndRef.current ||
                    now >= bounds.end - 0.12 ||
                    now < bounds.start - 0.75
                  ) {
                    pausedAtEndRef.current = false;
                    awaitingSeekRef.current = {
                      targetStart: bounds.start,
                      targetEnd: bounds.end,
                      issuedAt: Date.now(),
                    };
                    ev.target.setPlaybackRate(speedRef.current);
                    ev.target.seekTo(bounds.start, true);
                  }
                } catch {
                  // ignore
                }
              }
            }
          },
        },
      });
    };

    if (window.YT?.Player) {
      mountPlayer();
    } else {
      const prevCallback = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        prevCallback?.();
        mountPlayer();
      };
      if (
        !document.querySelector('script[src="https://www.youtube.com/iframe_api"]')
      ) {
        const tag = document.createElement("script");
        tag.src = "https://www.youtube.com/iframe_api";
        tag.async = true;
        document.head.appendChild(tag);
      }
    }

    return () => {
      destroyed = true;
      playerReadyRef.current = false;
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {
          // ignore
        }
        playerRef.current = null;
      }
      if (dictAudioRef.current) {
        dictAudioRef.current.pause();
        dictAudioRef.current = null;
      }
      translateAbortRef.current?.abort();
      dictAbortRef.current?.abort();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      setPlayerReady(false);
    };
  }, [videoId, computeCueBounds, playSentenceAt]);

  // 5. POST-031: Segment auto-pause / auto-replay timer loop (active ONLY while playing;
  //    pauses cleanly when tab becomes hidden so background timer throttling never bleeds audio).
  useEffect(() => {
    if (!playerReady || !isPlaying) return;
    const onVisibilityChange = () => {
      if (document.hidden && activeTabRef.current === "dictation") {
        try {
          playerRef.current?.pauseVideo();
          setIsPlaying(false);
        } catch {
          // ignore
        }
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    const interval = setInterval(() => {
      const player = playerRef.current;
      if (!player || !window.YT) return;
      try {
        const state = player.getPlayerState();
        if (state !== window.YT.PlayerState.PLAYING) return;

        // Always enforce current sentence boundary in Dictation tab
        if (activeTabRef.current === "dictation" && segmentEndRef.current === null) {
          const bounds = computeCueBounds(safeIndexRef.current);
          if (bounds) {
            segmentStartRef.current = bounds.start;
            segmentEndRef.current = bounds.end;
          }
        }

        const endSec = segmentEndRef.current;
        const now = player.getCurrentTime();

        // In Full Transcript free-play mode (when not bounded to a single clicked sentence),
        // keep the active sentence highlight synchronized with video playback.
        if (endSec === null) {
          if (activeTabRef.current === "transcript") {
            const list = cuesRef.current;
            const match = list.find((c) => now >= c.start - 0.1 && now < c.end + 0.15);
            if (match && match.index !== safeIndexRef.current) {
              safeIndexRef.current = match.index;
              setCurrentIndex(match.index);
            }
          }
          return;
        }

        const pending = awaitingSeekRef.current;
        if (pending) {
          const landedInSentence =
            now >= pending.targetStart - 0.6 && now < pending.targetEnd - 0.1;
          const nearShortStart =
            Math.abs(now - pending.targetStart) <= 0.8 &&
            pending.targetEnd - pending.targetStart <= 1.2;
          const timedOut = Date.now() - pending.issuedAt > 2500;
          if (landedInSentence || nearShortStart || timedOut) {
            awaitingSeekRef.current = null;
          } else {
            return;
          }
        }

        // POST-031: Cap pauseLeadSec proportionally on short sentences so <1s cues aren't cut in half
        const segmentLen = Math.max(0.1, endSec - segmentStartRef.current);
        const pauseLeadSec = Math.min(
          0.22,
          Math.max(0.04, Math.min(0.15 * speedRef.current, segmentLen * 0.22))
        );
        if (now >= endSec - pauseLeadSec) {
          if (autoReplayRef.current) {
            const start = segmentStartRef.current;
            awaitingSeekRef.current = {
              targetStart: start,
              targetEnd: endSec,
              issuedAt: Date.now(),
            };
            player.seekTo(start, true);
            player.playVideo();
          } else {
            pausedAtEndRef.current = true;
            segmentEndRef.current = null;
            player.pauseVideo();
            setIsPlaying(false);
          }
        }
      } catch {
        // ignore transient player state errors
      }
    }, 50);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [playerReady, isPlaying, computeCueBounds]);

  const playCueSegment = useCallback(
    (cue: DictationCue | null) => {
      if (!cue) return;
      playSentenceAt(cue.index);
    },
    [playSentenceAt]
  );

  const togglePlayPause = useCallback(() => {
    if (!playerRef.current || !playerReady || !currentCue) return;
    try {
      if (isPlaying) {
        pausedAtEndRef.current = false;
        awaitingSeekRef.current = null;
        playerRef.current.pauseVideo();
        setIsPlaying(false);
      } else {
        playSentenceAt(safeIndex);
      }
    } catch {
      // ignore
    }
  }, [playerReady, currentCue, isPlaying, playSentenceAt, safeIndex]);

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
        playSentenceAt(clamped);
      } else {
        const bounds = computeCueBounds(clamped);
        if (bounds) {
          segmentStartRef.current = bounds.start;
          segmentEndRef.current = bounds.end;
        }
      }
      setTimeout(() => textareaRef.current?.focus(), 60);
    },
    [cues.length, notes, playSentenceAt, computeCueBounds]
  );

  const handleCheck = useCallback(() => {
    if (!currentCue) return;
    const res = evaluateDictationInput(currentCue.text, typed);
    setEvaluation(res);
    if (typed.trim()) reportCheck(currentCue, res.isExactMatch);
    if (res.isExactMatch) {
      setCompletedIndices((prev) =>
        prev.includes(safeIndex) ? prev : [...prev, safeIndex].sort((a, b) => a - b)
      );
      setShowPronunciationWords(true);
    }
  }, [currentCue, typed, safeIndex, reportCheck]);

  const handleHint = useCallback(() => {
    if (!currentCue) return;
    const { nextInput } = applyNextHintWord(currentCue.text, typed);
    setTyped(nextInput);
    const res = evaluateDictationInput(currentCue.text, nextInput);
    setEvaluation(res);
    if (res.isExactMatch) {
      setCompletedIndices((prev) =>
        prev.includes(safeIndex) ? prev : [...prev, safeIndex].sort((a, b) => a - b)
      );
      setShowPronunciationWords(true);
    }
    textareaRef.current?.focus();
  }, [currentCue, typed, safeIndex]);

  const handleTranslate = useCallback(async () => {
    if (!currentCue) return;
    const preTranslated = initialTranslations?.[safeIndex]?.trim();
    if (preTranslated) {
      setTranslation(preTranslated);
      setTranslateError("");
      return;
    }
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
          data.error || "Không thể dịch câu này lúc này."
        );
      }
    } catch (err) {
      if (controller.signal.aborted || (err instanceof DOMException && err.name === "AbortError")) {
        return;
      }
      setTranslateError("Lỗi kết nối dịch vụ dịch thuật.");
    } finally {
      if (translateAbortRef.current === controller) {
        setTranslating(false);
      }
    }
  }, [currentCue, initialTranslations, safeIndex]);

  const speakFallback = useCallback((word: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(word);
      utter.lang = "en-US";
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
            if (dictAudioRef.current) {
              dictAudioRef.current.pause();
            }
            const audio = new Audio(info.audioUrl);
            dictAudioRef.current = audio;
            void audio.play().catch(() => speakFallback(clean));
            return;
          } catch {
            // fall through to speechSynthesis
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

        const info: DictionaryLookupResult = {
          word: clean,
          phonetic,
          audioUrl,
        };
        dictCacheRef.current.set(clean, info);
        playResult(info);
      } catch (err) {
        if (controller.signal.aborted || (err instanceof DOMException && err.name === "AbortError")) {
          return;
        }
        const fallbackInfo: DictionaryLookupResult = {
          word: clean,
          phonetic: "",
          audioUrl: null,
        };
        playResult(fallbackInfo);
      } finally {
        if (dictAbortRef.current === controller) {
          setLookingUpWord(null);
        }
      }
    },
    [speakFallback]
  );

  // 6. Keyboard shortcuts: Ctrl (solo tap) or Alt+R -> replay current sentence
  // Standard Tab / Shift+Tab navigation is intentionally preserved (WCAG 2.1.2).
  useEffect(() => {
    if (activeTab !== "dictation" || !currentCue) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Control") {
        ctrlPressedAloneRef.current = true;
      } else if (ctrlPressedAloneRef.current) {
        // User pressed Ctrl+C / Ctrl+V / etc. — do NOT treat as solo Ctrl replay
        ctrlPressedAloneRef.current = false;
      }

      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === "r") {
        e.preventDefault();
        playCueSegment(currentCue);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "Control" && ctrlPressedAloneRef.current) {
        ctrlPressedAloneRef.current = false;
        playCueSegment(currentCue);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [activeTab, currentCue, playCueSegment]);

  // 7. Playback speed popover: viewport clamping, Escape (restore focus), and outside click dismissal
  useEffect(() => {
    if (!settingsOpen) return;

    const updatePlacement = () => {
      const triggerRect = settingsTriggerRef.current?.getBoundingClientRect();
      const popRect = settingsPopoverRef.current?.getBoundingClientRect();
      if (!triggerRect) return;
      const vw = window.innerWidth;
      const popWidth = popRect?.width || Math.min(256, vw - 24);
      const margin = 12;

      const fitsRightAnchored = triggerRect.right - popWidth >= margin;
      const fitsLeftAnchored = triggerRect.left + popWidth <= vw - margin;

      if (fitsRightAnchored) {
        setSettingsAlign("right");
        setSettingsShiftX(0);
      } else if (fitsLeftAnchored) {
        setSettingsAlign("left");
        setSettingsShiftX(0);
      } else {
        // Narrow viewport where neither edge aligns cleanly: anchor left and clamp within viewport
        setSettingsAlign("left");
        const desiredLeft = Math.max(margin, Math.min(triggerRect.left, vw - margin - popWidth));
        setSettingsShiftX(Math.round(desiredLeft - triggerRect.left));
      }
    };

    updatePlacement();
    const rafId = window.requestAnimationFrame(updatePlacement);

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (settingsContainerRef.current && target && !settingsContainerRef.current.contains(target)) {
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
    window.addEventListener("resize", updatePlacement);
    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", updatePlacement);
    };
  }, [settingsOpen]);

  const handleApplyManualTranscript = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseManualTranscript(manualText);
    if (parsed.length === 0) {
      setManualParseError(
        isEn
          ? "Could not parse any sentences. Paste SRT, WebVTT, YouTube transcript, or plain English text."
          : "Không đọc được câu nào. Hãy dán phụ đề SRT, WebVTT, bản chép YouTube hoặc văn bản tiếng Anh."
      );
      return;
    }
    setManualParseError("");
    setTranscriptError("");
    cuesRef.current = parsed;
    safeIndexRef.current = 0;
    pausedAtEndRef.current = false;
    segmentEndRef.current = null;
    awaitingSeekRef.current = null;
    setCues(parsed);
    setCurrentIndex(0);
    setTyped("");
    setEvaluation(null);
    setShowManualModal(false);
  };

  const currentWords = useMemo(() => {
    if (!currentCue) return [];
    return currentCue.text.split(/\s+/).filter(Boolean);
  }, [currentCue]);

  const currentNote = notes[String(currentIndex)] ?? "";

  return (
    <div className={embedded ? "space-y-5" : "mx-auto w-[min(92rem,100%-2*clamp(1rem,4vw,3rem))] py-6 space-y-5"}>
      {/* Header Bar */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            {!embedded && (
              <>
                <Link
                  href="/luyen-nghe"
                  className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  {isEn ? "Back to Video Dictation" : "Quay lại Video chép chính tả"}
                </Link>
                <h1 className="line-clamp-2 text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                  {videoMeta.title}
                </h1>
              </>
            )}
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums dark:text-slate-400">
              {!embedded && <Badge variant="secondary">{videoMeta.channelName}</Badge>}
              {cues.length > 0 && (
                <span>
                  {isEn
                    ? `${completedIndices.length}/${cues.length} sentences completed`
                    : `Đã hoàn thành ${completedIndices.length}/${cues.length} câu`}
                </span>
              )}
              {isAuthenticated && syncStatus === "saved" && (
                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                  <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
                  {isEn ? "Synced" : "Đã đồng bộ"}
                </span>
              )}
              {isAuthenticated && syncStatus === "error" && (
                <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                  <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
                  {isEn ? "Offline — will retry sync" : "Chưa đồng bộ — sẽ tự thử lại"}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Mode Switcher: Dictation vs Full transcript */}
            <div
              role="tablist"
              aria-label={isEn ? "Practice view" : "Chế độ xem bài luyện"}
              className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "dictation"}
                onClick={() => setActiveTab("dictation")}
                className={`min-h-10 rounded-lg px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                  activeTab === "dictation"
                    ? "bg-emerald-700 text-white"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                }`}
              >
                {isEn ? "Dictation" : "Chép chính tả"}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "transcript"}
                onClick={() => {
                  // POST-031: Clear stale Dictation cue boundary so Full Transcript plays continuously
                  segmentEndRef.current = null;
                  awaitingSeekRef.current = null;
                  pausedAtEndRef.current = false;
                  setActiveTab("transcript");
                }}
                className={`inline-flex items-center gap-1 rounded-lg px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                  activeTab === "transcript"
                    ? "bg-white text-emerald-700 shadow-xs dark:bg-slate-800 dark:text-emerald-400"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                {isEn ? "Full transcript" : "Toàn bộ lời thoại"}
              </button>
            </div>

            {!hasInitialCues && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setShowManualModal((v) => !v)}
              >
                <Upload className="h-3.5 w-3.5" />
                {isEn ? "Paste SRT / Transcript" : "Dán SRT / Phụ đề"}
              </Button>
            )}
          </div>
        </div>

        {/* Guest Login Sync Reminder Banner */}
        {!isAuthenticated && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
            <span>
              {isEn
                ? "Progress & notes are saved locally in this browser. Sign in to sync across devices."
                : "Tiến độ và ghi chú đang được lưu tạm trên trình duyệt này. Đăng nhập để đồng bộ lên tài khoản của bạn."}
            </span>
            <Link
              href={`/auth?next=${encodeURIComponent(authNextPath || `/dictation/${videoId}`)}`}
              rel="nofollow"
              prefetch={false}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-700"
            >
              <LogIn className="h-3 w-3" />
              {isEn ? "Sign in to sync" : "Đăng nhập đồng bộ"}
            </Link>
          </div>
        )}
      </div>

      {/* Main 2-Column Layout */}
      <div className="grid gap-6 lg:grid-cols-12 items-start">
        {/* LEFT COLUMN: YouTube IFrame Player */}
        <div className="lg:col-span-7 lg:sticky lg:top-20 space-y-4">
          <Card className="overflow-hidden border-slate-200 dark:border-slate-800">
            <div className="relative aspect-video w-full bg-slate-950">
              <div ref={playerContainerRef} className="h-full w-full" />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/80 px-4 py-3 text-xs dark:border-slate-800 dark:bg-slate-900/60">
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={!playerReady || !currentCue}
                  onClick={togglePlayPause}
                >
                  {isPlaying ? (
                    <>
                      <Pause className="h-3.5 w-3.5" /> {isEn ? "Pause" : "Tạm dừng"}
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" /> {isEn ? "Play sentence" : "Phát câu này"}
                    </>
                  )}
                </Button>
                {currentCue && (
                  <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
                    {formatCueTimestamp(currentCue.start)} – {formatCueTimestamp(currentCue.end)}
                  </span>
                )}
              </div>

              <span className="rounded-lg bg-white px-2 py-1 font-mono text-[11px] font-bold text-emerald-700 border border-slate-200 dark:border-slate-700 dark:bg-slate-950 dark:text-emerald-400">
                {speed}x · {autoReplay ? (isEn ? "Loop" : "Lặp câu") : isEn ? "Auto-pause" : "Tự dừng cuối câu"}
              </span>
            </div>
          </Card>

          {/* Compact Progress Bar */}
          {cues.length > 0 && (
            <Card className="p-4 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  {isEn ? "Session Progress" : "Tiến độ bài nghe"}
                </span>
                <span className="font-bold text-emerald-700 dark:text-emerald-400">
                  {Math.round((completedIndices.length / cues.length) * 100)}%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round((completedIndices.length / cues.length) * 100)
                    )}%`,
                  }}
                />
              </div>
            </Card>
          )}
        </div>

        {/* RIGHT COLUMN: Dictation Practice / Manual Fallback / Full Transcript */}
        <div className="lg:col-span-5 space-y-4">
          {loadingTranscript ? (
            <Card className="flex flex-col items-center justify-center gap-3 p-10 text-center">
              <Loader2 className="h-7 w-7 animate-spin text-emerald-600" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                {isEn
                  ? "Extracting & normalizing English captions..."
                  : "Đang trích xuất & chuẩn hóa phụ đề tiếng Anh..."}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isEn
                  ? "Merging short news captions into 5–12s sentences."
                  : "Tự động chuẩn hóa chữ hoa/thường và gom thành từng câu 5–12 giây."}
              </p>
            </Card>
          ) : cues.length === 0 || showManualModal ? (
            <Card className="p-5 sm:p-6 space-y-4 border-amber-200 dark:border-amber-900/60">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                      {isEn
                        ? "Paste Transcript or SRT Manually"
                        : "Dán phụ đề / SRT thủ công để luyện ngay"}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {transcriptError ||
                        (isEn
                          ? "Paste SRT, WebVTT, YouTube transcript (copy from 'Show transcript' on YouTube), or plain English text."
                          : "Hỗ trợ dán trực tiếp file SRT, WebVTT, bản chép từ nút 'Hiện bản chép lời' trên YouTube, hoặc đoạn văn tiếng Anh.")}
                    </p>
                  </div>
                </div>
                {cues.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowManualModal(false)}
                    className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              <form onSubmit={handleApplyManualTranscript} className="space-y-3">
                <textarea
                  rows={8}
                  value={manualText}
                  onChange={(e) => {
                    setManualText(e.target.value);
                    if (manualParseError) setManualParseError("");
                  }}
                  placeholder={`Ví dụ định dạng SRT:\n1\n00:00:01,000 --> 00:00:06,500\nMarkets rallied today after the Federal Reserve signaled steady rates.\n\nHoặc dán trực tiếp từ YouTube Transcript:\n0:01\nMarkets rallied today after the Federal Reserve...`}
                  className="w-full rounded-xl border border-slate-300 bg-white p-3.5 font-mono text-xs leading-relaxed text-slate-900 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
                {manualParseError && (
                  <p className="text-xs font-medium text-red-600 dark:text-red-400">
                    {manualParseError}
                  </p>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                    <span>
                      {isEn
                        ? "Tip: On YouTube click '…more' → 'Show transcript' → copy & paste here."
                        : "Mẹo: Mở YouTube bấm 'Thêm' → 'Hiện bản chép lời' → copy dán vào ô trên."}
                    </span>
                    <a
                      href={`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-bold text-emerald-700 hover:underline dark:text-emerald-400"
                    >
                      {isEn ? "Open video on YouTube ↗" : "Mở video trên YouTube ↗"}
                    </a>
                  </div>
                  <Button type="submit" size="sm">
                    <Check className="h-4 w-4" />
                    {isEn ? "Load Transcript & Practice" : "Nạp phụ đề & Luyện ngay"}
                  </Button>
                </div>
              </form>
            </Card>
          ) : activeTab === "transcript" ? (
            /* TAB 2: FULL TRANSCRIPT */
            <Card className="p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  {isEn
                    ? `Full Transcript (${cues.length} sentences)`
                    : `Toàn bộ bản chép lời (${cues.length} câu)`}
                </h2>
                <span className="text-[11px] text-slate-500">
                  {isEn ? "Click any sentence to jump & play" : "Bấm vào câu bất kỳ để nhảy video tới đoạn đó"}
                </span>
              </div>

              <div className="max-h-[560px] space-y-2 overflow-y-auto pr-1">
                {cues.map((cue) => {
                  const isCurrent = cue.index === currentIndex;
                  const isDone = completedSet.has(cue.index);
                  const hasNote = Boolean(notes[String(cue.index)]?.trim());
                  return (
                    <button
                      key={cue.index}
                      type="button"
                      onClick={() => {
                        safeIndexRef.current = cue.index;
                        setCurrentIndex(cue.index);
                        playSentenceAt(cue.index);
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
            /* TAB 1: DICTATION WORKSPACE */
            currentCue && (
              <Card className="p-5 sm:p-6 space-y-4">
                {/* Top Controls Row: Play/Pause, Sentence Navigator, Settings */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5 dark:border-slate-800">
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      disabled={!playerReady || !currentCue}
                      onClick={togglePlayPause}
                      aria-label={
                        isPlaying
                          ? isEn
                            ? "Pause sentence"
                            : "Tạm dừng câu hiện tại"
                          : isEn
                          ? "Play current sentence"
                          : "Phát câu hiện tại"
                      }
                    >
                      {isPlaying ? (
                        <Pause className="h-4 w-4" />
                      ) : (
                        <Play className="h-4 w-4" />
                      )}
                    </Button>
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
                    <span className="min-w-[78px] text-center text-xs font-bold tabular-nums text-slate-800 dark:text-slate-100">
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
                    {completedSet.has(safeIndex) && (
                      <Badge variant="default" className="ml-1">
                        <Check className="mr-0.5 h-3 w-3" />
                        {isEn ? "Done" : "Đã xong"}
                      </Badge>
                    )}
                  </div>

                  <div ref={settingsContainerRef} className="relative flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={!playerReady}
                      onClick={() => playCueSegment(currentCue)}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      {isEn ? "Replay" : "Nghe lại"}
                    </Button>

                    <Button
                      ref={settingsTriggerRef}
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setSettingsOpen((v) => !v)}
                      aria-expanded={settingsOpen}
                      aria-haspopup="dialog"
                      aria-label={isEn ? `Playback speed ${speed}x` : `Tốc độ phát ${speed}x`}
                    >
                      <Settings className="h-3.5 w-3.5" />
                      {speed}x
                    </Button>

                    {settingsOpen && (
                      <div
                        ref={settingsPopoverRef}
                        role="dialog"
                        aria-label={isEn ? "Playback settings" : "Cài đặt tốc độ phát"}
                        style={settingsShiftX !== 0 ? { transform: `translateX(${settingsShiftX}px)` } : undefined}
                        className={`absolute top-10 z-30 w-64 max-w-[calc(100vw-1.5rem)] rounded-xl border border-slate-200 bg-white p-3.5 shadow-xl space-y-3 dark:border-slate-700 dark:bg-slate-900 ${
                          settingsAlign === "left" ? "left-0" : "right-0"
                        }`}
                      >
                        <div className="space-y-1.5">
                          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                            {isEn ? "Playback Speed" : "Tốc độ phát (Tin tức)"}
                          </p>
                          <div className="grid grid-cols-3 gap-1.5">
                            {SPEED_OPTIONS.map((opt) => (
                              <button
                                key={opt}
                                type="button"
                                aria-pressed={speed === opt}
                                onClick={() => setSpeed(opt)}
                                className={`min-h-9 rounded-lg py-1.5 text-xs font-bold transition cursor-pointer ${
                                  speed === opt
                                    ? "bg-emerald-700 text-white"
                                    : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                }`}
                              >
                                {opt}x
                              </button>
                            ))}
                          </div>
                        </div>

                        <label className="flex min-h-9 items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs font-medium text-slate-700 dark:border-slate-800 dark:text-slate-200 cursor-pointer">
                          <span>{isEn ? "Auto-replay sentence" : "Tự động lặp lại câu"}</span>
                          <input
                            type="checkbox"
                            checked={autoReplay}
                            onChange={(e) => setAutoReplay(e.target.checked)}
                            className="h-4 w-4 accent-emerald-700"
                          />
                        </label>
                      </div>
                    )}
                  </div>
                </div>

                {/* Dictation Input Textarea */}
                <div className="space-y-2">
                  <textarea
                    ref={textareaRef}
                    rows={3}
                    value={typed}
                    onChange={(e) => {
                      const nextVal = e.target.value;
                      setTyped(nextVal);
                      // Live-clear green exact match if user edits after matching
                      if (evaluation) {
                        const next = evaluateDictationInput(currentCue.text, nextVal);
                        setEvaluation(next);
                        // A live correction skips the Check button and enables Next immediately.
                        if (next.isExactMatch && !evaluation.isExactMatch) reportCheck(currentCue, true);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        if (isExactMatch && safeIndex < cues.length - 1) {
                          goToSentence(safeIndex + 1);
                        } else {
                          handleCheck();
                        }
                      }
                    }}
                    placeholder={
                      isEn
                        ? "Listen and type what you hear... (Press Ctrl or Alt+R to replay, Enter to check)"
                        : "Nghe và gõ lại chính xác câu bạn nghe được... (Bấm Ctrl hoặc Alt+R để nghe lại, Enter để kiểm tra)"
                    }
                    className={`w-full rounded-xl border-2 bg-white p-3.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 transition focus:outline-none dark:bg-slate-950 dark:text-white ${
                      isExactMatch
                        ? "border-emerald-500 ring-2 ring-emerald-500/20"
                        : evaluation && !isExactMatch
                        ? "border-red-300 focus:border-red-500 dark:border-red-800"
                        : "border-slate-200 focus:border-emerald-600 dark:border-slate-700"
                    }`}
                  />

                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    <kbd className="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] dark:border-slate-700 dark:bg-slate-800">
                      Ctrl
                    </kbd>{" "}
                    /{" "}
                    <kbd className="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] dark:border-slate-700 dark:bg-slate-800">
                      Alt+R
                    </kbd>{" "}
                    {isEn ? "to replay · " : "để nghe lại · "}
                    <kbd className="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] dark:border-slate-700 dark:bg-slate-800">
                      Enter
                    </kbd>{" "}
                    {isEn ? "to check / next sentence · " : "để kiểm tra / sang câu tiếp · "}
                    <kbd className="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] dark:border-slate-700 dark:bg-slate-800">
                      Tab
                    </kbd>{" "}
                    {isEn ? "to move focus" : "để chuyển nút"}
                  </p>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-wrap items-center gap-2">
                  {!isExactMatch && (
                    <Button type="button" size="sm" onClick={handleCheck}>
                      <CheckCircle2 className="h-4 w-4" />
                      {isEn ? "Check" : "Kiểm tra"}
                    </Button>
                  )}

                  <Button
                    type="button"
                    size="sm"
                    variant={isExactMatch ? "default" : "outline"}
                    disabled={safeIndex >= cues.length - 1}
                    onClick={() => goToSentence(safeIndex + 1)}
                    className={
                      isExactMatch
                        ? undefined
                        : "border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300 dark:hover:bg-emerald-950/50"
                    }
                  >
                    {isEn ? "Next" : "Câu tiếp"}
                    <ArrowRight className="h-4 w-4" />
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleHint}
                  >
                    <Lightbulb className="h-3.5 w-3.5 text-amber-500" />
                    {isEn ? "Hint (1 word)" : "Gợi ý 1 từ"}
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!playerReady}
                    onClick={() => playCueSegment(currentCue)}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    {isEn ? "Replay" : "Nghe lại"}
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setNoteOpen((v) => !v)}
                  >
                    <StickyNote className="h-3.5 w-3.5 text-amber-600" />
                    {isEn ? "+ Note" : "+ Ghi chú"}{currentNote.trim() ? " •" : ""}
                  </Button>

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
                    {isEn ? "Translate (VI)" : "Dịch Tiếng Việt"}
                  </Button>

                  <button
                    type="button"
                    onClick={() => setShowFullSentence((v) => !v)}
                    className="ml-auto text-xs font-semibold text-slate-500 hover:text-emerald-700 hover:underline dark:text-slate-400 cursor-pointer"
                  >
                    {showFullSentence
                      ? isEn
                        ? "Hide answer"
                        : "Ẩn đáp án"
                      : isEn
                      ? "Show answer"
                      : "Xem đáp án"}
                  </button>
                </div>

                {/* Word-by-Word Diff Result */}
                {evaluation && (
                  <div
                    className={`rounded-xl border p-4 space-y-2 ${
                      evaluation.isExactMatch
                        ? "border-emerald-300 bg-emerald-50/70 dark:border-emerald-800 dark:bg-emerald-950/30"
                        : "border-slate-200 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-900/60"
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span
                        className={`font-bold ${
                          evaluation.isExactMatch
                            ? "text-emerald-800 dark:text-emerald-300"
                            : "text-slate-700 dark:text-slate-200"
                        }`}
                      >
                        {evaluation.isExactMatch
                          ? isEn
                            ? "Perfect! Exact match."
                            : "Chính xác hoàn toàn! Bấm Enter hoặc Câu tiếp để sang câu kế tiếp."
                          : isEn
                          ? `Accuracy: ${evaluation.accuracyPercent}% (${evaluation.correctCount}/${evaluation.totalExpected} words)`
                          : `Độ chính xác: ${evaluation.accuracyPercent}% (${evaluation.correctCount}/${evaluation.totalExpected} từ)`}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5 text-sm leading-7">
                      {evaluation.tokens.map((tok, idx) => {
                        if (tok.status === "correct") {
                          return (
                            <span
                              key={idx}
                              className="rounded bg-emerald-100/80 px-1.5 py-0.5 font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                            >
                              {tok.word}
                            </span>
                          );
                        }
                        if (tok.status === "wrong") {
                          return (
                            <span
                              key={idx}
                              title={tok.expected ? `Đúng: ${tok.expected}` : undefined}
                              className="rounded bg-red-50 px-1.5 py-0.5 font-semibold text-red-700 underline decoration-red-500 decoration-wavy underline-offset-4 dark:bg-red-950/60 dark:text-red-300"
                            >
                              {tok.word}
                            </span>
                          );
                        }
                        return (
                          <span
                            key={idx}
                            className="rounded bg-red-50/70 px-1.5 py-0.5 font-semibold text-red-600 underline decoration-red-400 decoration-dashed underline-offset-4 dark:bg-red-950/40 dark:text-red-400"
                          >
                            {showFullSentence ? tok.word : "___"}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Full Answer Reveal */}
                {showFullSentence && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 text-sm font-medium text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/25 dark:text-emerald-100">
                    {currentCue.text}
                  </div>
                )}

                {/* Vietnamese Translation Box */}
                {(translation || translateError) && (
                  <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3.5 text-xs space-y-1 dark:border-sky-900/60 dark:bg-sky-950/30">
                    <p className="font-bold text-sky-900 dark:text-sky-300">
                      {isEn ? "Vietnamese Translation" : "Bản dịch Tiếng Việt"}
                    </p>
                    {translation ? (
                      <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-100">
                        {translation}
                      </p>
                    ) : (
                      <p className="text-red-600 dark:text-red-400">{translateError}</p>
                    )}
                  </div>
                )}

                {/* Per-Sentence Note Editor */}
                {noteOpen && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 space-y-2 dark:border-amber-900/60 dark:bg-amber-950/20">
                    <label className="block text-xs font-bold text-amber-900 dark:text-amber-300">
                      {isEn
                        ? `Personal Note for Sentence #${currentIndex + 1}`
                        : `Ghi chú riêng cho câu #${currentIndex + 1}`}
                    </label>
                    <textarea
                      rows={2}
                      value={currentNote}
                      onChange={(e) => {
                        const val = e.target.value;
                        setNotes((prev) => ({
                          ...prev,
                          [String(currentIndex)]: val,
                        }));
                      }}
                      placeholder={
                        isEn
                          ? "Write new vocabulary, linking sounds, or idioms..."
                          : "Ghi lại từ vựng mới, nối âm hoặc cấu trúc hay trong câu này..."
                      }
                      className="w-full rounded-lg border border-amber-300 bg-white p-2.5 text-xs text-slate-900 focus:border-amber-500 focus:outline-none dark:border-amber-800 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                )}

                {/* Pronunciation Lookup Bar (Free Dictionary API + SpeechSynthesis fallback) */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5 dark:border-slate-800 dark:bg-slate-900/50">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                      <Volume2 className="h-3.5 w-3.5 text-emerald-600" />
                      {isEn
                        ? "Pronunciation & IPA (Click any word)"
                        : "Tra phát âm & IPA (Bấm vào từng từ)"}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowPronunciationWords((v) => !v)}
                      className="text-[11px] font-semibold text-emerald-700 hover:underline dark:text-emerald-400 cursor-pointer"
                    >
                      {showPronunciationWords
                        ? isEn
                          ? "Hide words"
                          : "Ẩn danh sách từ"
                        : isEn
                        ? "Show words to click"
                        : "Hiện các từ trong câu"}
                    </button>
                  </div>

                  {(showPronunciationWords || isExactMatch || showFullSentence) && (
                    <div className="flex flex-wrap gap-1.5">
                      {currentWords.map((word, idx) => {
                        const clean = normalizeDictationWord(word);
                        if (!clean) return null;
                        const isLooking = lookingUpWord === clean;
                        const isSelected = activeWordInfo?.word === clean;
                        return (
                          <button
                            key={`${clean}-${idx}`}
                            type="button"
                            onClick={() => void handleLookupWord(word)}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium transition cursor-pointer ${
                              isSelected
                                ? "border-emerald-500 bg-emerald-50 text-emerald-900 dark:border-emerald-600 dark:bg-emerald-950 dark:text-emerald-200"
                                : "border-slate-200 bg-white text-slate-700 hover:border-emerald-400 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                            }`}
                          >
                            {isLooking ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Volume2 className="h-3 w-3 opacity-60" />
                            )}
                            {word.replace(/^[^A-Za-z0-9']+|[^A-Za-z0-9']+$/g, "")}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {activeWordInfo && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs dark:border-emerald-900 dark:bg-slate-950">
                      <div className="flex items-center gap-2">
                        <strong className="text-sm text-slate-900 dark:text-white">
                          {activeWordInfo.word}
                        </strong>
                        {activeWordInfo.phonetic ? (
                          <span className="font-mono text-emerald-700 dark:text-emerald-400">
                            {activeWordInfo.phonetic}
                          </span>
                        ) : (
                          <span className="text-slate-400">
                            ({isEn ? "US TTS fallback" : "Phát âm en-US"})
                          </span>
                        )}
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void handleLookupWord(activeWordInfo.word)}
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                        {isEn ? "Listen" : "Nghe"}
                      </Button>
                    </div>
                  )}
                </div>
              </Card>
            )
          )}
        </div>
      </div>
    </div>
  );
}
