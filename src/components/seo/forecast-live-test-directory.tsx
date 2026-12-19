import React from "react";
import Link from "next/link";
import { ArrowRight, Sparkles } from "lucide-react";
import { getIeltsTestSummaries } from "@/lib/db";
import { getTestSource } from "@/lib/test-sources";
import type { IeltsTest } from "@/lib/types";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

function testHrefForSkill(test: IeltsTest): string {
  if (test.skill === "writing" && (test.writingExam || test.writingSource)) {
    return `/writing/${test.slug}`;
  }
  if (test.skill === "speaking" && (test.speakingExam || test.speakingSource)) {
    return `/speaking/${test.slug}`;
  }
  return `/tests/${test.slug}`;
}

function periodRank(test: IeltsTest): number {
  const hay = `${test.slug} ${test.title_vi} ${test.title_en}`.toLowerCase();
  if (hay.includes("2027") && (hay.includes("q1") || hay.includes("quy-1"))) return 0;
  if (hay.includes("q3-2026") || hay.includes("q3 2026") || hay.includes("quy-3")) return 1;
  if (hay.includes("q2-2026") || hay.includes("q2 2026") || hay.includes("quy-2")) return 2;
  return 3;
}

export async function ForecastLiveTestDirectory({
  skill,
  isEn,
}: {
  skill: IeltsTest["skill"];
  isEn: boolean;
}) {
  const allTests = await getIeltsTestSummaries(false).catch(() => []);
  const forecastTests = allTests
    .filter((t) => t.skill === skill && getTestSource(t) === "forecast")
    .sort((a, b) => {
      const rankDiff = periodRank(a) - periodRank(b);
      if (rankDiff !== 0) return rankDiff;
      return a.slug.localeCompare(b.slug, "en", { numeric: true });
    });

  if (forecastTests.length === 0) return null;

  const skillLabel =
    skill === "writing"
      ? "IELTS Writing"
      : skill === "reading"
      ? "IELTS Reading"
      : skill === "listening"
      ? "IELTS Listening"
      : "IELTS Speaking";

  return (
    <section
      aria-labelledby="live-forecast-directory-heading"
      className="space-y-3 border-t border-slate-100 pt-6 dark:border-slate-800"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
            <Sparkles className="h-3.5 w-3.5" />
            {isEn ? "Auto-synced live test bank" : "Tự động đồng bộ từ kho đề trực tuyến"}
          </p>
          <h2
            id="live-forecast-directory-heading"
            className="text-lg font-bold text-slate-900 dark:text-white"
          >
            {isEn
              ? `All ${forecastTests.length} live ${skillLabel} Forecast tests`
              : `Toàn bộ ${forecastTests.length} đề ${skillLabel} Forecast đang mở luyện tập`}
          </h2>
        </div>
        <Badge variant="secondary">{forecastTests.length} {isEn ? "tests" : "đề"}</Badge>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        {forecastTests.map((test) => (
          <Link key={test.slug} href={testHrefForSkill(test)} prefetch={false}>
            <Card className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-semibold text-slate-800 transition hover:border-emerald-500 hover:text-emerald-700 dark:text-slate-200 dark:hover:text-emerald-400">
              <span className="line-clamp-2">{isEn ? test.title_en : test.title_vi}</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 opacity-70" />
            </Card>
          </Link>
        ))}
      </div>
    </section>
  );
}
