"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  CloudRain,
  Coffee,
  Headphones,
  Pause,
  Play,
  RotateCcw,
  Users,
  Volume2,
  VolumeX,
  Waves,
  X,
} from "lucide-react";
import { useAuthOwnerId } from "@/components/auth-hint-context";
import { playVocabSound } from "@/lib/vocabloop-sound";

const POMODORO_STORAGE_KEY = "onielts_study_pomodoro_v1";
const PRESENCE_KEY_STORAGE = "onielts_study_presence_id_v1";
const FOCUS_SECONDS = 25 * 60;
const BREAK_SECONDS = 5 * 60;

type PomodoroPhase = "focus" | "break";
type AmbientKind = "off" | "rain" | "brown";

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

interface AmbientNodes {
  ctx: AudioContext;
  gain: GainNode;
  source: AudioBufferSourceNode;
  lfo?: OscillatorNode;
}

function startAmbientAudio(kind: Exclude<AmbientKind, "off">, volume: number): AmbientNodes | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;

  try {
    const ctx = new Ctor();
    const bufferSize = ctx.sampleRate * 4;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const output = buffer.getChannelData(0);

    if (kind === "brown") {
      // Smooth Brown noise (integrated white noise)
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i += 1) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.02 * white) / 1.02;
        output[i] = lastOut * 3.2;
      }
    } else {
      // Soft Rain noise (pink-like noise with gentle micro-droplet shimmer)
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < bufferSize; i += 1) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + white * 0.099046;
        b1 = 0.963 * b1 + white * 0.2965164;
        b2 = 0.57 * b2 + white * 1.0526913;
        output[i] = (b0 + b1 + b2 + white * 0.1848) * 0.14;
      }
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = kind === "rain" ? "bandpass" : "lowpass";
    filter.frequency.value = kind === "rain" ? 1150 : 340;
    filter.Q.value = kind === "rain" ? 0.55 : 0.7;

    const gain = ctx.createGain();
    gain.gain.value = Math.max(0.02, Math.min(0.45, volume));

    let lfo: OscillatorNode | undefined;
    if (kind === "rain") {
      // Subtle slow swell so rain feels organic
      lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.12;
      lfoGain.gain.value = 0.03;
      lfo.connect(lfoGain);
      lfoGain.connect(gain.gain);
      lfo.start();
    }

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start();

    return { ctx, gain, source, lfo };
  } catch {
    return null;
  }
}

function stopAmbientAudio(nodes: AmbientNodes | null) {
  if (!nodes) return;
  try {
    nodes.lfo?.stop();
    nodes.source.stop();
    void nodes.ctx.close().catch(() => {});
  } catch {
    // ignore cleanup failures
  }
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
  const [ambient, setAmbient] = useState<AmbientKind>("off");
  const [volume, setVolume] = useState(0.22);
  const ambientNodesRef = useRef<AmbientNodes | null>(null);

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

  // Ambient sound lifecycle
  useEffect(() => {
    stopAmbientAudio(ambientNodesRef.current);
    ambientNodesRef.current = null;
    if (ambient !== "off") {
      ambientNodesRef.current = startAmbientAudio(ambient, volume);
    }
    return () => {
      stopAmbientAudio(ambientNodesRef.current);
      ambientNodesRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ambient]);

  useEffect(() => {
    if (ambientNodesRef.current) {
      ambientNodesRef.current.gain.gain.value = Math.max(0.02, Math.min(0.45, volume));
    }
  }, [volume]);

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

  const collapsedTimerLabel = formatClock(pomodoro.remainingSec);
  const ambientShortLabel =
    ambient === "rain"
      ? en
        ? "Rain"
        : "Mưa"
      : ambient === "brown"
      ? "Brown"
      : null;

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
      className={`fixed ${positionClass} z-40 w-[308px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-3xl border border-emerald-200 bg-white/95 shadow-2xl backdrop-blur-md dark:border-emerald-900/70 dark:bg-slate-900/95 print:hidden`}
    >
      {/* Header with Onie */}
      <div className="flex items-center justify-between gap-2 border-b border-emerald-100 bg-emerald-50/80 px-4 py-3 dark:border-emerald-900/60 dark:bg-emerald-950/40">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-emerald-200 bg-white p-0.5 dark:border-emerald-800 dark:bg-slate-950">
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
            <p className="truncate text-xs font-extrabold text-slate-900 dark:text-white">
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
          className="rounded-xl p-1.5 text-slate-500 hover:bg-white/70 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Body: Pomodoro 25/5 + Web Audio Ambient */}
      <div className="p-4 space-y-4">
        {/* Phase switcher */}
        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 text-xs font-bold dark:bg-slate-800">
          <button
            type="button"
            onClick={() => resetPomodoro("focus")}
            className={`rounded-lg py-1.5 transition cursor-pointer ${
              pomodoro.phase === "focus"
                ? "bg-emerald-600 text-white shadow-2xs"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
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
                : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
            }`}
          >
            <Coffee className="h-3.5 w-3.5" />
            {en ? "Break 5m" : "Nghỉ 5p"}
          </button>
        </div>

        {/* Clock + Controls */}
        <div className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-slate-50/80 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/60">
          <span className="font-mono text-3xl font-extrabold tracking-tight tabular-nums text-slate-900 dark:text-white">
            {formatClock(pomodoro.remainingSec)}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={togglePomodoro}
              aria-label={pomodoro.running ? (en ? "Pause" : "Tạm dừng") : (en ? "Start" : "Bắt đầu")}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs hover:bg-emerald-700 cursor-pointer"
            >
              {pomodoro.running ? (
                <Pause className="h-4 w-4" />
              ) : (
                <Play className="h-4 w-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() => resetPomodoro()}
              aria-label={en ? "Reset timer" : "Đặt lại"}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:border-emerald-400 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Ambient Noise Selector (100% Web Audio API) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1">
              {ambient === "off" ? (
                <VolumeX className="h-3.5 w-3.5" />
              ) : (
                <Volume2 className="h-3.5 w-3.5 text-emerald-600" />
              )}
              {en ? "Focus Sound (Web Audio)" : "Âm thanh tập trung"}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-1.5 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setAmbient("off")}
              className={`rounded-xl border px-2 py-2 transition cursor-pointer ${
                ambient === "off"
                  ? "border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                  : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300"
              }`}
            >
              {en ? "Off" : "Tắt"}
            </button>
            <button
              type="button"
              onClick={() => setAmbient("rain")}
              className={`inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-2 transition cursor-pointer ${
                ambient === "rain"
                  ? "border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                  : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300"
              }`}
            >
              <CloudRain className="h-3.5 w-3.5" />
              {en ? "Rain" : "Mưa nhẹ"}
            </button>
            <button
              type="button"
              onClick={() => setAmbient("brown")}
              className={`inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-2 transition cursor-pointer ${
                ambient === "brown"
                  ? "border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                  : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300"
              }`}
            >
              <Waves className="h-3.5 w-3.5" />
              Brown
            </button>
          </div>

          {ambient !== "off" && (
            <input
              type="range"
              min={0.04}
              max={0.45}
              step={0.01}
              value={volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              aria-label={en ? "Ambient volume" : "Âm lượng nền"}
              className="w-full accent-emerald-600 cursor-pointer"
            />
          )}
        </div>
      </div>
    </aside>
  );
}
