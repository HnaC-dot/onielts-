"use client";

import Link from "next/link";
import { useState } from "react";
import { CheckCircle2, Headphones, ListChecks, Volume2 } from "lucide-react";
import type { ClozeCue, ClozePart, DictationPlayback } from "@/lib/listening/dictation";
import type { ListeningEvidence } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ExamLeaveDialog, useExamLeaveGuard } from "./exam-leave-guard";
import { ListeningPlayer } from "./listening-player";

const modeClass = "inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold";
const inactiveMode = `${modeClass} text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800`;

export function ListeningDictationClient({ title, slug, parts, initialPart, questionCount, isEn }: {
  title: string; slug: string; parts: ClozePart[]; initialPart: number; questionCount: number; isEn: boolean;
}) {
  const [index, setIndex] = useState(Math.max(0, parts.findIndex(part => part.partNumber === initialPart + 1)));
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [results, setResults] = useState<Record<number, { expected: string; correct: boolean }>>();
  const [evidence, setEvidence] = useState<ListeningEvidence>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const part = parts[index];
  const total = parts.reduce((count, part) => count + part.questions.length, 0);
  const completed = Object.values(answers).filter(value => value.trim()).length;
  const score = results ? Object.values(results).filter(r => r.correct).length : 0;
  const leaveGuard = useExamLeaveGuard({
    enabled: (completed > 0 && !results) || busy,
  });

  async function checkAnswers() {
    setError("");
    setBusy(true);
    try {
      const res = await fetch("/api/tests/listening-dictation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, answers }),
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok) {
        const msg =
          payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string"
            ? payload.error
            : isEn
            ? "Could not check the answers. Try again."
            : "Chưa kiểm tra được đáp án. Bạn hãy thử lại.";
        throw new Error(msg);
      }
      setResults(payload);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : (isEn ? "Unable to check answers." : "Chưa kiểm tra được đáp án."));
    } finally { setBusy(false); }
  }

  function replay(cue: ClozeCue, playback: DictationPlayback = cue) {
    setEvidence({ transcriptId: cue.id, text: "", startTime: playback.startTime, endTime: playback.endTime });
  }

  function replayLine(cue: ClozeCue) {
    const blanks = cue.segments.flatMap(segment => "blank" in segment ? [segment.blank] : []);
    replay(cue, blanks.length === 1 ? part?.blankPlayback?.[blanks[0]] : undefined);
  }

  function jumpToBlank(partIdx: number, questionNumber: number) {
    const targetPart = parts[partIdx];
    const targetCue = targetPart?.cues.find(cue =>
      cue.segments.some(seg => "blank" in seg && seg.blank === questionNumber)
    );
    if (partIdx !== index) setIndex(partIdx);
    if (targetCue) replay(targetCue, targetPart.blankPlayback?.[questionNumber]);
    window.setTimeout(() => {
      const input = document.getElementById(`dictation-${questionNumber}`);
      input?.scrollIntoView({ behavior: "smooth", block: "center" });
      input?.focus();
    }, partIdx !== index ? 60 : 20);
  }

  const blankLocations = parts.flatMap((entry, partIdx) =>
    entry.questions.map(number => ({ number, partIdx }))
  );

  const examUrl = `/tests/${slug}`;
  return <div className="mx-auto max-w-[1440px] space-y-4 px-4 py-6 sm:px-6">
    <ExamLeaveDialog
      open={leaveGuard.isOpen}
      isEn={isEn}
      draftSavedNote={false}
      onStay={leaveGuard.cancelLeave}
      onConfirmLeave={leaveGuard.confirmLeave}
    />
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-xl font-bold">{title}</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          {isEn ? "Listen and fill the numbered blanks with the words you hear. They may express the correct IELTS answer in different words." : "Nghe và điền đúng từ hoặc cụm từ trong audio. Với câu chọn đáp án, lời thoại có thể diễn đạt cùng ý bằng từ khác."}
        </p>
      </div>
      <Button type="button" disabled={busy || completed === 0} onClick={checkAnswers}>
        {isEn ? "Check answers" : "Kiểm tra đáp án"} ({completed}/{total})
      </Button>
    </header>
    {part && <div className="sticky top-[65px] z-30 rounded-xl bg-white dark:bg-slate-950">
      <ListeningPlayer key={part.id}
        section={{ ...part, questions: [] }}
        exam={false} autoplay={false} initialTime={0} evidence={evidence}
        onEnded={() => {}} onProgress={() => {}} />
    </div>}
    <Card className="space-y-3 rounded-2xl bg-slate-50/90 p-3 dark:bg-slate-900/70">
      <nav aria-label={isEn ? "Practice mode" : "Chế độ luyện tập"} className="inline-flex flex-wrap items-center gap-1 rounded-xl border bg-white p-1 dark:bg-slate-950">
        <Link className={inactiveMode} href={examUrl}><CheckCircle2 className="size-3.5" />{isEn ? `Full Test (${questionCount}Q)` : `Thi đủ đề (${questionCount} câu)`}</Link>
        <Link className={inactiveMode} href={`${examUrl}?mode=group&part=${part?.partNumber ?? initialPart + 1}`}><ListChecks className="size-3.5" />{isEn ? "Practice by Question Type" : "Luyện theo dạng"}</Link>
        <span aria-current="page" className={`${modeClass} bg-emerald-600 text-white`}><Headphones className="size-3.5" />{isEn ? "Dictation" : "Nghe chép"}</span>
      </nav>
      <nav aria-label="Parts" className="flex flex-wrap gap-1.5">
        {parts.map((entry, i) => <button type="button" key={entry.id} aria-pressed={i === index}
          className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${i === index ? "border-emerald-700 bg-emerald-600 text-white" : "bg-white hover:border-emerald-500 dark:bg-slate-950"}`}
          onClick={() => { setEvidence(undefined); setIndex(i); }}>
          Part {entry.partNumber}{entry.questions.length > 0 && ` · ${entry.questions.length} ${isEn ? "blanks" : "ô trống"}`}
        </button>)}
      </nav>
      {blankLocations.length > 0 && (
        <nav aria-label={isEn ? "Question numbers" : "Chuyển nhanh theo số câu"} className="flex flex-wrap gap-1">
          {blankLocations.map(({ number, partIdx }) => {
            const result = results?.[number];
            const filled = Boolean(answers[number]?.trim());
            const cls = result
              ? result.correct ? "border-emerald-600 bg-emerald-600 text-white" : "border-red-500 bg-red-500 text-white"
              : filled ? "border-emerald-600 bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"
              : partIdx === index ? "border-emerald-400 bg-white text-slate-800 dark:bg-slate-950 dark:text-slate-100"
              : "border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300";
            return (
              <button key={number} type="button" onClick={() => jumpToBlank(partIdx, number)}
                aria-label={isEn ? `Jump to question ${number}` : `Nghe câu ${number}`}
                className={`flex h-7 w-7 items-center justify-center rounded-md border text-[11px] font-bold transition hover:border-emerald-600 ${cls}`}>
                {number}
              </button>
            );
          })}
        </nav>
      )}
    </Card>
    {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
    {results && <p role="status" className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">{isEn ? "Dictation score" : "Điểm nghe chép"} · {score}/{total}</p>}
    {total < questionCount && <p className="text-sm text-slate-600 dark:text-slate-300">
      {total > 0
        ? (isEn ? `${total}/${questionCount} blanks have a matching transcript cue.` : `Đã đối chiếu được ${total}/${questionCount} ô với transcript.`)
        : (isEn ? "No numbered blanks have been matched to the transcript yet." : "Đề này chưa có ô trống đã đối chiếu với transcript.")}
    </p>}
    {part && <Card className="space-y-4 p-4 sm:p-6">
      <h2 className="text-lg font-bold">Part {part.partNumber} · {part.title}</h2>
      {!part.cues.length && <p className="text-sm text-slate-600 dark:text-slate-300">
        {isEn ? "This Part does not have a transcript yet." : "Part này chưa có transcript."}
      </p>}
      <ol className="space-y-2">
        {part.cues.map(cue => <li key={cue.id} className="flex items-start gap-2 rounded-lg border border-slate-100 px-2 py-1.5 dark:border-slate-800">
          <button type="button" className="mt-1 rounded p-1 text-emerald-700 hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-950"
            onClick={() => replayLine(cue)} aria-label={isEn ? "Play this line" : "Nghe lại câu này"}><Volume2 className="size-4" /></button>
          <p className="min-w-0 flex-1 text-sm leading-8">
            <strong className="me-2 text-xs uppercase text-slate-500">{cue.speaker}</strong>
            {cue.segments.map((segment, i) => {
              if ("text" in segment) return <span key={i}>{segment.text}</span>;
              const n = segment.blank;
              const result = results?.[n];
              const status = result ? (result.correct ? "border-emerald-600" : "border-red-600") : "border-slate-300 dark:border-slate-600";
              return <span key={n} className="mx-1 inline-flex max-w-full flex-wrap items-center gap-1 align-middle">
                <label htmlFor={`dictation-${n}`} onClick={() => replay(cue, part.blankPlayback?.[n])} className="cursor-pointer rounded bg-slate-100 px-1.5 text-xs font-bold hover:bg-emerald-100 dark:bg-slate-800 dark:hover:bg-emerald-950">{n}</label>
                <input id={`dictation-${n}`} aria-label={isEn ? `Answer ${n}` : `Đáp án câu ${n}`}
                  className={`h-8 w-36 max-w-[45vw] rounded-md border bg-white px-2 text-sm dark:bg-slate-950 ${status}`}
                  autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={300} disabled={busy}
                  value={answers[n] ?? ""} onChange={event => {
                    const value = event.target.value;
                    setAnswers(prev => ({ ...prev, [n]: value }));
                    setResults(undefined);
                  }} />
                {result && <span className={`text-xs font-semibold ${result.correct ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}>
                  {result.correct ? (isEn ? "Correct" : "Đúng") : result.expected}
                </span>}
              </span>;
            })}
          </p>
        </li>)}
      </ol>
    </Card>}
  </div>;
}
