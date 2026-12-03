"use client";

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

export function ListeningPlayer({ section, exam, autoplay, initialTime, evidence, onEnded, onProgress }: {
  section: TestSection; exam: boolean; autoplay: boolean; initialTime: number; evidence?: ListeningEvidence; onEnded: () => void; onProgress: (seconds: number) => void;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const transcript = useRef<HTMLOListElement>(null);
  const initPosition = useRef<"loaded" | null>(null);
  const seekTarget = useRef<number | null>(initialTime > 0 ? initialTime : null);
  const clipEnd = useRef<number | null>(null);
  const continueAfterFallback = useRef(false);
  const examPosition = useRef(0);
  const [source, setSource] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [playError, setPlayError] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(initialTime);
  const [duration, setDuration] = useState(section.audioDuration ?? 0);
  const [speed, setSpeed] = useState(1);
  const [volume, setVolume] = useState(1);
  const [autoScroll, setAutoScroll] = useState(true);
  const cues = exam ? EMPTY_CUES : section.transcript ?? EMPTY_CUES;
  const cueIndex = activeListeningCue(cues, time);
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

  const play = () => {
    if (!audio.current) return;
    continueAfterFallback.current = true;
    setPlayError(false);
    void audio.current.play().catch(() => setPlayError(true));
  };
  useEffect(() => {
    const el = audio.current;
    if (!el || !evidence || exam) return;
    function replay() {
      if (!el) return;
      const range = listeningEvidenceRange(evidence!, el.duration);
      if (!range) return;
      clipEnd.current = range.end;
      el.currentTime = range.start;
      void el.play().catch(() => setPlayError(true));
    }
    if (el.readyState >= 1) replay();
    el.addEventListener("loadedmetadata", replay);
    return () => el.removeEventListener("loadedmetadata", replay);
  }, [evidence, exam, source]);

  const seek = useCallback((seconds: number) => {
    if (!exam && audio.current) {
      clipEnd.current = null;
      audio.current.currentTime = seconds;
    }
  }, [exam]);
  return <div className="space-y-3 rounded-xl border bg-emerald-50/50 p-4 dark:bg-emerald-950/30">
    <audio key={source} ref={audio} src={sources[source]} preload={autoplay || evidence || source > 0 ? "metadata" : "none"}
      onLoadedMetadata={event => {
        const el = event.currentTarget;
        setDuration(el.duration);
        setStatus("ready");
        el.volume = volume;
        el.playbackRate = speed;
        if (seekTarget.current !== null) {
          initPosition.current = "loaded";
          examPosition.current = Math.min(seekTarget.current, el.duration);
          el.currentTime = examPosition.current;
          seekTarget.current = null;
        }
        if ((autoplay || (source > 0 && continueAfterFallback.current)) && !evidence) play();
      }}
      onError={() => {
        setPlaying(false);
        if (source + 1 < sources.length) {
          seekTarget.current = time;
          setStatus("loading");
          setSource(source + 1);
        } else setStatus("error");
      }}
      onSeeking={event => {
        const el = event.currentTarget;
        if (exam && initPosition.current !== "loaded" && Math.abs(el.currentTime - examPosition.current) > 0.3) el.currentTime = examPosition.current;
        initPosition.current = null;
      }}
      onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
      onTimeUpdate={event => {
        const el = event.currentTarget;
        if (!el.seeking) examPosition.current = el.currentTime;
        setTime(el.currentTime);
        onProgress(el.currentTime);
        if (clipEnd.current !== null && el.currentTime >= clipEnd.current) {
          el.pause();
          clipEnd.current = null;
        }
      }}
      onEnded={() => { setPlaying(false); onEnded(); }}
    />
    <div className="flex flex-wrap items-center gap-3">
      <Button type="button" size="sm" disabled={status === "error" || (exam && duration > 0 && time >= duration)}
        onClick={() => {
          if (playing) {
            continueAfterFallback.current = false;
            audio.current?.pause();
          } else play();
        }}>{playing ? "Pause" : "Play"}</Button>
      <span className="tabular-nums text-sm">{clock(time)} / {clock(duration || 0)}</span>
      {exam ? <progress className="min-w-24 flex-1" value={time} max={duration || 1} aria-label="Audio progress" />
        : <input className="min-w-24 flex-1" type="range" min={0} max={duration || 1} step={0.1} value={time} aria-label="Seek audio" onChange={e => seek(Number(e.target.value))} />}
    </div>
    <div className="flex flex-wrap gap-3 text-sm">
      <label>Volume <input type="range" min={0} max={1} step={0.05} value={volume} onChange={e => {
        const next = Number(e.target.value); setVolume(next); if (audio.current) audio.current.volume = next;
      }} /></label>
      {!exam && <label>Speed <select value={speed} onChange={e => {
        const next = Number(e.target.value); setSpeed(next); if (audio.current) audio.current.playbackRate = next;
      }}>{[0.75, 1, 1.25, 1.5, 2].map(rate => <option key={rate}>{rate}</option>)}</select></label>}
    </div>
    {status === "loading" && <p role="status" className="text-sm">Audio sẽ tải khi phát.</p>}
    {(status === "error" || playError) && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{status === "error" ? "Không tải được audio từ các nguồn đã cấu hình." : "Trình duyệt chưa phát được audio. Hãy bấm Play."}</p>}
    {cues.length > 0 && <>
      <label className="text-sm"><input type="checkbox" checked={autoScroll} onChange={e => setAutoScroll(e.target.checked)} /> Tự cuộn transcript</label>
      <ol ref={transcript} className="max-h-80 overflow-y-auto text-sm">
        <TranscriptRows cues={cues} seek={seek} />
      </ol>
    </>}
  </div>;
}
