"use client";

import { createPortal } from "react-dom";
import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  CloudRain,
  Coffee,
  Headphones,
  Music,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  SkipForward,
  Users,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useAuthOwnerId } from "@/components/auth-hint-context";
import { playVocabSound } from "@/lib/vocabloop-sound";
import {
  AMBIENT_PRESETS,
  BREAK_PRESET_MINUTES,
  DEFAULT_BREAK_MINUTES,
  DEFAULT_FOCUS_MINUTES,
  FOCUS_PRESET_MINUTES,
  applyAmbientPreset,
  clampDurationMinutes,
  clampLevel,
  getAmbientPreset,
  getCollapsedAmbientBadge,
  getLofiTrackById,
  getNextLofiTrackId,
  getOnieStudyGreeting,
  hasActiveAudioChannel,
  loadStoredAmbientState,
  saveStoredAmbientState,
  type AmbientPresetId,
  type StudyAmbientState,
} from "@/lib/study-ambient";
import { StudyAmbientEngine } from "@/lib/study-ambient-engine";

const POMODORO_STORAGE_KEY = "onielts_study_pomodoro_v1";
const PRESENCE_KEY_STORAGE = "onielts_study_presence_id_v1";

type PomodoroPhase = "focus" | "break";

interface StoredPomodoroState {
  phase: PomodoroPhase;
  focusMinutes: number;
  breakMinutes: number;
  remainingSec: number;
  running: boolean;
  endsAtMs: number | null;
}

function phaseDurationSeconds(
  phase: PomodoroPhase,
  focusMinutes: number,
  breakMinutes: number
): number {
  return (phase === "break" ? breakMinutes : focusMinutes) * 60;
}

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function loadPomodoroState(): StoredPomodoroState {
  const fallback: StoredPomodoroState = {
    phase: "focus",
    focusMinutes: DEFAULT_FOCUS_MINUTES,
    breakMinutes: DEFAULT_BREAK_MINUTES,
    remainingSec: DEFAULT_FOCUS_MINUTES * 60,
    running: false,
    endsAtMs: null,
  };
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(POMODORO_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<StoredPomodoroState>;
    const phase: PomodoroPhase = parsed.phase === "break" ? "break" : "focus";
    const focusMinutes =
      typeof parsed.focusMinutes === "number"
        ? clampDurationMinutes("focus", parsed.focusMinutes)
        : DEFAULT_FOCUS_MINUTES;
    const breakMinutes =
      typeof parsed.breakMinutes === "number"
        ? clampDurationMinutes("break", parsed.breakMinutes)
        : DEFAULT_BREAK_MINUTES;

    if (parsed.running && typeof parsed.endsAtMs === "number") {
      const left = Math.max(0, Math.ceil((parsed.endsAtMs - Date.now()) / 1000));
      if (left > 0) {
        return {
          phase,
          focusMinutes,
          breakMinutes,
          remainingSec: left,
          running: true,
          endsAtMs: parsed.endsAtMs,
        };
      }
      const nextPhase: PomodoroPhase = phase === "focus" ? "break" : "focus";
      const rolled: StoredPomodoroState = {
        phase: nextPhase,
        focusMinutes,
        breakMinutes,
        remainingSec: phaseDurationSeconds(nextPhase, focusMinutes, breakMinutes),
        running: false,
        endsAtMs: null,
      };
      savePomodoroState(rolled);
      return rolled;
    }
    const maxForPhase = phaseDurationSeconds(phase, focusMinutes, breakMinutes);
    const remainingSec =
      typeof parsed.remainingSec === "number" && parsed.remainingSec > 0
        ? Math.min(maxForPhase, Math.floor(parsed.remainingSec))
        : maxForPhase;
    return {
      phase,
      focusMinutes,
      breakMinutes,
      remainingSec,
      running: false,
      endsAtMs: null,
    };
  } catch {
    return fallback;
  }
}

function savePomodoroState(state: StoredPomodoroState) {
  try {
    window.localStorage.setItem(POMODORO_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage failures
  }
}

function getPresenceClientId(): string {
  try {
    const existing = window.sessionStorage.getItem(PRESENCE_KEY_STORAGE);
    if (existing) return existing;
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `learner-${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem(PRESENCE_KEY_STORAGE, generated);
    return generated;
  } catch {
    return `learner-${Math.random().toString(36).slice(2, 10)}`;
  }
}

function sliderTrackBackground(level: number, active: boolean): string {
  const pct = clampLevel(level);
  const fill = active ? "#f59e0b" : "rgba(245, 158, 11, 0.45)";
  return `linear-gradient(to right, ${fill} 0%, ${fill} ${pct}%, rgba(148, 163, 184, 0.28) ${pct}%, rgba(148, 163, 184, 0.28) 100%)`;
}

export default function StudyWithMeWidget({
  en,
  liftBottom = false,
  slot,
}: {
  en: boolean;
  liftBottom?: boolean;
  slot?: HTMLElement | null;
}) {
  const ownerId = useAuthOwnerId();
  const [expanded, setExpanded] = useState(false);
  const timerPanel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!slot || !expanded) return;
    const panel = timerPanel.current;
    panel?.querySelector("button")?.focus();
    function minimize(event: KeyboardEvent) {
      if (event.key === "Escape" && panel?.contains(document.activeElement)) setExpanded(false);
    }
    document.addEventListener("keydown", minimize);
    return () => {
      document.removeEventListener("keydown", minimize);
      requestAnimationFrame(() => slot.querySelector("button")?.focus({ preventScroll: true }));
    };
  }, [slot, expanded]);
  const [onlineCount, setOnlineCount] = useState(1);
  const [currentHour, setCurrentHour] = useState<number>(() => new Date().getHours());
  const [pomodoro, setPomodoro] = useState<StoredPomodoroState>(() => loadPomodoroState());
  const [editingTimer, setEditingTimer] = useState(false);
  const [minutesDraft, setMinutesDraft] = useState<string>("");

  // Persisted mixer settings; never auto-plays until user interacts (`audioSessionActive`).
  const [ambient, setAmbient] = useState<StudyAmbientState>(() => loadStoredAmbientState());
  const [audioSessionActive, setAudioSessionActive] = useState(false);
  const lastRainLevelRef = useRef<number>(Math.max(30, ambient.rainLevel));
  const lastMusicLevelRef = useRef<number>(Math.max(65, ambient.musicLevel));
  const ambientRef = useRef<StudyAmbientState>(ambient);
  const audioActiveRef = useRef<boolean>(audioSessionActive);
  const engineRef = useRef<StudyAmbientEngine | null>(null);

  useEffect(() => {
    ambientRef.current = ambient;
  }, [ambient]);

  useEffect(() => {
    audioActiveRef.current = audioSessionActive;
  }, [audioSessionActive]);

  const getOrCreateEngine = (): StudyAmbientEngine => {
    if (!engineRef.current) {
      engineRef.current = new StudyAmbientEngine({
        onMusicTrackEnded: () => {
          setAmbient((prev) => {
            const next: StudyAmbientState = {
              ...prev,
              trackId: getNextLofiTrackId(prev.trackId),
            };
            saveStoredAmbientState(next);
            engineRef.current?.sync({
              active: audioActiveRef.current,
              muted: next.muted,
              rainLevel: next.rainLevel,
              musicLevel: next.musicLevel,
              trackId: next.trackId,
            });
            return next;
          });
        },
        onPlaybackBlocked: () => {
          setAudioSessionActive(false);
        },
      });
    }
    return engineRef.current;
  };

  // Dispose audio cleanly on unmount (e.g. when entering any exam room).
  useEffect(() => {
    return () => {
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, []);

  const commitAmbient = (next: StudyAmbientState, nextActive: boolean) => {
    if (next.rainLevel > 0) lastRainLevelRef.current = next.rainLevel;
    if (next.musicLevel > 0) lastMusicLevelRef.current = next.musicLevel;
    ambientRef.current = next;
    audioActiveRef.current = nextActive;
    setAmbient(next);
    setAudioSessionActive(nextActive);
    saveStoredAmbientState(next);
    // Sync inside the user-gesture turn so Safari/iOS unlocks AudioContext immediately.
    getOrCreateEngine().sync({
      active: nextActive,
      muted: next.muted,
      rainLevel: next.rainLevel,
      musicLevel: next.musicLevel,
      trackId: next.trackId,
    });
  };

  const handleSelectPreset = (presetId: AmbientPresetId) => {
    const next = applyAmbientPreset(presetId);
    commitAmbient(next, true);
  };

  const handleToggleMasterAudio = () => {
    const currentlyAudible = audioSessionActive && hasActiveAudioChannel(ambient);
    if (currentlyAudible) {
      commitAmbient({ ...ambient, muted: true }, true);
      return;
    }
    const needRestoreLevels = ambient.rainLevel === 0 && ambient.musicLevel === 0;
    const presetDefaults = getAmbientPreset(ambient.preset);
    const next: StudyAmbientState = {
      ...ambient,
      muted: false,
      rainLevel: needRestoreLevels ? presetDefaults.rainLevel : ambient.rainLevel,
      musicLevel: needRestoreLevels ? presetDefaults.musicLevel : ambient.musicLevel,
    };
    commitAmbient(next, true);
  };

  const handleRainSliderChange = (value: number) => {
    const level = clampLevel(value);
    const next: StudyAmbientState = {
      ...ambient,
      rainLevel: level,
      muted: level > 0 ? false : ambient.muted,
    };
    const nextActive = level > 0 ? true : audioSessionActive && next.musicLevel > 0;
    commitAmbient(next, nextActive);
  };

  const handleMusicSliderChange = (value: number) => {
    const level = clampLevel(value);
    const next: StudyAmbientState = {
      ...ambient,
      musicLevel: level,
      muted: level > 0 ? false : ambient.muted,
    };
    const nextActive = level > 0 ? true : audioSessionActive && next.rainLevel > 0;
    commitAmbient(next, nextActive);
  };

  const handleToggleRainChannel = () => {
    const isRainAudible = audioSessionActive && !ambient.muted && ambient.rainLevel > 0;
    if (isRainAudible) {
      handleRainSliderChange(0);
    } else {
      handleRainSliderChange(Math.max(25, lastRainLevelRef.current));
    }
  };

  const handleToggleMusicChannel = () => {
    const isMusicAudible = audioSessionActive && !ambient.muted && ambient.musicLevel > 0;
    if (isMusicAudible) {
      handleMusicSliderChange(0);
    } else {
      handleMusicSliderChange(Math.max(55, lastMusicLevelRef.current));
    }
  };

  const handleNextTrack = () => {
    const nextTrackId = getNextLofiTrackId(ambient.trackId);
    const ensuredMusicLevel =
      ambient.musicLevel > 0 ? ambient.musicLevel : Math.max(65, lastMusicLevelRef.current);
    const next: StudyAmbientState = {
      ...ambient,
      trackId: nextTrackId,
      musicLevel: ensuredMusicLevel,
      muted: false,
    };
    commitAmbient(next, true);
  };

  // MASTER-042: Lazy-load @supabase/supabase-js and open Realtime Presence socket
  // ONLY while the user explicitly opens the Study With Me panel. Disconnect cleanly
  // on close, unmount, or account switch (ownerId change) to stay well within
  // Supabase Free's 200 concurrent connections & 2M messages/month limits.
  useEffect(() => {
    if (!expanded) return;

    let active = true;
    let cleanupChannel: (() => void) | null = null;

    void import("@/lib/supabase/client")
      .then(({ createSupabaseBrowserClient, isSupabaseClientConfigured }) => {
        if (!active || !isSupabaseClientConfigured()) return;
        const sb = createSupabaseBrowserClient();
        if (!sb) return;

        // POST-038: Never broadcast raw Supabase user UUID over public Realtime Presence channel.
        const presenceId = getPresenceClientId();
        const channel = sb.channel("study-room:global", {
          config: { presence: { key: presenceId } },
        });

        cleanupChannel = () => {
          try {
            void channel.untrack().catch(() => {});
          } catch {
            // ignore untrack errors
          }
          try {
            void sb.removeChannel(channel);
          } catch {
            // ignore cleanup errors
          }
        };

        try {
          channel
            .on("presence", { event: "sync" }, () => {
              if (!active) return;
              const state = channel.presenceState();
              const count = Object.keys(state).length;
              setOnlineCount(Math.max(1, count));
            })
            .subscribe(async (status) => {
              if (status === "SUBSCRIBED" && active) {
                try {
                  await channel.track({ joinedAt: new Date().toISOString() });
                } catch {
                  // silent fallback
                }
              }
            });
        } catch {
          // silent fallback when Realtime is unavailable
        }
      })
      .catch(() => {
        // silent fallback if client chunk fails to load
      });

    return () => {
      active = false;
      cleanupChannel?.();
      cleanupChannel = null;
    };
  }, [expanded, ownerId]);

  // Refresh local hour gently while expanded so Onie's greeting stays accurate across midnight/morning.
  useEffect(() => {
    if (!expanded) return;
    const syncHour = () => setCurrentHour(new Date().getHours());
    syncHour();
    const timer = window.setInterval(syncHour, 60_000);
    return () => window.clearInterval(timer);
  }, [expanded]);

  // Pomodoro tick interval
  useEffect(() => {
    if (!pomodoro.running || !pomodoro.endsAtMs) return;
    const endsAt = pomodoro.endsAtMs;
    const interval = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      if (left <= 0) {
        playVocabSound("finish", true);
        setPomodoro((prev) => {
          const nextPhase: PomodoroPhase = prev.phase === "focus" ? "break" : "focus";
          const next: StoredPomodoroState = {
            ...prev,
            phase: nextPhase,
            remainingSec: phaseDurationSeconds(
              nextPhase,
              prev.focusMinutes,
              prev.breakMinutes
            ),
            running: false,
            endsAtMs: null,
          };
          savePomodoroState(next);
          return next;
        });
      } else {
        setPomodoro((prev) => (prev.remainingSec === left ? prev : { ...prev, remainingSec: left }));
      }
    }, 500);
    return () => window.clearInterval(interval);
  }, [pomodoro.running, pomodoro.endsAtMs]);

  const togglePomodoro = () => {
    setEditingTimer(false);
    setPomodoro((prev) => {
      const next: StoredPomodoroState = prev.running
        ? {
            ...prev,
            running: false,
            endsAtMs: null,
          }
        : {
            ...prev,
            running: true,
            endsAtMs: Date.now() + Math.max(1, prev.remainingSec) * 1000,
          };
      savePomodoroState(next);
      return next;
    });
  };

  const resetPomodoro = (targetPhase?: PomodoroPhase) => {
    setPomodoro((prev) => {
      const phase = targetPhase ?? prev.phase;
      const next: StoredPomodoroState = {
        ...prev,
        phase,
        remainingSec: phaseDurationSeconds(phase, prev.focusMinutes, prev.breakMinutes),
        running: false,
        endsAtMs: null,
      };
      savePomodoroState(next);
      if (editingTimer) {
        setMinutesDraft(String(phase === "break" ? prev.breakMinutes : prev.focusMinutes));
      }
      return next;
    });
  };

  const openTimerEditor = () => {
    if (editingTimer) {
      setEditingTimer(false);
      return;
    }
    const activeMinutes =
      pomodoro.phase === "break" ? pomodoro.breakMinutes : pomodoro.focusMinutes;
    setMinutesDraft(String(activeMinutes));
    setEditingTimer(true);
  };

  const applyCustomMinutes = (minutesValue: number) => {
    setPomodoro((prev) => {
      const clamped = clampDurationMinutes(prev.phase, minutesValue);
      const focusMinutes = prev.phase === "focus" ? clamped : prev.focusMinutes;
      const breakMinutes = prev.phase === "break" ? clamped : prev.breakMinutes;
      const next: StoredPomodoroState = {
        ...prev,
        focusMinutes,
        breakMinutes,
        remainingSec: clamped * 60,
        running: false,
        endsAtMs: null,
      };
      savePomodoroState(next);
      return next;
    });
    setEditingTimer(false);
  };

  const handleCustomMinutesSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const parsed = Number(minutesDraft);
    applyCustomMinutes(parsed);
  };

  // Keep StudyWithMeWidget anchored bottom-left on BOTH mobile & desktop so it sits on
  // the opposite side from HomeMascot (bottom-right) and right-side toasts, while lifting
  // cleanly above FloatingChat (bottom-left) when liftBottom is true.
  const positionClass = liftBottom
    ? "left-3 sm:left-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] sm:bottom-28"
    : "left-3 sm:left-4 bottom-[calc(0.9rem+env(safe-area-inset-bottom))] sm:bottom-4";

  const isAudible = audioSessionActive && hasActiveAudioChannel(ambient);
  const rainAudible = isAudible && ambient.rainLevel > 0;
  const musicAudible = isAudible && ambient.musicLevel > 0;
  const collapsedTimerLabel = formatClock(pomodoro.remainingSec);
  const ambientShortLabel = getCollapsedAmbientBadge(ambient, audioSessionActive, en);
  const activePreset = getAmbientPreset(ambient.preset);
  const currentTrack = getLofiTrackById(ambient.trackId);
  const isCustomMix =
    ambient.rainLevel !== activePreset.rainLevel ||
    ambient.musicLevel !== activePreset.musicLevel;
  const onieSubtitle =
    onlineCount >= 2
      ? en
        ? `${onlineCount} learners focusing now`
        : `${onlineCount} bạn đang cùng tập trung`
      : getOnieStudyGreeting(currentHour, pomodoro.phase, en, pomodoro.breakMinutes);

  if (!expanded) {
    const hoverTitle =
      onlineCount >= 2
        ? en
          ? `${onlineCount} studying together`
          : `${onlineCount} bạn đang cùng cày đề`
        : en
        ? "Study With Onie"
        : "Ngồi học cùng Onie";
    const fullAriaLabel = en
      ? `Study With Onie (${pomodoro.phase === "break" ? "Break" : "Focus"} ${collapsedTimerLabel}${ambientShortLabel ? ` · ${ambientShortLabel}` : ""})`
      : `Ngồi học cùng Onie (${pomodoro.phase === "break" ? "Nghỉ" : "Tập trung"} ${collapsedTimerLabel}${ambientShortLabel ? ` · ${ambientShortLabel}` : ""})`;

    const launcher = (
      <div className={slot ? "print:hidden" : `fixed ${positionClass} z-30 print:hidden`}>
        <div className="group relative flex items-center">
          <button
            type="button"
            onClick={() => setExpanded(true)}
            aria-expanded={false}
            aria-label={slot ? undefined : fullAriaLabel}
            aria-describedby={slot ? "home-study-timer-description" : undefined}
            title={
              ambientShortLabel ? `${hoverTitle} · ${ambientShortLabel}` : hoverTitle
            }
            className={`flex min-w-[66px] flex-col items-center justify-center gap-1 rounded-2xl border bg-white/95 px-2.5 py-2 text-xs font-bold text-slate-800 shadow-lg backdrop-blur-md transition hover:scale-[1.03] dark:bg-slate-900/95 dark:text-slate-100 cursor-pointer ${
              isAudible
                ? "border-amber-300/90 hover:border-amber-400 dark:border-amber-700/80 dark:hover:border-amber-500"
                : "border-emerald-200/90 hover:border-emerald-400 dark:border-emerald-800/80 dark:hover:border-emerald-600"
            }`}
          >
            {slot && <span>{en ? "Focus timer" : "Hẹn giờ học"}{" "}</span>}
            <span className="flex items-center gap-1.5">
              <span className="relative flex h-2 w-2 shrink-0">
                <span
                  className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${
                    isAudible ? "bg-amber-400" : "bg-emerald-400"
                  }`}
                />
                <span
                  className={`relative inline-flex h-2 w-2 rounded-full ${
                    isAudible ? "bg-amber-500" : "bg-emerald-500"
                  }`}
                />
              </span>
              <Headphones
                className={`h-4 w-4 shrink-0 ${
                  isAudible
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-emerald-700 dark:text-emerald-400"
                }`}
              />
            </span>
            <span
              className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-extrabold leading-none tabular-nums ${
                pomodoro.phase === "break"
                  ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                  : isAudible
                  ? "bg-amber-50 text-amber-700 dark:bg-amber-950/80 dark:text-amber-300"
                  : "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
              }`}
            >
              {collapsedTimerLabel}
            </span>
          </button>

          {slot && <span className="sr-only" id="home-study-timer-description">{fullAriaLabel}</span>}
          {/* Hover tooltip revealed cleanly beside compact dock on desktop */}
          <span
            role="tooltip"
            className="pointer-events-none absolute left-full ml-2 hidden whitespace-nowrap rounded-xl border border-slate-200/90 bg-white/95 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 opacity-0 shadow-md backdrop-blur-md transition duration-150 group-hover:opacity-100 group-focus-within:opacity-100 sm:inline-flex items-center gap-1.5 dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-200"
          >
            <span>{hoverTitle}</span>
            {ambientShortLabel && (
              <span className="text-amber-600 dark:text-amber-400">
                · {ambientShortLabel}
              </span>
            )}
          </span>
        </div>
      </div>
    );
    return slot ? createPortal(launcher, slot) : launcher;
  }

  return (
    <aside
      ref={timerPanel}
      data-home-timer={slot ? "" : undefined}
      aria-label={en ? "Study With Me" : "Góc Ngồi học chung"}
      className={`fixed ${positionClass} z-40 w-[258px] max-w-[calc(100vw-1.5rem)] max-h-[calc(100svh-5rem)] overflow-y-auto rounded-2xl border border-slate-200/90 bg-white/96 shadow-xl backdrop-blur-xl dark:border-slate-800/90 dark:bg-[#14171d]/96 print:hidden`}
    >
      {/* Compact header with Onie's time-aware companion note */}
      <div className="flex items-center justify-between gap-1.5 border-b border-emerald-100/90 bg-emerald-50/75 px-3 py-2 dark:border-slate-800/90 dark:bg-emerald-950/25">
        <div className="flex items-center gap-2 min-w-0">
          <div className="h-7 w-7 shrink-0 overflow-hidden rounded-lg border border-emerald-200 bg-white p-0.5 dark:border-emerald-800/80 dark:bg-slate-950">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={
                pomodoro.phase === "break"
                  ? "/images/mascot/milk-tea.webp?v=3"
                  : "/images/mascot/reading.webp?v=3"
              }
              alt="Onie studying"
              className="h-full w-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="truncate text-xs font-extrabold leading-tight text-slate-900 dark:text-slate-100">
                {en ? "Study · Onie" : "Học cùng Onie"}
              </p>
              {onlineCount >= 2 ? (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100/90 px-1.5 py-0.5 text-[10px] font-bold leading-none text-emerald-700 dark:bg-emerald-950/80 dark:text-emerald-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  <Users className="h-2.5 w-2.5" />
                  {onlineCount}
                </span>
              ) : (
                <span
                  aria-hidden="true"
                  className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500"
                />
              )}
            </div>
            <p className="truncate text-[10.5px] font-medium leading-tight text-emerald-700/90 dark:text-emerald-300/85">
              {onieSubtitle}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setExpanded(false)}
          aria-label={en ? "Minimize" : "Thu gọn"}
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-white/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Compact body: Single-strip Pomodoro + Rain & Lofi Mixer */}
      <div className="p-3 space-y-2.5">
        {/* Unified Pomodoro strip (click clock to customize minutes) */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-1.5 rounded-xl border border-slate-200/80 bg-slate-50/85 px-2 py-1.5 dark:border-slate-800/90 dark:bg-slate-900/70">
            <div className="inline-flex rounded-lg bg-slate-200/75 p-0.5 text-[10px] font-bold dark:bg-slate-800">
              <button
                type="button"
                onClick={() => resetPomodoro("focus")}
                className={`rounded-md px-1.5 py-1 transition cursor-pointer ${
                  pomodoro.phase === "focus"
                    ? "bg-emerald-600 text-white shadow-2xs"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                {pomodoro.focusMinutes}
                {en ? "m" : "p"}
              </button>
              <button
                type="button"
                onClick={() => resetPomodoro("break")}
                className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-1 transition cursor-pointer ${
                  pomodoro.phase === "break"
                    ? "bg-amber-500 text-white shadow-2xs"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                <Coffee className="h-2.5 w-2.5" />
                {pomodoro.breakMinutes}
                {en ? "m" : "p"}
              </button>
            </div>

            <button
              type="button"
              onClick={openTimerEditor}
              aria-expanded={editingTimer}
              aria-label={en ? "Edit timer duration" : "Chỉnh số phút đồng hồ"}
              title={en ? "Click to change duration" : "Bấm để chỉnh số phút"}
              className={`group inline-flex items-center gap-1 rounded-lg px-1 py-0.5 font-mono text-[15px] font-extrabold tracking-tight tabular-nums transition cursor-pointer ${
                editingTimer
                  ? "bg-emerald-100/90 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                  : "text-slate-900 hover:bg-slate-200/70 dark:text-white dark:hover:bg-slate-800"
              }`}
            >
              <span>{formatClock(pomodoro.remainingSec)}</span>
              <Pencil className="h-2.5 w-2.5 text-slate-400 transition group-hover:text-emerald-600 dark:text-slate-500 dark:group-hover:text-emerald-400" />
            </button>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={togglePomodoro}
                aria-label={pomodoro.running ? (en ? "Pause" : "Tạm dừng") : (en ? "Start" : "Bắt đầu")}
                className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-600 text-white shadow-2xs transition hover:bg-emerald-700 cursor-pointer"
              >
                {pomodoro.running ? (
                  <Pause className="h-3 w-3" />
                ) : (
                  <Play className="h-3 w-3" />
                )}
              </button>
              <button
                type="button"
                onClick={() => resetPomodoro()}
                aria-label={en ? "Reset timer" : "Đặt lại"}
                className="inline-flex h-6 w-6 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:border-emerald-400 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
            </div>
          </div>

          {/* Collapsible compact duration editor */}
          {editingTimer && (
            <form
              onSubmit={handleCustomMinutesSubmit}
              className="space-y-1.5 rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-2 dark:border-slate-700/80 dark:bg-slate-900/90"
            >
              <div className="flex items-center gap-1">
                {(pomodoro.phase === "break"
                  ? BREAK_PRESET_MINUTES
                  : FOCUS_PRESET_MINUTES
                ).map((mins) => {
                  const activeMins =
                    pomodoro.phase === "break"
                      ? pomodoro.breakMinutes
                      : pomodoro.focusMinutes;
                  const isCurrent = activeMins === mins;
                  return (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => applyCustomMinutes(mins)}
                      className={`flex-1 rounded-lg py-1 font-mono text-[10.5px] font-bold transition cursor-pointer ${
                        isCurrent
                          ? "bg-emerald-600 text-white shadow-2xs"
                          : "bg-white text-slate-600 ring-1 ring-slate-200/80 hover:text-emerald-700 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700 dark:hover:text-emerald-300"
                      }`}
                    >
                      {mins}
                      {en ? "m" : "p"}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center justify-between gap-1.5">
                <label
                  htmlFor="study-pomodoro-minutes-input"
                  className="text-[10.5px] font-semibold text-slate-600 dark:text-slate-400"
                >
                  {pomodoro.phase === "break"
                    ? en
                      ? "Break (1–60m)"
                      : "Nghỉ (1–60p)"
                    : en
                    ? "Focus (1–180m)"
                    : "Học (1–180p)"}
                </label>
                <div className="flex items-center gap-1">
                  <input
                    id="study-pomodoro-minutes-input"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={pomodoro.phase === "break" ? 60 : 180}
                    value={minutesDraft}
                    onChange={(e) => setMinutesDraft(e.target.value)}
                    aria-label={en ? "Custom minutes" : "Nhập số phút"}
                    className="w-13 rounded-lg border border-slate-300 bg-white px-1.5 py-0.5 text-center font-mono text-xs font-bold text-slate-900 outline-none focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <button
                    type="submit"
                    aria-label={en ? "Save duration" : "Lưu số phút"}
                    className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-600 text-white transition hover:bg-emerald-700 cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>

        {/* Compact Rain & Lofi Mixer */}
        <div className="space-y-2 border-t border-slate-200/80 pt-2.5 dark:border-slate-800/80">
          {/* Sounds Header + Master Mute/Play toggle */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <h3 className="text-xs font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
                {en ? "Sounds" : "Âm thanh"}
              </h3>
              {isAudible && (
                <span
                  aria-hidden="true"
                  className="inline-flex h-1.5 w-1.5 rounded-full bg-amber-500 shadow-[0_0_6px_rgba(245,158,11,0.8)]"
                />
              )}
            </div>
            <button
              type="button"
              onClick={handleToggleMasterAudio}
              aria-label={
                isAudible
                  ? en
                    ? "Mute sounds"
                    : "Tắt âm thanh"
                  : en
                  ? "Play sounds"
                  : "Bật âm thanh"
              }
              title={
                isAudible
                  ? en
                    ? "Mute sounds"
                    : "Tắt âm thanh"
                  : en
                  ? "Play sounds"
                  : "Bật âm thanh"
              }
              className={`inline-flex h-6 items-center gap-1 rounded-lg px-2 text-[11px] font-bold transition cursor-pointer ${
                isAudible
                  ? "bg-amber-500/12 text-amber-700 hover:bg-amber-500/20 dark:bg-amber-400/15 dark:text-amber-300 dark:hover:bg-amber-400/25"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
              }`}
            >
              {isAudible ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <>
                  <VolumeX className="h-3 w-3" />
                  <span>{en ? "Play" : "Phát"}</span>
                </>
              )}
            </button>
          </div>

          {/* 3-segment preset switcher */}
          <div
            role="group"
            aria-label={en ? "Soundtrack presets" : "Chế độ nhạc nền"}
            className="grid grid-cols-3 gap-0.5 rounded-xl border border-slate-200/80 bg-slate-100/90 p-0.5 dark:border-slate-800/90 dark:bg-[#0b0d11]"
          >
            {AMBIENT_PRESETS.map((preset) => {
              const selected = ambient.preset === preset.id && !isCustomMix;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={selected}
                  title={en ? preset.descEn : preset.descVi}
                  onClick={() => handleSelectPreset(preset.id)}
                  className={`rounded-lg px-1.5 py-1.5 text-[10.5px] font-bold leading-tight transition cursor-pointer ${
                    selected
                      ? "bg-white text-amber-700 shadow-2xs ring-1 ring-amber-200/90 dark:bg-[#19202a] dark:text-amber-300 dark:ring-amber-400/20"
                      : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
                >
                  {en ? preset.labelEn : preset.labelVi}
                </button>
              );
            })}
          </div>

          {/* 2-channel Mixer Sliders: Rain + Lofi */}
          <div className="space-y-2 pt-0.5">
            {/* Channel 1: Rain */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleToggleRainChannel}
                aria-label={en ? "Toggle rain sound" : "Bật hoặc tắt tiếng mưa"}
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg transition cursor-pointer ${
                  rainAudible
                    ? "bg-amber-500/12 text-amber-600 dark:bg-amber-400/12 dark:text-amber-400"
                    : "text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:text-slate-500 dark:hover:bg-slate-800/80 dark:hover:text-slate-300"
                }`}
              >
                <CloudRain className="h-3.5 w-3.5" />
              </button>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between text-[11px] leading-none">
                  <label
                    htmlFor="study-ambient-rain-slider"
                    className={`font-semibold ${
                      rainAudible
                        ? "text-slate-800 dark:text-slate-200"
                        : "text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    {en ? "Rain" : "Mưa"}
                  </label>
                  <span className="font-mono text-[10px] font-bold tabular-nums text-slate-500 dark:text-slate-400">
                    {ambient.rainLevel}
                  </span>
                </div>
                <input
                  id="study-ambient-rain-slider"
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={ambient.rainLevel}
                  onChange={(e) => handleRainSliderChange(Number(e.target.value))}
                  aria-label={en ? "Rain volume" : "Âm lượng mưa"}
                  style={{
                    background: sliderTrackBackground(ambient.rainLevel, rainAudible),
                  }}
                  className="study-ambient-slider block w-full cursor-pointer"
                />
              </div>
            </div>

            {/* Channel 2: Lofi Music + Now Playing & Next Track */}
            <div className="flex items-start gap-2">
              <button
                type="button"
                onClick={handleToggleMusicChannel}
                aria-label={en ? "Toggle Lofi music" : "Bật hoặc tắt nhạc Lofi"}
                className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg transition cursor-pointer ${
                  musicAudible
                    ? "bg-amber-500/12 text-amber-600 dark:bg-amber-400/12 dark:text-amber-400"
                    : "text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:text-slate-500 dark:hover:bg-slate-800/80 dark:hover:text-slate-300"
                }`}
              >
                <Music className="h-3.5 w-3.5" />
              </button>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between text-[11px] leading-none">
                  <label
                    htmlFor="study-ambient-lofi-slider"
                    className={`font-semibold ${
                      musicAudible
                        ? "text-slate-800 dark:text-slate-200"
                        : "text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    {en ? "Lofi" : "Nhạc Lofi"}
                  </label>
                  <span className="font-mono text-[10px] font-bold tabular-nums text-slate-500 dark:text-slate-400">
                    {ambient.musicLevel}
                  </span>
                </div>
                <input
                  id="study-ambient-lofi-slider"
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={ambient.musicLevel}
                  onChange={(e) => handleMusicSliderChange(Number(e.target.value))}
                  aria-label={en ? "Lofi volume" : "Âm lượng nhạc Lofi"}
                  style={{
                    background: sliderTrackBackground(ambient.musicLevel, musicAudible),
                  }}
                  className="study-ambient-slider block w-full cursor-pointer"
                />
                <div className="flex items-center justify-between gap-1.5">
                  <span className="truncate text-[10.5px] italic text-slate-500 dark:text-slate-400">
                    ♪ {currentTrack.title}
                  </span>
                  <button
                    type="button"
                    onClick={handleNextTrack}
                    aria-label={en ? "Next Lofi track" : "Chuyển bài Lofi"}
                    title={en ? "Next Lofi track" : "Chuyển bài Lofi"}
                    className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-slate-500 transition hover:bg-slate-100 hover:text-amber-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-amber-300 cursor-pointer"
                  >
                    <SkipForward className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}
