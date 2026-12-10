import Link from "next/link";
import { ArrowRight, BookOpen, Clock, Headphones } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import type { IeltsTest } from "@/lib/types";

type CatalogLink = {
  href: string;
  label: string;
  count?: number;
  active?: boolean;
};

function CatalogLinkButton({ href, label, active, count }: CatalogLink) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-emerald-700 ${
        active
          ? "border-emerald-700 bg-emerald-700 text-white"
          : "border-slate-300 bg-white text-slate-700 hover:border-emerald-600 hover:text-emerald-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:text-emerald-300"
      }`}
    >
      {label}
      {count !== undefined && <span className="text-xs opacity-80">({count})</span>}
    </Link>
  );
}

export function ObjectiveCatalogHeader({
  title,
  description,
  links,
  collections,
  count,
  isEn,
}: {
  title: string;
  description: string;
  links: CatalogLink[];
  collections: CatalogLink[];
  count: number;
  isEn: boolean;
}) {
  return (
    <>
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="sm:max-w-[55%]">
          <h1 className="ht-tests-h1 text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            {title}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">{description}</p>
        </div>
        <nav
          aria-label={isEn ? "Other IELTS practice" : "Kho đề và công cụ IELTS"}
          className="flex flex-wrap items-center gap-2"
        >
          {links.map((link) => <CatalogLinkButton key={link.href} {...link} />)}
        </nav>
      </header>
      {collections.length > 0 && (
        <section aria-labelledby="objective-collection-heading" className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="objective-collection-heading" className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              {isEn ? "Test collections" : "Bộ đề"}
            </h2>
            <span className="text-xs text-slate-600 dark:text-slate-300">
              {count} {isEn ? "tests" : "đề"}
            </span>
          </div>
          <nav aria-labelledby="objective-collection-heading" className="flex flex-wrap gap-2">
            {collections.map((link) => <CatalogLinkButton key={link.href} {...link} />)}
          </nav>
        </section>
      )}
    </>
  );
}

export function ObjectiveCatalogGrid({
  entries,
  skill,
  isEn,
}: {
  entries: { test: IeltsTest; label: string }[];
  skill: "reading" | "listening";
  isEn: boolean;
}) {
  const isReading = skill === "reading";
  const Icon = isReading ? BookOpen : Headphones;
  if (!entries.length) {
    return (
      <p className="rounded-xl border border-dashed border-slate-300 p-6 text-sm dark:border-slate-700">
        {isEn ? "No tests match this filter." : "Không có đề phù hợp với bộ lọc này."}
      </p>
    );
  }

  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {entries.map(({ test, label }) => {
        const href = `/tests/${test.slug}`;
        const description = isEn
          ? test.description_en || test.description_vi
          : test.description_vi || test.description_en;

        return (
          <Card key={test.slug} className="flex flex-col justify-between p-6 transition hover:border-emerald-300 hover:shadow-md">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  <Badge className="inline-flex items-center gap-1">
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    {isReading ? "Reading" : "Listening"}
                  </Badge>
                  <Badge variant="secondary">{label}</Badge>
                </div>
                <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  {test.duration_minutes} {isEn ? "min" : "phút"}
                </span>
              </div>
              <h2 className="mt-3.5 text-base font-bold text-slate-900 dark:text-white">
                <Link href={href} prefetch={false} className="hover:underline">
                  {isEn ? test.title_en : test.title_vi}
                </Link>
              </h2>
              {description && (
                <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {description}
                </p>
              )}
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span>{test.module === "academic" ? "Academic" : "General"}</span>
                <span>·</span>
                <span>{test.questionCount} {isEn ? "questions" : "câu"}</span>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href={`${href}?mode=${isReading ? "part" : "group"}`}
                  rel="nofollow"
                  prefetch={false}
                  className="text-xs font-semibold text-slate-600 hover:text-emerald-700 hover:underline dark:text-slate-400 dark:hover:text-emerald-400"
                >
                  {isReading ? (isEn ? "By Part" : "Luyện từng phần") : (isEn ? "By Question Type" : "Luyện theo dạng")}
                </Link>
                <Link
                  href={href}
                  prefetch={false}
                  className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:underline dark:text-emerald-400"
                >
                  {isEn ? "Start Test" : "Vào phòng thi"}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
