"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { QuestionGradeDetail } from "@/lib/test-grader";
import type { ListeningCue, ListeningEvidence } from "@/lib/types";
import { activeListeningCue, groupListeningReviewCues, listeningEvidenceQuestionNumbers } from "@/lib/listening/playback";
import { Card } from "@/components/ui/card";

export function ListeningReviewTranscript({ cues, script, jump, details, playerRef, isEn, focusMode, onListen }: {
  cues?: ListeningCue[];
  script?: string;
  jump?: { cueId: string };
  details: QuestionGradeDetail[];
  playerRef: RefObject<HTMLDivElement | null>;
  isEn: boolean;
  focusMode: boolean;
  onListen: (cue: ListeningEvidence) => void;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const [activeCueId, setActiveCueId] = useState<string>();
  const [autoScroll, setAutoScroll] = useState(true);
  const blocks = useMemo(() => groupListeningReviewCues(cues ?? []), [cues]);
  const evidence = useMemo(() => listeningEvidenceQuestionNumbers(details), [details]);

  useEffect(() => {
    const player = playerRef.current;
    if (!player || !cues?.length) return;
    function sync(event: Event) {
      if (!(event.target instanceof HTMLAudioElement) || !cues) return;
      const index = activeListeningCue(cues, event.target.currentTime);
      setActiveCueId(cues[index]?.id);
    }
    player.addEventListener("timeupdate", sync, true);
    return () => player.removeEventListener("timeupdate", sync, true);
  }, [cues, playerRef]);

  useEffect(() => {
    if (!activeCueId || !autoScroll) return;
    const container = viewport.current;
    const cue = container?.querySelector<HTMLElement>(`[data-review-cue="${CSS.escape(activeCueId)}"]`);
    if (!container || !cue || container.scrollHeight <= container.clientHeight) return;
    const bounds = container.getBoundingClientRect();
    const position = cue.getBoundingClientRect();
    if (position.top < bounds.top || position.bottom > bounds.bottom) {
      container.scrollTop += position.top - bounds.top - container.clientHeight / 3;
    }
  }, [activeCueId, autoScroll]);

  useEffect(() => {
    if (!jump) return;
    const container = viewport.current;
    const cue = container?.querySelector<HTMLElement>(`[data-review-cue="${CSS.escape(jump.cueId)}"]`);
    if (!container || !cue) return;

    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";
    if (container.scrollHeight <= container.clientHeight) {
      cue.scrollIntoView({ behavior, block: "center" });
      return;
    }

    const offset = cue.getBoundingClientRect().top - container.getBoundingClientRect().top;
    container.scrollTo({ top: container.scrollTop + offset - container.clientHeight / 3, behavior });
  }, [jump]);

  function renderCue(cue: ListeningCue, inline: boolean) {
    const questionNumbers = evidence.get(cue.id);
    const active = cue.id === activeCueId;
    const jumpTarget = cue.id === jump?.cueId;
    const play = () => onListen({ transcriptId: cue.id, text: cue.text, startTime: cue.startTime, endTime: cue.endTime });
    const controlClass = `cursor-pointer rounded-sm hover:underline ${active ? "underline decoration-emerald-600 underline-offset-4" : ""}`;
    const content = questionNumbers?.length
      ? <mark className={`box-decoration-clone text-inherit ${jumpTarget
        ? "bg-emerald-300 underline decoration-emerald-700 underline-offset-4 dark:bg-emerald-800"
        : "bg-emerald-100 dark:bg-emerald-900/70"}`}>{cue.text}</mark>
      : cue.text;

    return <span key={cue.id} data-review-cue={cue.id} data-jump-target={jumpTarget || undefined} data-answer-evidence={questionNumbers?.length ? "true" : undefined}>
      {inline ? <span role="button" tabIndex={0} aria-current={active ? "true" : undefined}
        className={controlClass} onClick={play} onKeyDown={event => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            play();
          }
        }}>{content}</span>
        : <button type="button" onClick={play} aria-current={active ? "true" : undefined}
          className={`block w-full px-1 py-1 text-left leading-7 ${controlClass}`}>
          <strong className="me-1 text-xs font-bold uppercase">{cue.speaker} ·</strong>{content}
        </button>}
      {questionNumbers?.map(number => <span key={number}
        aria-label={isEn ? `Evidence for question ${number}` : `Dẫn chứng câu ${number}`}
        className="ms-1 inline-block rounded border border-emerald-300 px-1 text-[10px] font-bold leading-4 text-emerald-800 dark:border-emerald-800 dark:text-emerald-200">
        {number}
      </span>)}
      {inline && " "}
    </span>;
  }

  return <Card className={`min-w-0 self-start p-4 sm:p-5 lg:sticky ${focusMode ? "lg:top-16" : "lg:top-32"}`}>
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b pb-3">
      <h2 className="text-base font-bold">Transcript</h2>
      {Boolean(cues?.length) && <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
        <input type="checkbox" checked={autoScroll} onChange={event => setAutoScroll(event.target.checked)} />
        {isEn ? "Auto-scroll" : "Tự cuộn khi nghe"}
      </label>}
    </div>
    <div ref={viewport} data-review-transcript-viewport className="space-y-3 text-sm leading-7 text-slate-800 dark:text-slate-100 lg:max-h-[calc(100dvh-13rem)] lg:overflow-y-auto lg:pr-2">
      {blocks.length ? blocks.map(block => block.inline ? (
        <p key={block.cues[0].id} data-transcript-paragraph>{block.cues.map(cue => renderCue(cue, true))}</p>
      ) : (
        <div key={block.cues[0].id} className="border-b border-slate-100 dark:border-slate-800">{renderCue(block.cues[0], false)}</div>
      )) : script ? <p className="whitespace-pre-line">{script}</p>
        : <p className="text-slate-500">{isEn ? "No transcript for this Part." : "Phần này chưa có transcript."}</p>}
    </div>
  </Card>;
}
