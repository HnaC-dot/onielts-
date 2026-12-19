"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, ChevronDown, Lightbulb, PenLine } from "lucide-react";
import type { DemoFeedback, DemoNote } from "@/content/demo/writing";
import type { RevisionMode } from "@/lib/writing.types";
import { computeSideBySideDiff, countWords } from "@/lib/writing-diff";
import { trackEvent } from "@/lib/analytics";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { demoParams } from "./demo-events";

interface Props {
  en: boolean;
  placement: "home" | "pricing" | "direct";
  prompt: string;
  essay: string[];
  notes: DemoNote[];
  feedback: DemoFeedback;
  revisions: Record<RevisionMode, string[]>;
  member: boolean;
  free: number;
}

type Mode = "original" | RevisionMode;

function Comparison({ original, revised, en, mark }: {
  original: string; revised: string; en: boolean; mark: boolean;
}) {
  const diff = mark ? computeSideBySideDiff(original, revised) : null;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="min-w-0 rounded-xl bg-slate-50 p-4 dark:bg-slate-800">
        <h3 className="mb-2 text-xs font-bold text-slate-600 dark:text-slate-300">{en ? "Original" : "Bản gốc"}</h3>
        <p lang="en" className="leading-7">{!diff ? original : diff.originalSegments.map((s, i) =>
          s.type === "removed" ? <del key={i} className="bg-rose-100 text-rose-950 dark:bg-rose-950/80 dark:text-rose-200">{s.text}</del> : s.text
        )}</p>
      </div>
      <div className="min-w-0 rounded-xl bg-emerald-50/70 p-4 dark:bg-emerald-950/50">
        <h3 className="mb-2 text-xs font-bold text-emerald-900 dark:text-emerald-300">{en ? "Revision" : "Bản viết lại"}</h3>
        <p lang="en" className="leading-7">{!diff ? revised : diff.revisedSegments.map((s, i) =>
          s.type === "added" ? <ins key={i} className="bg-emerald-200 text-emerald-950 dark:bg-emerald-900/80 dark:text-emerald-100">{s.text}</ins> : s.text
        )}</p>
      </div>
    </div>
  );
}

function AnnotatedParagraph({ text, notes, en, selected, select }: {
  text: string; notes: DemoNote[]; en: boolean; selected: DemoNote | null;
  select: (note: DemoNote | null) => void;
}) {
  // Finish the whole sentence before inserting feedback, even if it has multiple annotations.
  const active = selected && notes.includes(selected) ? selected : null;
  const stop = active ? text.indexOf(".", active.start) : -1;
  const split = stop < 0 ? text.length : stop + 1;
  const range = (from: number, to: number) => {
    const items = notes.filter(n => n.start >= from && n.start < to);
    const last = items.at(-1);
    return (
      <p lang="en" className="leading-8">
        {items.map((note, index) => {
          const prev = items[index - 1];
          const isOpen = active === note;
          return (
            <Fragment key={note.start}>
              {text.slice(prev ? prev.start + prev.text.length : from, note.start)}
              <span role="button" tabIndex={0} aria-expanded={isOpen} aria-controls={isOpen ? "active-note" : undefined}
                className={cn("inline cursor-pointer rounded box-decoration-clone px-0.5 text-left font-medium underline decoration-dotted underline-offset-4 focus-visible:outline-2 focus-visible:outline-emerald-600",
                  isOpen ? "bg-emerald-800 text-white" : "bg-amber-100 text-amber-950 hover:bg-amber-200 dark:bg-amber-950 dark:text-amber-200")}
                onKeyDown={event => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    if (!event.repeat) select(isOpen ? null : note);
                  }
                }}
                onClick={() => select(isOpen ? null : note)}>{note.text}</span>
            </Fragment>
          );
        })}
        {text.slice(last ? last.start + last.text.length : from, to)}
      </p>
    );
  };
  return (
    <div>
      {range(0, split)}
      {active && (
        <div id="active-note" role="status" className="my-3 rounded-xl border-l-4 border-emerald-600 bg-emerald-50 px-4 py-3 text-sm leading-relaxed text-slate-800 dark:bg-emerald-950 dark:text-slate-100">
          <p className="font-semibold text-emerald-900 dark:text-emerald-200">
            {en ? "Suggested edit" : "Gợi ý sửa"} <span aria-hidden>→</span> <span lang="en">{active.fix}</span>
          </p>
          <p className="mt-1">{active.reason}</p>
        </div>
      )}
      {split < text.length && range(split, text.length)}
    </div>
  );
}

export function WritingDemo({ en, placement, prompt, essay, notes, revisions, feedback, free, member }: Props) {
  const [mode, setMode] = useState<Mode>("original");
  const [selected, setSelected] = useState<DemoNote | null>(null);
  const [mark, setMark] = useState(true);
  const [criterion, setCriterion] = useState<number | null>(null);
  const seen = useRef(new Set<string>());
  useEffect(() => {
    const open = () => {
      if (seen.current.has("open") || typeof window.gtag !== "function") return;
      seen.current.add("open");
      trackEvent("demo_open", demoParams(placement));
    };
    open();
    window.addEventListener("onielts:ga-ready", open);
    return () => window.removeEventListener("onielts:ga-ready", open);
  }, [placement]);

  function record(action: string) {
    if (seen.current.has(action)) return;
    seen.current.add(action);
    trackEvent("demo_interact", { ...demoParams(placement), action });
  }
  const modes: Record<Mode, string> = {
    original: en ? "Original" : "Bài gốc",
    polished: en ? "Corrections" : "Sửa lỗi",
    naturalness: en ? "Natural flow" : "Viết tự nhiên",
    enhanced: en ? "Develop ideas" : "Nâng cấp lập luận",
  };
  const captions: Record<Mode, string> = {
    original: en ? `Select any of the ${notes.length} marked passages to see an edit and its rationale.`
      : `Chọn một trong ${notes.length} chỗ gạch chân để xem cách sửa và lý do.`,
    polished: en ? "Correct spelling and sentence structure, keeping the main ideas." : "Sửa chính tả và cấu trúc câu, giữ các ý chính.",
    naturalness: en ? "Connect ideas through everyday examples." : "Kết nối ý bằng ví dụ đời thường để câu văn tự nhiên hơn.",
    enhanced: en ? "Explain why the problem arises and how each solution works." : "Giải thích cơ chế của từng hệ quả và cách mỗi giải pháp xử lý vấn đề.",
  };
  const pick = (index: number | null) => {
    setCriterion(index);
    if (index !== null) record("criterion");
  };

  return (
    <div className="mt-5 grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
      <Card className="min-w-0 p-4 sm:p-6 lg:col-start-1 lg:row-start-1">
        <h2 className="text-sm font-bold text-emerald-800 dark:text-emerald-300">{en ? "Question" : "Đề bài"}</h2>
        <p lang="en" className="mt-2 text-base font-medium leading-7">{prompt}</p>
        <div role="group" aria-label={en ? "Review mode" : "Chế độ xem bài"}
          className="mt-5 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 sm:flex sm:flex-wrap dark:bg-slate-800">
          {(Object.keys(modes) as Mode[]).map(key => (
            <button key={key} type="button" aria-pressed={mode === key}
              className={cn("min-h-11 flex-1 rounded-lg px-2 text-sm font-semibold sm:flex-auto",
                mode === key ? "bg-emerald-700 text-white" : "text-slate-700 hover:bg-white dark:text-slate-200 dark:hover:bg-slate-700")}
              onClick={() => { setMode(key); setSelected(null); if (key !== "original") record(key); }}>
              {modes[key]}
            </button>
          ))}
        </div>
        <p className="my-4 flex gap-2 text-sm text-slate-600 dark:text-slate-300" role="status">
          <Lightbulb className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden />
          {captions[mode]} {mode !== "original" && `(${countWords(revisions[mode].join(" "))} ${en ? "words" : "từ"})`}
        </p>
        {mode === "polished" && (
          <label className="mb-4 flex min-h-11 cursor-pointer items-center gap-2 text-sm">
            <input className="size-4 accent-emerald-700" type="checkbox" checked={mark} onChange={() => setMark(!mark)} />
            {en ? "Mark changes" : "Đánh dấu phần thay đổi"}
          </label>
        )}
        <div className="space-y-5 text-slate-800 dark:text-slate-100">
          {essay.map((text, i) => mode === "original" ? (
            <AnnotatedParagraph key={i} text={text} en={en} selected={selected}
              notes={notes.filter(n => n.paragraph === i)}
              select={note => { setSelected(note); if (note) record("annotation"); }} />
          ) : (
            <Comparison key={i} original={text} revised={revisions[mode][i]} en={en} mark={mode === "polished" && mark} />
          ))}
        </div>
        <div className="mt-6 rounded-xl bg-slate-50 p-4 dark:bg-slate-800">
          <h2 className="font-bold">{en ? "Try this in your next essay" : "Ba việc nên làm ở bài tiếp theo"}</h2>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed">
            <li>{en ? "Give each problem a consequence and a concrete example." : "Với mỗi vấn đề, giải thích hệ quả và thêm một ví dụ cụ thể."}</li>
            <li>{en ? "Pair each barrier with a solution, such as lunchtime sports for busy pupils." : "Ghép từng trở ngại với một giải pháp, như tổ chức thể thao giờ trưa cho học sinh bận rộn."}</li>
            <li>{en ? "Check the subject of each sentence and proofread repeated words like “exercise”." : "Rà lại chủ ngữ của từng câu và chính tả các từ lặp lại như “exercise”."}</li>
          </ol>
        </div>
      </Card>

      <div className="order-first min-w-0 space-y-4 lg:order-none lg:col-start-2 lg:row-start-1 lg:sticky lg:top-20">
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between gap-3 bg-emerald-900 px-5 py-4 text-white">
            <div>
              <h2 className="text-lg font-bold">
                {en ? (
                  <>
                    <span className="whitespace-nowrap">Task 2</span> estimate
                  </>
                ) : (
                  <>
                    Điểm tham khảo <span className="whitespace-nowrap">Task 2</span>
                  </>
                )}
              </h2>
              <p className="mt-1 text-xs text-emerald-100">{en ? "Select a criterion for feedback" : "Chọn tiêu chí để đọc nhận xét"}</p>
            </div>
            <strong className="shrink-0 text-3xl tabular-nums">{feedback.band.toFixed(1)}<span className="text-sm text-emerald-100"> / 9</span></strong>
          </div>
          <div className="divide-y divide-slate-100 px-4 dark:divide-slate-800">
            {feedback.criteria.map((item, i) => (
              <div key={item.label}>
                <button type="button" className="flex min-h-14 w-full items-center gap-3 py-2 text-left text-sm font-semibold hover:text-emerald-700 dark:hover:text-emerald-300"
                  aria-expanded={criterion === i} aria-controls={`criterion-${i}`} onClick={() => pick(criterion === i ? null : i)}>
                  <span className="flex-1">{item.label}</span>
                  <span className="tabular-nums text-emerald-800 dark:text-emerald-300">{item.score.toFixed(1)}</span>
                  <ChevronDown className={cn("size-4", criterion === i && "rotate-180")} aria-hidden />
                </button>
                <p id={`criterion-${i}`} hidden={criterion !== i} className="pb-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{item.comment}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card className="min-w-0 space-y-3 p-5 lg:col-span-2">
        <h2 className="text-xl font-bold">{en ? "Ready to write your own answer?" : "Bạn muốn thử với bài viết của mình?"}</h2>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {!member && (en ? `Free includes ${free} Writing evaluations a month. ` : `Free có ${free} lượt chấm Writing mỗi tháng. `)}
          {en ? "Premium Writing credits refresh daily." : "Lượt chấm Writing của gói Premium được cấp lại mỗi ngày."}
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href="/writing" prefetch={false}
            onClick={() => trackEvent("demo_cta_click", { ...demoParams(placement), action: "writing" })}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 text-sm font-bold text-white hover:bg-emerald-800 sm:w-auto">
            <PenLine className="size-4" aria-hidden />{en ? "Choose a Writing task" : "Chọn đề Writing"}
          </Link>
          {!member && (
            <Link href="/pricing#compare" prefetch={false}
              onClick={() => trackEvent("demo_cta_click", { ...demoParams(placement), action: "pricing" })}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-emerald-700 px-4 text-sm font-semibold text-emerald-800 hover:underline sm:w-auto dark:text-emerald-200">
              {en ? "Compare Free and Premium" : "So sánh Free và Premium"}<ArrowRight className="size-4" aria-hidden />
            </Link>
          )}
        </div>
      </Card>
    </div>
  );
}
