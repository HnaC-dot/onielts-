"use client";

import { Gauge, Pause, Play, RotateCcw, RotateCw, SkipForward, Volume2 } from "lucide-react";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import type { ListeningCue, ListeningEvidence, TestSection } from "@/lib/types";
import { activeListeningCue, listeningEvidenceRange } from "@/lib/listening/playback";
import { Button } from "@/components/ui/button";

const EMPTY_CUES: ListeningCue[] = [];
const clock = (value: number) => `${Math.floor(value / 60)}:${String(Math.floor(value % 60)).padStart(2, "0")}`;
const TranscriptRows = memo(function TranscriptRows({ cues, seek }: { cues: ListeningCue[]; seek: (time: number) => void }) {
  return cues.map((cue, index) => <li key={cue.id}>
    <button type="button" data-cue-index={index} className="w-full rounded p-2 text-start hover:bg-slate-100 aria-[current=true]:bg-emerald-100 dark:hover:bg-slate-800 dark:aria-[current=true]:bg-emerald-900"
      onClick={() => seek(cue.startTime)}><strong>{cue.speaker}</strong> · {cue.text}</button>
  </li>);
});

export function ListeningPlayer({ section, exam, autoplay, initialTime, evidence, hideTranscript = false, onEnded, onProgress }: {
  section: TestSection; exam: boolean; autoplay: boolean; initialTime: number; evidence?: ListeningEvidence; hideTranscript?: boolean; onEnded: () => void; onProgress: (seconds: number) => void;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const transcript = useRef<HTMLOListElement>(null);
  const transcriptDisclosure = useRef<HTMLDetailsElement>(null);
  const seekTarget = useRef<number | null>(initialTime > 0 ? initialTime : null);
  const clipEnd = useRef<number | null>(null);
  const continueAfterFallback = useRef(false);
  const playAfterLoad = useRef(false);
  const [source, setSource] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [playError, setPlayError] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(initialTime);
  const [duration, setDuration] = useState(section.audioDuration ?? 0);
  const [speed, setSpeed] = useState(1);
  const [volume, setVolume] = useState(1);
  const [autoScroll, setAutoScroll] = useState(true);
  const cues = exam || hideTranscript ? EMPTY_CUES : section.transcript ?? EMPTY_CUES;
  const cueIndex = activeListeningCue(cues, time);
  const contentStart = section.audioContentStart ?? 0;
  const canSkipIntro = Number.isFinite(contentStart) && contentStart > time + 0.1 &&
    (status !== "ready" || contentStart < duration);
  const sources = [section.audioUrl, ...section.fallbackAudioUrls ?? []].filter((url): url is string => Boolean(url));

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
    if (!audio.current) return;
    continueAfterFallback.current = true;
    setPlayError(false);
    void audio.current.play().catch(error => {
      if (error?.name !== "AbortError") setPlayError(true);
    });
  }, []);
  useEffect(() => {
    const el = audio.current;
    if (!el || !evidence || exam) return;
    if (transcriptDisclosure.current) transcriptDisclosure.current.open = true;
    let cancelled = false;
    function replay() {
      if (cancelled || !el) return;
      const range = listeningEvidenceRange(evidence!, el.duration);
      if (!range) return;
      clipEnd.current = range.end;
      el.currentTime = range.start;
      play();
    }
    if (el.readyState >= 1) {
      replay();
    } else {
      el.addEventListener("loadedmetadata", replay, { once: true });
      if (el.networkState !== el.NETWORK_LOADING) {
        el.preload = "metadata";
        el.load();
      }
    }
    return () => {
      cancelled = true;
      el.removeEventListener("loadedmetadata", replay);
    };
  }, [evidence, exam, play, source]);

  const seek = useCallback((seconds: number) => {
    const el = audio.current;
    if (!el || !Number.isFinite(seconds)) return;
    clipEnd.current = null;
    const target = Math.max(0, seconds);
    if (el.readyState >= 1 && Number.isFinite(el.duration)) {
      seekTarget.current = null;
      el.currentTime = Math.min(target, el.duration);
      setTime(el.currentTime);
      return;
    }

    seekTarget.current = target;
    setTime(target);
    if (el.paused && el.networkState !== el.NETWORK_LOADING) {
      el.preload = "metadata";
      el.load();
    }
  }, []);

  function replaySelection() {
    const el = audio.current;
    if (!el) return;
    const effectiveDuration = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration;
    const range = evidence && listeningEvidenceRange(evidence, effectiveDuration);
    const target = range?.start ?? 0;
    if (el.readyState >= 1 && Number.isFinite(el.duration)) {
      playAfterLoad.current = false;
      seek(target);
      if (range) clipEnd.current = range.end;
      play();
      return;
    }
    playAfterLoad.current = true;
    seek(target);
    if (range) clipEnd.current = range.end;
  }

  return <div className="space-y-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 dark:border-emerald-900 dark:bg-slate-950">
    <audio key={source} ref={audio} src={sources[source]} playsInline preload={autoplay || evidence || initialTime > 0 || source > 0 ? "metadata" : "none"}
      onLoadedMetadata={event => {
        const el = event.currentTarget;
        setDuration(el.duration);
        setStatus("ready");
        el.volume = volume;
        el.playbackRate = speed;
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
      onError={() => {
        setPlaying(false);
        if (source + 1 < sources.length) {
          seekTarget.current ??= time;
          setStatus("loading");
          setSource(source + 1);
        } else setStatus("error");
      }}
      onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
      onTimeUpdate={event => {
        const el = event.currentTarget;
        setTime(el.currentTime);
        onProgress(el.currentTime);
        if (clipEnd.current !== null && el.currentTime >= clipEnd.current) {
          el.pause();
          clipEnd.current = null;
        }
      }}
      onEnded={() => { setPlaying(false); onEnded(); }}
    />
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
      <div className="inline-flex items-center gap-1">
        <Button type="button" size="sm" className="size-9 p-0"
          aria-label={playing ? "Tạm dừng" : "Phát audio"} title={playing ? "Tạm dừng" : "Phát audio"}
          disabled={status === "error"}
          onClick={() => {
            if (playing) {
              continueAfterFallback.current = false;
              playAfterLoad.current = false;
              audio.current?.pause();
            } else play();
          }}>
          {playing ? <Pause className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
        </Button>
        {!exam && (
          <>
            <Button type="button" size="sm" variant="outline" className="h-9 gap-0.5 px-2 text-[11px] font-bold tabular-nums"
              aria-label="Lùi 5 giây" title="Lùi 5 giây"
              disabled={status === "error"} onClick={() => seek(Math.max(0, time - 5))}>
              <RotateCcw className="size-3.5" aria-hidden />
              <span>-5s</span>
            </Button>
            <Button type="button" size="sm" variant="outline" className="h-9 gap-0.5 px-2 text-[11px] font-bold tabular-nums"
              aria-label="Tua tới 5 giây" title="Tua tới 5 giây"
              disabled={status === "error"} onClick={() => seek(duration ? Math.min(duration, time + 5) : time + 5)}>
              <RotateCw className="size-3.5" aria-hidden />
              <span>+5s</span>
            </Button>
          </>
        )}
        {canSkipIntro && (
          <Button type="button" size="sm" variant="outline" className="h-9 gap-1 px-2 text-xs font-semibold"
            aria-label="Bỏ qua phần giới thiệu" title="Bỏ qua phần giới thiệu"
            disabled={status === "error"} onClick={() => seek(contentStart)}>
            <SkipForward className="size-3.5" aria-hidden />
            <span className="hidden sm:inline">Qua intro</span>
          </Button>
        )}
        <Button type="button" size="sm" variant="outline" className="size-9 p-0"
          aria-label={evidence ? "Nghe lại đoạn đã chọn" : "Nghe lại từ đầu Part"}
          title={evidence ? "Nghe lại đoạn đã chọn" : "Nghe lại từ đầu Part"}
          disabled={status === "error"} onClick={replaySelection}>
          <RotateCcw className="size-4" aria-hidden />
        </Button>
      </div>
      <span className="whitespace-nowrap text-xs font-medium tabular-nums">{clock(time)} / {clock(duration || 0)}</span>
      <input className="min-w-20 flex-1 cursor-pointer accent-emerald-600" type="range"
        min={0} max={duration || 1} step={0.1} value={time} disabled={!duration || status === "error"}
        aria-label="Seek audio" aria-valuetext={clock(time)} onChange={e => seek(Number(e.target.value))} />
      <label className="hidden items-center gap-1 text-xs sm:flex">
        <Volume2 className="size-4 text-slate-600 dark:text-slate-300" aria-hidden />
        <input aria-label="Volume" title="Âm lượng" className="w-16 accent-emerald-600 md:w-20" type="range" min={0} max={1} step={0.05} value={volume} onChange={e => {
          const next = Number(e.target.value);
          setVolume(next);
          if (audio.current) audio.current.volume = next;
        }} />
      </label>
      {!exam && <label className="inline-flex items-center gap-1 text-xs">
        <Gauge className="hidden size-4 text-slate-600 sm:inline dark:text-slate-300" aria-hidden />
        <select
          aria-label="Speed"
          title="Tốc độ phát"
          value={speed}
          onChange={e => {
            const next = Number(e.target.value);
            setSpeed(next);
            if (audio.current) audio.current.playbackRate = next;
          }}
          className="h-8 rounded-lg border border-emerald-200 bg-white px-2 text-xs font-semibold text-slate-800 outline-none focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 cursor-pointer"
        >{[0.75, 1, 1.25, 1.5, 2].map(rate => <option key={rate} value={rate}>{rate}×</option>)}</select>
      </label>}
    </div>
    {status === "loading" && <p role="status" className="sr-only">Audio sẽ tải khi phát.</p>}
    {(status === "error" || playError) && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{status === "error" ? "Không tải được audio từ các nguồn đã cấu hình." : "Trình duyệt chưa phát được audio. Hãy bấm Play."}</p>}
    {cues.length > 0 && <details ref={transcriptDisclosure} className="rounded-md bg-white px-2 py-1 dark:bg-slate-900">
      <summary className="cursor-pointer text-xs font-semibold">Transcript</summary>
      <label className="text-sm"><input type="checkbox" checked={autoScroll} onChange={e => setAutoScroll(e.target.checked)} /> Tự cuộn transcript</label>
      <ol ref={transcript} className="max-h-[30vh] overflow-y-auto text-sm">
        <TranscriptRows cues={cues} seek={seek} />
      </ol>
    </details>}
  </div>;
}
