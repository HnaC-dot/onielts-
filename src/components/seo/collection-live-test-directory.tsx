import React from "react";
import Link from "next/link";
import { ArrowRight, Calculator, Layers } from "lucide-react";
import { getIeltsTestSummaries } from "@/lib/db";
import type { CollectionDirectoryRule } from "@/lib/seo-clusters";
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

export async function CollectionLiveTestDirectory({
  rule,
  isEn,
  limit = 24,
}: {
  rule: CollectionDirectoryRule;
  isEn: boolean;
  limit?: number;
}) {
  const allTests = await getIeltsTestSummaries(false).catch(() => []);
  const matched = allTests
    .filter((t) => rule.matches(t))
    .sort((a, b) => a.slug.localeCompare(b.slug, "en", { numeric: true }));

  if (matched.length === 0) return null;

  const displayed = matched.slice(0, limit);

  return (
    <section
      aria-labelledby="collection-live-directory-heading"
      className="space-y-3.5 border-t border-slate-100 pt-6 dark:border-slate-800"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
            <Layers className="h-3.5 w-3.5" aria-hidden />
            {isEn ? "Direct Practice Links" : "Vào phòng thi trực tiếp từng đề"}
          </p>
          <h2
            id="collection-live-directory-heading"
            className="text-lg font-bold text-slate-900 dark:text-white"
          >
            {isEn ? rule.titleEn : rule.titleVi}
          </h2>
        </div>
        <Badge variant="secondary">
          {matched.length} {isEn ? "tests" : "đề"}
        </Badge>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        {displayed.map((test) => (
          <Link key={test.slug} href={testHrefForSkill(test)} prefetch={false}>
            <Card className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-semibold text-slate-800 transition hover:border-emerald-500 hover:text-emerald-700 dark:text-slate-200 dark:hover:text-emerald-400">
              <span className="line-clamp-2">{isEn ? test.title_en : test.title_vi}</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden />
            </Card>
          </Link>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
        <Link
          href={rule.hubHref}
          className="inline-flex items-center gap-1 font-bold text-emerald-700 hover:underline dark:text-emerald-400"
        >
          <span>
            {isEn
              ? `Browse all ${matched.length} tests in this collection`
              : `Xem tất cả ${matched.length} đề trong bộ sưu tập`}
          </span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
        <Link
          href="/band-calculator"
          className="inline-flex items-center gap-1 font-semibold text-slate-600 hover:text-emerald-700 hover:underline dark:text-slate-400 dark:hover:text-emerald-400"
        >
          <Calculator className="h-3.5 w-3.5" aria-hidden />
          <span>{isEn ? "Convert 0–40 score to IELTS Band" : "Quy đổi số câu đúng sang Band IELTS"}</span>
        </Link>
      </div>
    </section>
  );
}
