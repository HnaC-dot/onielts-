import Link from "next/link";
import { ArrowUpRight, BookOpenCheck, ChevronRight, Sparkles } from "lucide-react";
import { getFeedback, getNotes } from "@/content/demo/writing";
import { DemoImpression } from "./demo-events";

export function WritingPreview({ en }: { en: boolean }) {
  const { band, criteria } = getFeedback(en);
  const example = getNotes(en).find(note => note.text.includes("decifit"));
  return (
    <div className="min-w-0 lg:col-span-5">
      <DemoImpression placement="home">
        <Link href="/demo/writing?from=home" prefetch={false}
          className="group block rounded-3xl border border-emerald-200 bg-white p-4 shadow-[0_14px_48px_-22px_rgba(6,95,70,.35)] transition hover:border-emerald-500 focus-visible:outline-2 focus-visible:outline-emerald-700 sm:p-6 dark:border-emerald-900 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <BookOpenCheck aria-hidden className="size-5 text-emerald-600" />Writing Task 2
            </span>
            <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-sm font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
              {en ? "Sample · No credits used" : "Bài mẫu · Không trừ lượt"}
            </span>
          </div>
          <div className="mt-4 hidden items-center gap-5 sm:flex">
            <div className="grid size-28 shrink-0 place-items-center rounded-full p-1.5"
              style={{ background: `conic-gradient(#047857 ${band / 9 * 100}%, #e0eee8 0)` }}>
              <div className="flex size-full flex-col items-center justify-center rounded-full bg-white dark:bg-slate-900">
                <span className="text-sm text-slate-600 dark:text-slate-300">{en ? "Estimate" : "Tham khảo"}</span>
                <strong className="text-3xl tabular-nums text-emerald-800 dark:text-emerald-300">{band.toFixed(1)}</strong>
              </div>
            </div>
            <div className="min-w-0 flex-1 space-y-2">
              {criteria.map(c => (
                <div key={c.label}>
                  <div className="flex justify-between gap-2 text-sm text-slate-700 dark:text-slate-200">
                    <span>{c.label}</span><b className="tabular-nums">{c.score.toFixed(1)}</b>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-700">
                    <div className="h-full rounded-full bg-emerald-700 dark:bg-emerald-400" style={{ width: `${c.score / 9 * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
          {example && (
            <div className="my-4 rounded-2xl bg-slate-50 p-3.5 dark:bg-slate-800">
              <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200">
                <Sparkles aria-hidden className="size-4 text-emerald-700 dark:text-emerald-400" />
                {en ? "Word choice changes the meaning" : "Chọn sai từ làm đảo nghĩa"}
              </p>
              <p lang="en" className="text-sm leading-relaxed">
                <del className="block text-rose-700 dark:text-rose-300">{example.text}</del>
                <ins className="block font-semibold text-emerald-800 no-underline dark:text-emerald-300">{example.fix}</ins>
              </p>
            </div>
          )}
          <div className="flex items-center justify-between gap-1 text-sm font-bold text-emerald-800 dark:text-emerald-300">
            {en ? "Explore the full assessment" : "Xem bài chấm và cách sửa"}
            <ChevronRight aria-hidden className="size-5 transition-transform group-hover:translate-x-1" />
          </div>
        </Link>
      </DemoImpression>
    </div>
  );
}

export function PricingDemoLink({ en }: { en: boolean }) {
  // Open separately so even an applied promo and a plan selected in memory stay intact.
  return (
    <DemoImpression placement="pricing">
      <Link href="/demo/writing?from=pricing" prefetch={false} target="_blank" rel="noopener noreferrer"
        className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-50 p-3 text-center text-sm font-semibold text-emerald-800 hover:underline dark:bg-emerald-950 dark:text-emerald-200">
        {en ? "See a Writing assessment in a new tab" : "Xem bài chấm Writing mẫu trong thẻ mới"}
        <ArrowUpRight className="size-4 shrink-0" aria-hidden />
      </Link>
    </DemoImpression>
  );
}
