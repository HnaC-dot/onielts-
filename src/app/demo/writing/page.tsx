import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { ChevronLeft } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { FREE_LIMITS, getPremiumDailyAiLimit } from "@/lib/usage-limits";
import { demoEnabled, essay, getFeedback, getNotes, prompt, revisions, wordCount } from "@/content/demo/writing";
import { WritingDemo } from "@/components/demo/writing-demo";

export const metadata: Metadata = {
  title: "Writing Task 2 · Bài chấm mẫu | Ôn IELTS",
  robots: { index: false, follow: false },
};

export default async function WritingDemoPage({ searchParams }: {
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  if (!demoEnabled()) notFound();
  const [locale, user, { from }] = await Promise.all([getLocale(), getCurrentUser(), searchParams]);
  const en = locale === "en";
  const placement = from === "home" || from === "pricing" ? from : "direct";
  return (
    <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6 sm:py-8">
      <Link href="/" className="inline-flex items-center gap-1 text-sm font-medium text-emerald-800 hover:underline dark:text-emerald-300">
        <ChevronLeft className="size-4" aria-hidden />{en ? "Home" : "Trang chủ"}
      </Link>
      <div className="my-4 flex flex-wrap items-center gap-2 text-xs font-semibold">
        <span className="rounded-lg bg-emerald-100 px-2.5 py-1 text-emerald-900">Writing Task 2</span>
        <span className="text-slate-600 dark:text-slate-300">{wordCount} {en ? "words" : "từ"} · {en ? "No credits used" : "Không trừ lượt chấm"}</span>
      </div>
      <h1 className="text-balance text-2xl font-bold tracking-tight sm:text-4xl">
        {en ? "Sample assessment: Young people and exercise" : "Bài chấm mẫu về thói quen vận động của giới trẻ"}
      </h1>
      <p className="mt-2 max-w-4xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
        {en ? "This Onie demo uses prewritten feedback. The estimated band applies to Task 2 only. The revised versions have not been scored."
          : "Bản minh họa Onie dùng nhận xét soạn sẵn cho bài viết này. Điểm tham khảo chỉ áp dụng cho Task 2. Các bản viết lại chưa được chấm điểm."}
      </p>
      <WritingDemo en={en} placement={placement} prompt={prompt} essay={essay} feedback={getFeedback(en)}
        notes={getNotes(en)} revisions={revisions} member={!!user?.isPremium}
        free={FREE_LIMITS.writing_eval.limit} daily={getPremiumDailyAiLimit()} />
    </div>
  );
}
