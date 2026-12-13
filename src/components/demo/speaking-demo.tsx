"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Headphones, Lightbulb, Mic, MessageCircle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { trackEvent } from "@/lib/analytics";
import { cn } from "@/lib/utils";
import type { SpeakingSample } from "@/content/demo/speaking";
import { demoParams, type Placement } from "./demo-events";

type Props = {
  sample: SpeakingSample; placement: Placement; en: boolean;
  member: boolean; free: number; daily: number;
};

export function SpeakingDemo({ sample, placement, en, member, free, daily }: Props) {
  const player = useRef<HTMLAudioElement>(null);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState(() => {
    const word = sample.segments.findIndex(s => s.word);
    return word >= 0 ? word : sample.segments.findIndex(s => s.note);
  });
  const active = sample.segments[selected];
  const word = active?.word;
  const lang = en ? "en" : "vi";
  const scores = [
    { label: en ? "Accuracy" : "Độ chính xác", value: sample.azure.accuracyScore },
    { label: en ? "Fluency" : "Độ trôi chảy", value: sample.azure.fluencyScore },
    { label: en ? "Prosody" : "Ngữ điệu và nhịp điệu", value: sample.azure.prosodyScore },
  ];
  const seen = useRef(new Set<string>());
  useEffect(() => {
    const audio = player.current;
    const stop = () => audio?.pause();
    const open = () => {
      if (seen.current.has("open") || typeof window.gtag !== "function") return;
      seen.current.add("open");
      trackEvent("demo_open", demoParams(placement, "speaking"));
    };
    open();
    window.addEventListener("onielts:ga-ready", open);
    window.addEventListener("pagehide", stop);
    return () => {
      stop();
      window.removeEventListener("pagehide", stop);
      window.removeEventListener("onielts:ga-ready", open);
    };
  }, [placement]);

  function replay(from: number) {
    const audio = player.current;
    if (!audio) return;
    audio.currentTime = from;
    void audio.play().catch(error => {
      if (error.name !== "AbortError" && error.name !== "NotAllowedError") setFailed(true);
    });
    record("replay");
  }
  function record(action: "play" | "annotation" | "replay") {
    if (seen.current.has(action)) return;
    seen.current.add(action);
    trackEvent("demo_interact", { ...demoParams(placement, "speaking"), action });
  }
  function follow(action: "speaking" | "pricing") {
    player.current?.pause();
    trackEvent("demo_cta_click", { ...demoParams(placement, "speaking"), action });
  }

  return (
    <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
      <Card className="min-w-0 overflow-hidden">
        <div className="bg-sky-950 p-5 text-white sm:p-6">
          <h2 className="mb-3 flex items-center gap-2 font-bold">
            <Headphones aria-hidden className="size-5 text-sky-200" />
            {en ? "Listen to the answer" : "Nghe câu trả lời"}
          </h2>
          <audio ref={player} controls preload="none" src={sample.audio} className="block w-full"
            aria-label={en ? "Sample answer" : "Câu trả lời mẫu"} aria-describedby="transcript"
            onPlaying={() => { setFailed(false); record("play"); }} onError={() => setFailed(true)} />
          {failed && <p role="status" className="mt-3 text-sm text-sky-100">
            {en ? "Audio unavailable. Read the transcript below." : "Không tải được âm thanh. Bạn vẫn có thể đọc lời thoại bên dưới."}
          </p>}
        </div>
        <div className="p-5 sm:p-6">
          <h2 className="text-lg font-bold">{en ? "Transcript" : "Lời thoại"}</h2>
          <p className="mb-4 mt-1 text-sm text-slate-600 dark:text-slate-300">
            {en ? "Select a highlighted phrase for feedback. Brackets mark uncertain words in the reviewed transcript."
              : "Chọn phần tô màu để xem nhận xét. Từ trong ngoặc vuông là phần chưa nghe rõ khi đối chiếu bản ghi."}
          </p>
          <p id="transcript" lang="en" className="text-lg leading-9">
            {sample.segments.map(({ text, note }, i) => note ? (
              <button type="button" key={i} aria-pressed={i === selected} aria-controls="speaking-note"
                onClick={() => { setSelected(i); record("annotation"); }}
                className={cn("max-w-full rounded-md px-1 text-left font-medium underline decoration-dotted underline-offset-4 focus-visible:outline-2",
                  i === selected ? "bg-sky-800 text-white" : "bg-sky-100 text-sky-950 hover:bg-sky-200")}>
                {text}
              </button>
            ) : text)}
          </p>
        </div>
      </Card>
      <Card className="min-w-0 space-y-4 p-5 sm:p-6">
        <div>
          <h2 className="font-bold">{en ? "Speech analysis" : "Phân tích giọng nói"} · Azure Speech</h2>
          <dl className="mt-3 space-y-3">
            {scores.map(({ label, value }) => value === null ? null : (
              <div key={label} className="grid grid-cols-[1fr_auto] items-baseline gap-1 text-sm">
                <dt>{label}</dt>
                <dd className="font-bold tabular-nums">{value.toLocaleString(en ? "en-US" : "vi-VN")} / 100</dd>
                <div aria-hidden className="col-span-2 h-1.5 overflow-hidden rounded-full bg-sky-100 dark:bg-slate-700">
                  <div className="h-full rounded-full bg-sky-600 dark:bg-sky-400" style={{ width: value + "%" }} />
                </div>
              </div>
            ))}
          </dl>
        </div>
        <div id="speaking-note" aria-live="polite" aria-atomic="true">
          <h2 className="flex items-center gap-2 font-bold text-sky-900 dark:text-sky-200">
            <MessageCircle aria-hidden className="size-5" />{active?.word ? (en ? "Word accuracy" : "Độ chính xác của từ") : (en ? "Language notes" : "Nhận xét cách diễn đạt")}
          </h2>
          <div className="my-3 flex flex-wrap items-center gap-2">
            <blockquote lang="en" className="border-l-4 border-sky-500 pl-3 text-lg font-semibold">{active?.text}</blockquote>
            {active?.word && <span className="rounded-md bg-sky-100 px-2 py-1 text-sm font-bold text-sky-950">
              {active.word.accuracy} / 100
            </span>}
          </div>
          <p className="text-sm leading-relaxed">{active?.note?.[lang]}</p>
        </div>
        {word && !failed && (
          <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-sky-800 px-4 text-sm font-semibold text-white hover:bg-sky-900"
            onClick={() => replay(word.replayFrom)}>
            <Headphones className="size-4" aria-hidden />
            {en ? "Replay from the phrase" : "Nghe lại từ cụm này"}
          </button>
        )}
        <div className="rounded-xl bg-amber-50 p-4 text-amber-950">
          <h2 className="flex items-center gap-2 text-sm font-bold">
            <Lightbulb className="size-4" aria-hidden />{en ? "Try it yourself" : "Thử trả lời theo cách của bạn"}
          </h2>
          <p className="mt-2 text-sm leading-relaxed">{sample.nextStep[lang]}</p>
        </div>
      </Card>
      <Card className="flex flex-wrap items-center justify-between gap-4 p-5 lg:col-span-2">
        <p className="text-sm leading-relaxed">
          {!member && (en ? `Free includes ${free} Speaking evaluations a month. ` : `Free có ${free} lượt chấm Speaking mỗi tháng. `)}
          {en ? `Premium includes ${daily} Speaking evaluations a day.` : `Premium có ${daily} lượt chấm Speaking mỗi ngày.`}
        </p>
        <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto">
          <Link href="/speaking" prefetch={false} onClick={() => follow("speaking")}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 sm:w-auto">
            <Mic aria-hidden className="size-4" />{en ? "Choose a Speaking test" : "Chọn đề Speaking"}
          </Link>
          {!member && <Link href="/pricing#compare" prefetch={false} onClick={() => follow("pricing")}
            className="inline-flex min-h-12 w-full items-center justify-center rounded-xl border border-emerald-700 px-4 text-sm font-semibold text-emerald-800 hover:underline sm:w-auto dark:text-emerald-200">
            {en ? "Compare Free and Premium" : "So sánh Free và Premium"}
          </Link>}
        </div>
      </Card>
    </div>
  );
}
