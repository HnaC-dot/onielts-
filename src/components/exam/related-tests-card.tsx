import React from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Card } from "@/components/ui/card";

export interface RelatedExamLink {
  slug: string;
  title: string;
  href: string;
  skillLabel?: string;
}

export function RelatedTestsCard({
  tests,
  hubHref,
  hubLabel,
  isEn = false,
  compact = false,
}: {
  tests?: RelatedExamLink[];
  hubHref: string;
  hubLabel: string;
  isEn?: boolean;
  compact?: boolean;
}) {
  if (!tests || tests.length === 0) return null;

  return (
    <Card className={compact ? "p-4 space-y-2.5" : "p-5 space-y-3"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
          {isEn ? "Recommended Next Practice Tests" : "Đề luyện tiếp theo gợi ý cùng kỹ năng"}
        </h3>
        <Link
          href={hubHref}
          prefetch={false}
          className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
        >
          {hubLabel}
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {tests.slice(0, 6).map((item) => (
          <Link
            key={item.slug}
            href={item.href}
            prefetch={false}
            className="group flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-xs font-semibold text-slate-800 transition hover:border-emerald-500 hover:bg-emerald-50/50 hover:text-emerald-800 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-200 dark:hover:border-emerald-600 dark:hover:text-emerald-300"
          >
            <span className="line-clamp-2">{item.title}</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-emerald-600" />
          </Link>
        ))}
      </div>
    </Card>
  );
}
