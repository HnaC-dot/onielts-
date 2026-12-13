import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { ChevronLeft } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { FREE_LIMITS, getPremiumDailyAiLimit } from "@/lib/usage-limits";
import { getSpeakingSample } from "@/content/demo/speaking";
import { SpeakingDemo } from "@/components/demo/speaking-demo";

export const metadata: Metadata = {
  title: "Speaking Part 1 · Câu trả lời mẫu | Ôn IELTS",
  robots: { index: false, follow: false },
};

export default async function SpeakingDemoPage({ searchParams }: {
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  const sample = getSpeakingSample();
  if (!sample) notFound();
  const [locale, user, { from }] = await Promise.all([getLocale(), getCurrentUser(), searchParams]);
  const en = locale === "en";
  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
      <Link href="/" className="inline-flex items-center gap-1 text-sm font-medium text-sky-800 hover:underline dark:text-sky-300">
        <ChevronLeft className="size-4" aria-hidden />{en ? "Home" : "Trang chủ"}
      </Link>
      <div className="my-4 flex flex-wrap items-center gap-2 text-xs font-semibold">
        <span className="rounded-lg bg-sky-100 px-2.5 py-1 text-sky-900">Speaking Part 1</span>
        {en ? "No credits used" : "Không trừ lượt chấm"}
      </div>
      <h1 className="text-balance text-2xl font-bold tracking-tight sm:text-4xl" lang="en">{sample.question}</h1>
      <p className="mb-6 mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
        {en ? "Azure Speech analysed this recording. Scores out of 100 describe this answer only and do not predict an IELTS band."
          : "Azure Speech phân tích bản ghi này theo thang 100. Điểm chỉ áp dụng cho câu trả lời mẫu và không quy đổi sang band IELTS."}
      </p>
      <SpeakingDemo sample={sample} en={en} member={!!user?.isPremium}
        placement={from === "home" || from === "pricing" ? from : "direct"}
        free={FREE_LIMITS.speaking_eval.limit} daily={getPremiumDailyAiLimit()} />
    </div>
  );
}
