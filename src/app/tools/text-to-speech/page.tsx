"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { AlertCircle, Loader2, Play, Square, Volume2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PublicBreadcrumb, PublicPageHeader, PublicPageShell } from "@/components/public/page-shell";

const SAMPLE_SCRIPTS = [
  {
    label: "Speaking Part 2 (Band 8.0)",
    text: "One memorable skill I learned recently was digital illustration. At first, coordinating the stylus felt surprisingly tricky, yet practicing for twenty minutes each evening transformed it into my favorite way to unwind.",
  },
  {
    label: "Academic Listening (Environment)",
    text: "Coastal mangrove forests act as natural barriers against storm surges while storing far more carbon per hectare than inland woodlands. Protecting these habitats requires collaboration between local fishermen and municipal planners.",
  },
];

function pickBestEnglishVoice(
  voices: SpeechSynthesisVoice[],
  accent: string
): SpeechSynthesisVoice | null {
  const target = accent.toLowerCase();
  const enVoices = voices.filter((v) => v.lang.toLowerCase().startsWith("en"));
  if (enVoices.length === 0) return null;
  return (
    enVoices.find((v) => v.localService && v.lang.toLowerCase().startsWith(target)) ??
    enVoices.find((v) => v.lang.toLowerCase().startsWith(target)) ??
    enVoices.find((v) => v.localService) ??
    enVoices[0]
  );
}

export default function TextToSpeechPage() {
  const locale = useLocale();
  const isEn = locale === "en";

  const [text, setText] = useState(SAMPLE_SCRIPTS[0].text);
  const [accent, setAccent] = useState("en-GB");
  const [rate, setRate] = useState(1.0);
  const [status, setStatus] = useState<"idle" | "loading" | "speaking">("idle");
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [notice, setNotice] = useState<{
    tone: "info" | "error";
    text: string;
  } | null>(null);

  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const watchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const speakDelayRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const runIdRef = useRef(0);

  const cleanupPlaybackResources = useCallback(() => {
    if (watchdogRef.current) {
      clearTimeout(watchdogRef.current);
      watchdogRef.current = null;
    }
    if (speakDelayRef.current) {
      clearTimeout(speakDelayRef.current);
      speakDelayRef.current = null;
    }
    utteranceRef.current = null;
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.src = "";
      } catch {
        // ignore
      }
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const loadVoices = () => {
      setVoices(window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith("en")));
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
      cleanupPlaybackResources();
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    };
  }, [cleanupPlaybackResources]);

  const handleStop = useCallback(() => {
    runIdRef.current += 1;
    cleanupPlaybackResources();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    setStatus("idle");
  }, [cleanupPlaybackResources]);

  const tryServerTtsFallback = useCallback(
    async (rawText: string, runId: number, fallbackReason?: string) => {
      if (runId !== runIdRef.current) return;
      try {
        const res = await fetch("/api/speaking/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: rawText.slice(0, 2500) }),
        });
        if (runId !== runIdRef.current) return;

        if (res.ok) {
          const blob = await res.blob();
          if (runId !== runIdRef.current) return;
          const url = URL.createObjectURL(blob);
          audioUrlRef.current = url;
          const audio = new Audio(url);
          audio.playbackRate = rate;
          audioRef.current = audio;
          audio.onended = () => {
            if (runId !== runIdRef.current) return;
            cleanupPlaybackResources();
            setStatus("idle");
          };
          audio.onerror = () => {
            if (runId !== runIdRef.current) return;
            cleanupPlaybackResources();
            setStatus("idle");
            setNotice({
              tone: "error",
              text: isEn
                ? "Audio playback was blocked by the browser. Please check your device sound or browser audio permissions."
                : "Trình duyệt chặn phát âm thanh. Hãy kiểm tra âm lượng thiết bị hoặc quyền phát âm thanh của trình duyệt.",
            });
          };
          await audio.play();
          if (runId !== runIdRef.current) return;
          setStatus("speaking");
          setNotice({
            tone: "info",
            text: isEn
              ? "Playing with Onie cloud voice fallback."
              : "Đang phát bằng giọng đọc dự phòng từ hệ thống Onie.",
          });
          return;
        }
      } catch {
        // Fall through to user-visible error message below
      }

      if (runId !== runIdRef.current) return;
      setStatus("idle");
      setNotice({
        tone: "error",
        text:
          fallbackReason ||
          (isEn
            ? "Your browser could not start speech synthesis (no active system speech engine or audio blocked). Try Chrome/Edge/Safari with system voices enabled."
            : "Trình duyệt chưa thể phát giọng đọc lúc này (chưa bật giọng đọc hệ thống hoặc bị chặn âm thanh). Vui lòng kiểm tra loa/quyền âm thanh hoặc thử trên Chrome/Safari."),
      });
    },
    [cleanupPlaybackResources, isEn, rate]
  );

  const handleSpeak = () => {
    const cleaned = text.trim();
    if (!cleaned || typeof window === "undefined") return;

    const runId = runIdRef.current + 1;
    runIdRef.current = runId;
    cleanupPlaybackResources();
    setNotice(null);
    setStatus("loading");

    const hasSpeech = "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";
    if (!hasSpeech) {
      void tryServerTtsFallback(
        cleaned,
        runId,
        isEn
          ? "Web Speech API is not supported in this browser."
          : "Trình duyệt này không hỗ trợ Web Speech API."
      );
      return;
    }

    const synth = window.speechSynthesis;
    const wasActive = synth.speaking || synth.pending;
    try {
      synth.cancel();
      if (synth.paused) synth.resume();
    } catch {
      // ignore
    }

    const startSpeech = () => {
      if (runId !== runIdRef.current) return;
      const freshVoices = synth.getVoices();
      const pool = freshVoices.length > 0 ? freshVoices : voices;
      if (freshVoices.length > 0 && voices.length === 0) {
        setVoices(freshVoices.filter((v) => v.lang.toLowerCase().startsWith("en")));
      }

      const utter = new SpeechSynthesisUtterance(cleaned);
      utter.lang = accent;
      utter.rate = rate;
      const matched = pickBestEnglishVoice(pool, accent);
      if (matched) utter.voice = matched;

      let started = false;
      utter.onstart = () => {
        if (runId !== runIdRef.current) return;
        started = true;
        if (watchdogRef.current) {
          clearTimeout(watchdogRef.current);
          watchdogRef.current = null;
        }
        setStatus("speaking");
      };
      utter.onend = () => {
        if (runId !== runIdRef.current) return;
        cleanupPlaybackResources();
        setStatus("idle");
      };
      utter.onerror = (event) => {
        if (runId !== runIdRef.current) return;
        if (event.error === "canceled" || event.error === "interrupted") {
          return;
        }
        cleanupPlaybackResources();
        void tryServerTtsFallback(cleaned, runId);
      };

      // Retain strong reference to avoid Chromium GC dropping the utterance before onstart
      utteranceRef.current = utter;

      try {
        synth.speak(utter);
        if (synth.paused) synth.resume();
      } catch {
        cleanupPlaybackResources();
        void tryServerTtsFallback(cleaned, runId);
        return;
      }

      // Watchdog: if Chromium silently drops speak() with speaking === false & no error event
      watchdogRef.current = setTimeout(() => {
        if (runId !== runIdRef.current || started) return;
        if (synth.speaking) {
          setStatus("speaking");
          return;
        }
        try {
          synth.cancel();
        } catch {
          // ignore
        }
        cleanupPlaybackResources();
        void tryServerTtsFallback(cleaned, runId);
      }, 1500);
    };

    // Short delay after cancel() prevents Chromium's synchronous cancel()+speak() silent drop
    if (wasActive) {
      speakDelayRef.current = setTimeout(startSpeech, 60);
    } else {
      startSpeech();
    }
  };

  const isActive = status !== "idle";

  return (
    <PublicPageShell width="medium" pattern="workspace">
      <PublicBreadcrumb
        items={[
          { label: isEn ? "Home" : "Trang chủ", href: "/" },
          { label: isEn ? "Onie Tools" : "Công cụ Onie", href: "/tools" },
          { label: "Text-to-Speech" },
        ]}
      />
      <PublicPageHeader
        title={isEn ? "Text-to-Speech (IELTS Voices)" : "Chuyển văn bản thành giọng nói (TTS)"}
        description={
          isEn
            ? "Listen to English essays, cue cards, and vocabulary in UK, US, or Australian English using browser speech synthesis."
            : "Nghe phát âm bài mẫu Speaking/Writing và từ vựng tiếng Anh theo giọng Anh – Mỹ – Úc với tốc độ tùy chỉnh."
        }
        headingClassName="ht-pages-h1 text-2xl sm:text-3xl font-bold"
      />

      <Card className="p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap gap-2">
          {SAMPLE_SCRIPTS.map((s) => (
            <button
              key={s.label}
              type="button"
              onClick={() => setText(s.text)}
              className="min-h-11 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:border-emerald-600 hover:text-emerald-800 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
            >
              {s.label}
            </button>
          ))}
        </div>

        <textarea
          rows={6}
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={3000}
          aria-label={isEn ? "Text to read aloud" : "Văn bản cần đọc"}
          className="w-full rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm leading-relaxed focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950"
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="tts-accent" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {isEn ? "Accent" : "Giọng đọc"}
            </label>
            <select
              id="tts-accent"
              value={accent}
              onChange={(e) => setAccent(e.target.value)}
              className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="en-GB">British English (en-GB)</option>
              <option value="en-US">American English (en-US)</option>
              <option value="en-AU">Australian English (en-AU)</option>
            </select>
          </div>
          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="tts-rate" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {isEn ? "Playback Speed" : "Tốc độ đọc"}
              </label>
              <Badge variant="secondary" className="tabular-nums">{rate.toFixed(2)}x</Badge>
            </div>
            <input
              id="tts-rate"
              type="range"
              min={0.6}
              max={1.4}
              step={0.05}
              value={rate}
              onChange={(e) => setRate(Number(e.target.value))}
              className="mt-3 w-full accent-emerald-700"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            size="lg"
            onClick={isActive ? handleStop : handleSpeak}
            disabled={!text.trim()}
          >
            {status === "loading" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : status === "speaking" ? (
              <Volume2 className="h-4 w-4 animate-pulse" />
            ) : (
              <Play className="h-4 w-4" />
            )}
            {status === "loading"
              ? isEn
                ? "Starting..."
                : "Đang khởi tạo..."
              : status === "speaking"
              ? isEn
                ? "Stop Speaking"
                : "Dừng đọc"
              : isEn
              ? "Listen Now"
              : "Nghe phát âm"}
          </Button>
          {isActive && (
            <Button type="button" variant="outline" size="lg" onClick={handleStop}>
              <Square className="h-4 w-4" />
              {isEn ? "Stop" : "Dừng"}
            </Button>
          )}
        </div>

        {notice && (
          <div
            role={notice.tone === "error" ? "alert" : "status"}
            className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-xs font-medium ${
              notice.tone === "error"
                ? "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-200"
                : "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-200"
            }`}
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{notice.text}</span>
          </div>
        )}
      </Card>
    </PublicPageShell>
  );
}
