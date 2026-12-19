"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  CloudRain,
  Coffee,
  Headphones,
  Music,
  Pause,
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
  applyAmbientPreset,
  clampLevel,
  getAmbientPreset,
  getCollapsedAmbientBadge,
  getLofiTrackById,
  getNextLofiTrackId,
  hasActiveAudioChannel,
  loadStoredAmbientState,
  saveStoredAmbientState,
  type AmbientPresetId,
  type StudyAmbientState,
} from "@/lib/study-ambient";
import { StudyAmbientEngine } from "@/lib/study-ambient-engine";

const POMODORO_STORAGE_KEY = "onielts_study_pomodoro_v1";
const PRESENCE_KEY_STORAGE = "onielts_study_presence_id_v1";
const FOCUS_SECONDS = 25 * 60;
const BREAK_SECONDS = 5 * 60;

type PomodoroPhase = "focus" | "break";

interface StoredPomodoroState {
  phase: PomodoroPhase;
  remainingSec: number;
  running: boolean;
  endsAtMs: number | null;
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
    remainingSec: FOCUS_SECONDS,
    running: false,
    endsAtMs: null,
  };
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(POMODORO_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<StoredPomodoroState>;
    const phase: PomodoroPhase = parsed.phase === "break" ? "break" : "focus";
    if (parsed.running && typeof parsed.endsAtMs === "number") {
      const left = Math.max(0, Math.ceil((parsed.endsAtMs - Date.now()) / 1000));
      if (left > 0) {
        return { phase, remainingSec: left, running: true, endsAtMs: parsed.endsAtMs };
      }
      const rolled: StoredPomodoroState = {
        phase: phase === "focus" ? "break" : "focus",
        remainingSec: phase === "focus" ? BREAK_SECONDS : FOCUS_SECONDS,
        running: false,
        endsAtMs: null,
      };
      savePomodoroState(rolled);
      return rolled;
    }
    const maxForPhase = phase === "focus" ? FOCUS_SECONDS : BREAK_SECONDS;
    const remainingSec =
      typeof parsed.remainingSec === "number" && parsed.remainingSec > 0
        ? Math.min(maxForPhase, Math.floor(parsed.remainingSec))
        : maxForPhase;
    return { phase, remainingSec, running: false, endsAtMs: null };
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
}: {
  en: boolean;
  liftBottom?: boolean;
}) {
  const ownerId = useAuthOwnerId();
  const [expanded, setExpanded] = useState(false);
  const [onlineCount, setOnlineCount] = useState(1);
  const [pomodoro, setPomodoro] = useState<StoredPomodoroState>(() => loadPomodoroState());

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

        const presenceId = `${ownerId}:${getPresenceClientId()}`;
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
            phase: nextPhase,
            remainingSec: nextPhase === "focus" ? FOCUS_SECONDS : BREAK_SECONDS,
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
        phase,
        remainingSec: phase === "focus" ? FOCUS_SECONDS : BREAK_SECONDS,
        running: false,
        endsAtMs: null,
      };
      savePomodoroState(next);
      return next;
    });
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
  const moodCaption = isCustomMix
    ? en
      ? "Custom blend of rain and Lofi beats tuned to your focus."
      : "Bản phối riêng của bạn — tự do cân chỉnh mưa và nhạc Lofi."
    : en
    ? activePreset.descEn
    : activePreset.descVi;

  if (!expanded) {
    return (
      <div className={`fixed ${positionClass} z-30 print:hidden`}>
        <button
          type="button"
          onClick={() => setExpanded(true)}
          aria-expanded={false}
          aria-label={
            en
              ? `Study With Onie (${pomodoro.phase === "break" ? "Break" : "Focus"} ${collapsedTimerLabel})`
              : `Ngồi học cùng Onie (${pomodoro.phase === "break" ? "Nghỉ" : "Tập trung"} ${collapsedTimerLabel})`
          }
          className="group inline-flex min-h-11 items-center gap-1.5 sm:gap-2 rounded-full border border-emerald-200/90 bg-white/95 px-2.5 sm:px-3.5 py-2 text-xs font-bold text-slate-800 shadow-lg backdrop-blur-md transition hover:scale-[1.02] hover:border-emerald-400 dark:border-emerald-800/80 dark:bg-slate-900/95 dark:text-slate-100 cursor-pointer"
        >
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
          </span>
          <Headphones className="h-4 w-4 sm:h-3.5 sm:w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
          <span className="hidden sm:inline">
            {onlineCount >= 2
              ? en
                ? `${onlineCount} studying together`
                : `${onlineCount} bạn đang cùng cày đề`
              : en
              ? "Study With Onie"
              : "Ngồi học cùng Onie"}
          </span>
          <span
            className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-extrabold tabular-nums ${
              pomodoro.phase === "break"
                ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                : "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
            }`}
          >
            {collapsedTimerLabel}
            {ambientShortLabel ? ` · ${ambientShortLabel}` : ""}
          </span>
        </button>
      </div>
    );
  }

  return (
    <aside
      aria-label={en ? "Study With Me" : "Góc Ngồi học chung"}
      className={`fixed ${positionClass} z-40 w-[324px] max-w-[calc(100vw-1.5rem)] max-h-[calc(100svh-6rem)] overflow-y-auto rounded-3xl border border-slate-200/90 bg-white/96 shadow-2xl backdrop-blur-xl dark:border-slate-800/90 dark:bg-[#14171d]/96 print:hidden`}
    >
      {/* Header with Onie */}
      <div className="flex items-center justify-between gap-2 border-b border-emerald-100/90 bg-emerald-50/75 px-4 py-3 dark:border-slate-800/90 dark:bg-emerald-950/25">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-9 w-9 shrink-0 overflow-hidden rounded-xl border border-emerald-200 bg-white p-0.5 dark:border-emerald-800/80 dark:bg-slate-950">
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
            <p className="truncate text-xs font-extrabold text-slate-900 dark:text-slate-100">
              {en ? "Study With Me · Onie" : "Ngồi học chung cùng Onie"}
            </p>
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
              <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
              <Users className="h-3 w-3" />
              {onlineCount >= 2
                ? en
                  ? `${onlineCount} learners online`
                  : `${onlineCount} bạn đang cùng cày đề`
                : en
                ? "Quiet focus room · Onie is here"
                : "Phòng tập trung yên tĩnh cùng Onie"}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setExpanded(false)}
          aria-label={en ? "Minimize" : "Thu gọn"}
          className="rounded-xl p-1.5 text-slate-500 transition hover:bg-white/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Body: Pomodoro 25/5 + Rain & Lofi Mixer */}
      <div className="p-4 space-y-4">
        {/* Pomodoro block */}
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 text-xs font-bold dark:bg-slate-900/90">
            <button
              type="button"
              onClick={() => resetPomodoro("focus")}
              className={`rounded-lg py-1.5 transition cursor-pointer ${
                pomodoro.phase === "focus"
                  ? "bg-emerald-600 text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              {en ? "Focus 25m" : "Tập trung 25p"}
            </button>
            <button
              type="button"
              onClick={() => resetPomodoro("break")}
              className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 transition cursor-pointer ${
                pomodoro.phase === "break"
                  ? "bg-amber-500 text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              <Coffee className="h-3.5 w-3.5" />
              {en ? "Break 5m" : "Nghỉ 5p"}
            </button>
          </div>

          <div className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-slate-50/80 px-4 py-2.5 dark:border-slate-800/90 dark:bg-slate-900/70">
            <span className="font-mono text-2xl font-extrabold tracking-tight tabular-nums text-slate-900 dark:text-white">
              {formatClock(pomodoro.remainingSec)}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={togglePomodoro}
                aria-label={pomodoro.running ? (en ? "Pause" : "Tạm dừng") : (en ? "Start" : "Bắt đầu")}
                className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs transition hover:bg-emerald-700 cursor-pointer"
              >
                {pomodoro.running ? (
                  <Pause className="h-3.5 w-3.5" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => resetPomodoro()}
                aria-label={en ? "Reset timer" : "Đặt lại"}
                className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:border-emerald-400 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Rain & Lofi Mixer (tailored from reference Sounds UI) */}
        <div className="space-y-3 border-t border-slate-200/80 pt-3.5 dark:border-slate-800/80">
          {/* Sounds Header + Master Mute/Play toggle */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
                {en ? "Sounds" : "Âm thanh"}
              </h3>
              {isAudible && (
                <span
                  aria-hidden="true"
                  className="inline-flex h-2 w-2 rounded-full bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.75)]"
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
              className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                isAudible
                  ? "bg-amber-500/12 text-amber-700 hover:bg-amber-500/20 dark:bg-amber-400/15 dark:text-amber-300 dark:hover:bg-amber-400/25"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
              }`}
            >
              {isAudible ? (
                <Volume2 className="h-4 w-4" />
              ) : (
                <>
                  <VolumeX className="h-3.5 w-3.5" />
                  <span>{en ? "Play" : "Phát"}</span>
                </>
              )}
            </button>
          </div>

          {/* Soundtrack preset switcher */}
          <div className="space-y-2">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {en ? "Your soundtrack" : "Nhạc nền của bạn"}
            </p>
            <div
              role="group"
              aria-label={en ? "Soundtrack presets" : "Chế độ nhạc nền"}
              className="grid grid-cols-3 gap-1 rounded-2xl border border-slate-200/80 bg-slate-100/90 p-1 dark:border-slate-800/90 dark:bg-[#0b0d11]"
            >
              {AMBIENT_PRESETS.map((preset) => {
                const selected = ambient.preset === preset.id && !isCustomMix;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => handleSelectPreset(preset.id)}
                    className={`rounded-xl px-2 py-2 text-[11px] font-bold leading-tight transition cursor-pointer ${
                      selected
                        ? "bg-white text-amber-700 shadow-xs ring-1 ring-amber-200/90 dark:bg-[#19202a] dark:text-amber-300 dark:ring-amber-400/20"
                        : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                    }`}
                  >
                    {en ? preset.labelEn : preset.labelVi}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              {moodCaption}
            </p>
          </div>

          {/* 2-channel Mixer Sliders: Rain + Lofi */}
          <div className="space-y-3.5 pt-1">
            {/* Channel 1: Rain */}
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleToggleRainChannel}
                aria-label={en ? "Toggle rain sound" : "Bật hoặc tắt tiếng mưa"}
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition cursor-pointer ${
                  rainAudible
                    ? "bg-amber-500/12 text-amber-600 dark:bg-amber-400/12 dark:text-amber-400"
                    : "text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:text-slate-500 dark:hover:bg-slate-800/80 dark:hover:text-slate-300"
                }`}
              >
                <CloudRain className="h-[18px] w-[18px]" />
              </button>
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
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
                  <span className="font-mono text-[11px] font-bold tabular-nums text-slate-500 dark:text-slate-400">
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
                  className="study-ambient-slider w-full cursor-pointer"
                />
              </div>
            </div>

            {/* Channel 2: Lofi Music + Now Playing & Next Track */}
            <div className="flex items-start gap-3">
              <button
                type="button"
                onClick={handleToggleMusicChannel}
                aria-label={en ? "Toggle Lofi music" : "Bật hoặc tắt nhạc Lofi"}
                className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition cursor-pointer ${
                  musicAudible
                    ? "bg-amber-500/12 text-amber-600 dark:bg-amber-400/12 dark:text-amber-400"
                    : "text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:text-slate-500 dark:hover:bg-slate-800/80 dark:hover:text-slate-300"
                }`}
              >
                <Music className="h-[18px] w-[18px]" />
              </button>
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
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
                  <span className="font-mono text-[11px] font-bold tabular-nums text-slate-500 dark:text-slate-400">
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
                  className="study-ambient-slider w-full cursor-pointer"
                />
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <span className="truncate text-[11px] italic text-slate-500 dark:text-slate-400">
                    ♪ {currentTrack.title}
                  </span>
                  <button
                    type="button"
                    onClick={handleNextTrack}
                    aria-label={en ? "Next Lofi track" : "Chuyển bài Lofi"}
                    title={en ? "Next Lofi track" : "Chuyển bài Lofi"}
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-amber-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-amber-300 cursor-pointer"
                  >
                    <SkipForward className="h-3.5 w-3.5" />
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
