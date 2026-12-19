"use client";

import { Gauge, Loader2, Pause, Play, RefreshCw, RotateCcw, RotateCw, SkipForward, Volume2 } from "lucide-react";
import { memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type RefObject } from "react";
import type { ListeningCue, ListeningEvidence, TestSection } from "@/lib/types";
import { activeListeningCue, listeningEvidenceRange } from "@/lib/listening/playback";
import { Button } from "@/components/ui/button";

export interface ListeningPlayerHandle {
  playEvidence: (evidence: ListeningEvidence) => void;
  togglePlay: () => void;
  pause: () => void;
}

const EMPTY_CUES: ListeningCue[] = [];
const clock = (value: number) => `${Math.floor(value / 60)}:${String(Math.floor(value % 60)).padStart(2, "0")}`;
const TranscriptRows = memo(function TranscriptRows({ cues, seek }: { cues: ListeningCue[]; seek: (time: number) => void }) {
  return cues.map((cue, index) => <li key={cue.id}>
    <button type="button" data-cue-index={index} className="w-full rounded p-2 text-start hover:bg-slate-100 aria-[current=true]:bg-emerald-100 dark:hover:bg-slate-800 dark:aria-[current=true]:bg-emerald-900"
      onClick={() => seek(cue.startTime)}><strong>{cue.speaker}</strong> · {cue.text}</button>
  </li>);
});

export function ListeningPlayer({
  section,
  exam,
  autoplay,
  initialTime,
  evidence,
  hideTranscript = false,
  isEn = false,
  preloadMetadata = false,
  playbackRate,
  onPlaybackRateChange,
  initialVolume,
  onVolumeChange,
  playerHandleRef,
  onEnded,
  onProgress,
}: {
  section: TestSection;
  exam: boolean;
  autoplay: boolean;
  initialTime: number;
  evidence?: ListeningEvidence;
  hideTranscript?: boolean;
  isEn?: boolean;
  preloadMetadata?: boolean;
  playbackRate?: number;
  onPlaybackRateChange?: (rate: number) => void;
  initialVolume?: number;
  onVolumeChange?: (volume: number) => void;
  playerHandleRef?: RefObject<ListeningPlayerHandle | null>;
  onEnded: () => void;
  onProgress: (seconds: number) => void;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const transcript = useRef<HTMLOListElement>(null);
  const transcriptDisclosure = useRef<HTMLDetailsElement>(null);
  const seekTarget = useRef<number | null>(initialTime > 0 ? initialTime : null);
  const clipEnd = useRef<number | null>(null);
  const seekingToClip = useRef(false);
  const pendingEvidenceClip = useRef<{ startTime: number; endTime: number } | null>(null);
  const clipRaf = useRef<number | null>(null);
  const continueAfterFallback = useRef(false);
  const playAfterLoad = useRef(false);
  const lastDirectEvidenceRef = useRef<{
    evidence?: ListeningEvidence;
    source: number;
    retryNonce: number;
  }>({ evidence: undefined, source: 0, retryNonce: 0 });

  const sources = useMemo(
    () => Array.from(new Set([section.audioUrl, ...(section.fallbackAudioUrls ?? [])].filter((url): url is string => Boolean(url)))),
    [section.audioUrl, section.fallbackAudioUrls],
  );

  const [source, setSource] = useState(0);
  const [retryNonce, setRetryNonce] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(sources.length > 0 ? "loading" : "error");
  const [buffering, setBuffering] = useState(false);
  const [playError, setPlayError] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(initialTime);
  const [duration, setDuration] = useState(section.audioDuration ?? 0);
  const [internalSpeed, setInternalSpeed] = useState(playbackRate ?? 1);
  const [volume, setVolume] = useState(initialVolume ?? 1);
  const [autoScroll, setAutoScroll] = useState(true);

  const speed = playbackRate ?? internalSpeed;
  const speedRef = useRef(speed);
  const volumeRef = useRef(volume);
  useEffect(() => {
    speedRef.current = speed;
    if (audio.current) audio.current.playbackRate = speed;
  }, [speed]);
  useEffect(() => {
    volumeRef.current = volume;
    if (audio.current) audio.current.volume = volume;
  }, [volume]);

  const cues = exam || hideTranscript ? EMPTY_CUES : section.transcript ?? EMPTY_CUES;
  const cueIndex = activeListeningCue(cues, time);
  const contentStart = section.audioContentStart ?? 0;
  const canSkipIntro = Number.isFinite(contentStart) && contentStart > time + 0.1 &&
    (status !== "ready" || contentStart < duration);

  const stopClipMonitor = useCallback(() => {
    if (clipRaf.current !== null && typeof window !== "undefined") {
      window.cancelAnimationFrame(clipRaf.current);
      clipRaf.current = null;
    }
  }, []);

  const startClipMonitor = useCallback(() => {
    stopClipMonitor();
    if (typeof window === "undefined" || clipEnd.current === null) return;
    const tick = () => {
      const el = audio.current;
      if (!el || el.paused || clipEnd.current === null) {
        clipRaf.current = null;
        return;
      }
      if (!el.seeking && !seekingToClip.current && el.currentTime >= clipEnd.current) {
        el.pause();
        clipEnd.current = null;
        clipRaf.current = null;
        return;
      }
      clipRaf.current = window.requestAnimationFrame(tick);
    };
    clipRaf.current = window.requestAnimationFrame(tick);
  }, [stopClipMonitor]);

  // Pause audio and cancel animation frame cleanly on unmount or audio element replacement.
  useEffect(() => {
    const el = audio.current;
    return () => {
      stopClipMonitor();
      if (el) el.pause();
    };
  }, [source, retryNonce, stopClipMonitor]);

  useEffect(() => {
    if (cueIndex < 0) return;
    const row = transcript.current?.querySelector(`[data-cue-index="${cueIndex}"]`);
    row?.setAttribute("aria-current", "true");
    if (autoScroll && row instanceof HTMLElement && transcript.current) {
      const list = transcript.current;
      const top = row.getBoundingClientRect().top - list.getBoundingClientRect().top;
      if (top < 0 || top + row.offsetHeight > list.clientHeight) list.scrollTop += top - list.clientHeight / 3;
    }
    return () => row?.removeAttribute("aria-current");
  }, [cueIndex, autoScroll]);

  const play = useCallback(() => {
    const el = audio.current;
    if (!el) return;
    continueAfterFallback.current = true;
    setPlayError(false);
    void el.play().catch((error) => {
      if (error?.name !== "AbortError") setPlayError(true);
    });
  }, []);

  const applyClipRange = useCallback(
    (rangeInput: { startTime: number; endTime: number }, fromUserGesture: boolean) => {
      const el = audio.current;
      if (!el || exam) return;
      if (transcriptDisclosure.current) transcriptDisclosure.current.open = true;
      setPlayError(false);

      if (el.readyState >= 1 && Number.isFinite(el.duration) && el.duration > 0) {
        const range = listeningEvidenceRange(
          { transcriptId: "", text: "", startTime: rangeInput.startTime, endTime: rangeInput.endTime },
          el.duration,
        );
        if (!range) return;
        pendingEvidenceClip.current = null;
        seekTarget.current = null;
        playAfterLoad.current = false;
        clipEnd.current = range.end;
        seekingToClip.current = true;
        el.currentTime = range.start;
        setTime(range.start);
        play();
        startClipMonitor();
        return;
      }

      // Queue clip for single onLoadedMetadata handler.
      // When triggered directly from a user click/key gesture, call play() synchronously
      // to unlock WebKit/iOS Safari autoplay before metadata finishes loading.
      pendingEvidenceClip.current = { startTime: rangeInput.startTime, endTime: rangeInput.endTime };
      seekTarget.current = null;
      playAfterLoad.current = false;
      continueAfterFallback.current = true;
      if (fromUserGesture) {
        el.preload = "metadata";
        void el.play().catch((error) => {
          if (error?.name !== "AbortError") setPlayError(true);
        });
      } else if (el.networkState !== el.NETWORK_LOADING) {
        el.preload = "metadata";
        el.load();
      }
    },
    [exam, play, startClipMonitor],
  );

  useImperativeHandle(
    playerHandleRef,
    () => ({
      playEvidence(ev) {
        lastDirectEvidenceRef.current = { evidence: ev, source, retryNonce };
        applyClipRange({ startTime: ev.startTime, endTime: ev.endTime }, true);
      },
      togglePlay() {
        const el = audio.current;
        if (!el || status === "error") return;
        if (!el.paused) {
          continueAfterFallback.current = false;
          playAfterLoad.current = false;
          stopClipMonitor();
          el.pause();
        } else {
          play();
        }
      },
      pause() {
        continueAfterFallback.current = false;
        playAfterLoad.current = false;
        stopClipMonitor();
        audio.current?.pause();
      },
    }),
    [applyClipRange, play, retryNonce, source, status, stopClipMonitor],
  );

  useEffect(() => {
    if (!evidence || exam) return;
    // Skip re-applying if this exact evidence object was already triggered directly via playEvidence on this source.
    if (
      lastDirectEvidenceRef.current.evidence === evidence &&
      lastDirectEvidenceRef.current.source === source &&
      lastDirectEvidenceRef.current.retryNonce === retryNonce
    ) {
      return;
    }
    lastDirectEvidenceRef.current = { evidence, source, retryNonce };
    applyClipRange({ startTime: evidence.startTime, endTime: evidence.endTime }, false);
  }, [evidence, exam, source, retryNonce, applyClipRange]);

  const seek = useCallback((seconds: number) => {
    const el = audio.current;
    if (!el || !Number.isFinite(seconds)) return;
    stopClipMonitor();
    clipEnd.current = null;
    seekingToClip.current = false;
    pendingEvidenceClip.current = null;
    const target = Math.max(0, seconds);
    if (el.readyState >= 1 && Number.isFinite(el.duration)) {
      seekTarget.current = null;
      el.currentTime = Math.min(target, el.duration);
      setTime(el.currentTime);
      return;
    }

    seekTarget.current = target;
    setTime(target);
    if (!el.paused) {
      playAfterLoad.current = true;
    } else if (el.networkState !== el.NETWORK_LOADING) {
      el.preload = "metadata";
      el.load();
    }
  }, [stopClipMonitor]);

  function replaySelection() {
    const el = audio.current;
    if (!el) return;
    if (evidence) {
      applyClipRange({ startTime: evidence.startTime, endTime: evidence.endTime }, true);
      return;
    }
    const target = 0;
    if (el.readyState >= 1 && Number.isFinite(el.duration)) {
      playAfterLoad.current = false;
      seek(target);
      play();
      return;
    }
    playAfterLoad.current = true;
    seek(target);
    void el.play().catch((error) => {
      if (error?.name !== "AbortError") setPlayError(true);
    });
  }

  function retryLoad() {
    if (!sources.length) return;
    setPlayError(false);
    setBuffering(false);
    setStatus("loading");
    setSource(0);
    setRetryNonce((n) => n + 1);
  }

  const preloadValue =
    autoplay || evidence || initialTime > 0 || source > 0 || preloadMetadata
      ? "metadata"
      : "none";

  return <div className="space-y-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2 py-1 dark:border-emerald-900 dark:bg-slate-950">
    <audio
      key={`${source}:${retryNonce}`}
      ref={audio}
      src={sources[source]}
      playsInline
      preload={preloadValue}
      onLoadedMetadata={(event) => {
        const el = event.currentTarget;
        setDuration(el.duration);
        setStatus("ready");
        setBuffering(false);
        el.volume = volumeRef.current;
        el.playbackRate = speedRef.current;

        const queuedClip = pendingEvidenceClip.current;
        if (queuedClip) {
          pendingEvidenceClip.current = null;
          seekTarget.current = null;
          playAfterLoad.current = false;
          const range = listeningEvidenceRange(
            { transcriptId: "", text: "", startTime: queuedClip.startTime, endTime: queuedClip.endTime },
            el.duration,
          );
          if (range) {
            clipEnd.current = range.end;
            seekingToClip.current = true;
            el.currentTime = range.start;
            setTime(range.start);
            play();
            startClipMonitor();
            return;
          }
        }

        if (seekTarget.current !== null) {
          el.currentTime = Math.min(seekTarget.current, el.duration);
          setTime(el.currentTime);
          seekTarget.current = null;
        }
        const shouldPlay =
          playAfterLoad.current ||
          ((autoplay || (source > 0 && continueAfterFallback.current)) && !evidence);
        playAfterLoad.current = false;
        if (shouldPlay) play();
      }}
      onSeeked={(event) => {
        const el = event.currentTarget;
        seekingToClip.current = false;
        setTime(el.currentTime);
        if (!el.paused && clipEnd.current !== null) {
          startClipMonitor();
        }
      }}
      onWaiting={() => setBuffering(true)}
      onCanPlay={() => setBuffering(false)}
      onPlaying={() => {
        setBuffering(false);
        setPlaying(true);
        if (clipEnd.current !== null) startClipMonitor();
      }}
      onError={() => {
        stopClipMonitor();
        setBuffering(false);
        setPlaying(false);
        if (source + 1 < sources.length) {
          if (!pendingEvidenceClip.current) {
            seekTarget.current ??= time;
          }
          setStatus("loading");
          setSource(source + 1);
        } else {
          setStatus("error");
        }
      }}
      onPlay={() => {
        setPlaying(true);
        if (clipEnd.current !== null) startClipMonitor();
      }}
      onPause={() => {
        stopClipMonitor();
        setBuffering(false);
        setPlaying(false);
      }}
      onTimeUpdate={(event) => {
        const el = event.currentTarget;
        if (el.seeking || seekingToClip.current) return;
        setTime(el.currentTime);
        onProgress(el.currentTime);
        if (clipEnd.current !== null && el.currentTime >= clipEnd.current) {
          el.pause();
          clipEnd.current = null;
          stopClipMonitor();
        }
      }}
      onEnded={() => {
        stopClipMonitor();
        clipEnd.current = null;
        seekingToClip.current = false;
        setBuffering(false);
        setPlaying(false);
        onEnded();
      }}
    />
    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1.5 sm:flex-nowrap sm:gap-x-2">
      <div className="inline-flex shrink-0 items-center gap-1">
        <Button
          type="button"
          size="sm"
          className="h-11 w-11 sm:size-9 p-0"
          aria-label={playing ? (isEn ? "Pause audio" : "Tạm dừng") : (isEn ? "Play audio" : "Phát audio")}
          title={playing ? (isEn ? "Pause audio" : "Tạm dừng") : (isEn ? "Play audio" : "Phát audio")}
          disabled={status === "error"}
          onClick={() => {
            if (playing) {
              continueAfterFallback.current = false;
              playAfterLoad.current = false;
              stopClipMonitor();
              audio.current?.pause();
            } else {
              play();
            }
          }}
        >
          {buffering ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : playing ? (
            <Pause className="size-4" aria-hidden />
          ) : (
            <Play className="size-4" aria-hidden />
          )}
        </Button>
        {!exam && (
          <>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-11 min-w-11 sm:h-9 sm:min-w-0 gap-0.5 px-1.5 text-[11px] font-bold tabular-nums"
              aria-label={isEn ? "Back 5 seconds" : "Lùi 5 giây"}
              title={isEn ? "Back 5 seconds" : "Lùi 5 giây"}
              disabled={status === "error"}
              onClick={() => seek(Math.max(0, time - 5))}
            >
              <RotateCcw className="size-3" aria-hidden />
              <span>-5s</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-11 min-w-11 sm:h-9 sm:min-w-0 gap-0.5 px-1.5 text-[11px] font-bold tabular-nums"
              aria-label={isEn ? "Forward 5 seconds" : "Tua tới 5 giây"}
              title={isEn ? "Forward 5 seconds" : "Tua tới 5 giây"}
              disabled={status === "error"}
              onClick={() => seek(duration ? Math.min(duration, time + 5) : time + 5)}
            >
              <RotateCw className="size-3" aria-hidden />
              <span>+5s</span>
            </Button>
          </>
        )}
        {canSkipIntro && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-11 min-w-11 sm:h-9 sm:min-w-0 gap-1 px-2 text-xs font-semibold"
            aria-label={isEn ? "Skip intro instructions" : "Bỏ qua phần giới thiệu"}
            title={isEn ? "Skip intro instructions" : "Bỏ qua phần giới thiệu"}
            disabled={status === "error"}
            onClick={() => seek(contentStart)}
          >
            <SkipForward className="size-3.5" aria-hidden />
            <span className="hidden sm:inline">{isEn ? "Skip intro" : "Qua intro"}</span>
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-11 w-11 sm:size-9 p-0"
          aria-label={
            evidence
              ? isEn ? "Replay selected clip" : "Nghe lại đoạn đã chọn"
              : isEn ? "Replay Part from start" : "Nghe lại từ đầu Part"
          }
          title={
            evidence
              ? isEn ? "Replay selected clip" : "Nghe lại đoạn đã chọn"
              : isEn ? "Replay Part from start" : "Nghe lại từ đầu Part"
          }
          disabled={status === "error"}
          onClick={replaySelection}
        >
          <RotateCcw className="size-4" aria-hidden />
        </Button>
      </div>
      <div className="order-last flex w-full items-center gap-2 sm:order-none sm:w-auto sm:flex-1">
        <span className="whitespace-nowrap text-xs font-medium tabular-nums text-slate-800 dark:text-slate-100">
          {clock(time)} / {clock(duration || 0)}
        </span>
        <input
          className="h-5 min-w-0 flex-1 cursor-pointer accent-emerald-600 sm:h-auto sm:min-w-20"
          type="range"
          min={0}
          max={duration || 1}
          step={0.1}
          value={Math.min(time, duration || 1)}
          disabled={!duration || status === "error"}
          aria-label={isEn ? "Seek audio" : "Tua thời gian audio"}
          aria-valuetext={clock(time)}
          onChange={(e) => seek(Number(e.target.value))}
        />
      </div>
      <label className="hidden items-center gap-1 text-xs sm:flex">
        <Volume2 className="size-4 text-slate-600 dark:text-slate-300" aria-hidden />
        <input
          aria-label={isEn ? "Volume" : "Âm lượng"}
          title={isEn ? "Volume" : "Âm lượng"}
          className="w-16 accent-emerald-600 md:w-20"
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={volume}
          onChange={(e) => {
            const next = Number(e.target.value);
            setVolume(next);
            onVolumeChange?.(next);
            if (audio.current) audio.current.volume = next;
          }}
        />
      </label>
      {!exam && (
        <label className="inline-flex shrink-0 items-center gap-1 text-xs max-sm:ml-auto">
          <Gauge className="hidden size-4 text-slate-600 sm:inline dark:text-slate-300" aria-hidden />
          <select
            aria-label={isEn ? "Playback speed" : "Tốc độ phát"}
            title={isEn ? "Playback speed" : "Tốc độ phát"}
            value={speed}
            onChange={(e) => {
              const next = Number(e.target.value);
              setInternalSpeed(next);
              onPlaybackRateChange?.(next);
              if (audio.current) audio.current.playbackRate = next;
            }}
            className="h-11 sm:h-9 cursor-pointer rounded-lg border border-emerald-200 bg-white px-2 text-base font-semibold text-slate-800 outline-none focus:border-emerald-500 sm:text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            {[0.75, 1, 1.25, 1.5, 2].map((rate) => (
              <option key={rate} value={rate}>
                {rate}×
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
    {status === "loading" && (
      <p role="status" className="sr-only">
        {isEn ? "Audio will load when played." : "Audio sẽ tải khi phát."}
      </p>
    )}
    {buffering && status !== "error" && (
      <p role="status" className="text-xs text-emerald-800 dark:text-emerald-300">
        {isEn ? "Buffering audio..." : "Đang tải đoạn audio..."}
      </p>
    )}
    {(status === "error" || playError) && (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-sm text-red-700 dark:text-red-300">
        <span>
          {status === "error"
            ? isEn
              ? "Could not load audio from the configured sources."
              : "Không tải được audio từ các nguồn đã cấu hình."
            : isEn
              ? "Browser blocked autoplay. Please press Play."
              : "Trình duyệt chưa phát được audio. Hãy bấm Play."}
        </span>
        {status === "error" && sources.length > 0 && (
          <Button type="button" size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" onClick={retryLoad}>
            <RefreshCw className="size-3" aria-hidden />
            {isEn ? "Retry" : "Thử lại"}
          </Button>
        )}
      </div>
    )}
    {cues.length > 0 && (
      <details ref={transcriptDisclosure} className="rounded-md bg-white px-2 py-1 dark:bg-slate-900">
        <summary className="cursor-pointer text-xs font-semibold">Transcript</summary>
        <label className="text-sm">
          <input type="checkbox" checked={autoScroll} onChange={(e) => setAutoScroll(e.target.checked)} />{" "}
          {isEn ? "Auto-scroll transcript" : "Tự cuộn transcript"}
        </label>
        <ol ref={transcript} className="max-h-[30vh] overflow-y-auto text-sm">
          <TranscriptRows cues={cues} seek={seek} />
        </ol>
      </details>
    )}
  </div>;
}
