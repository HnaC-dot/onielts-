"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, Clock } from "lucide-react";
import { onieFeatureText } from "@/lib/onie-copy";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { CompletedTestBadge } from "@/components/exam/completed-test-badge";
import {
  PUBLIC_SKILL_META,
  PublicFilterPill,
  PublicPageHeader,
  PublicSkillBadge,
  publicPageStyles as ps,
} from "@/components/public/page-shell";
import { CatalogQuickSearch, useCatalogFilter } from "@/components/exam/test-catalog-search";
import type { IeltsTest } from "@/lib/types";

type CatalogLink = {
  href: string;
  label: string;
  count?: number;
  active?: boolean;
};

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
    <div className="space-y-4">
      <PublicPageHeader
        title={title}
        description={description}
        headingClassName="ht-tests-h1 text-2xl sm:text-3xl font-bold"
        actions={
          links.length > 0 ? (
            <nav
              aria-label={isEn ? "Other IELTS practice" : "Kho đề và công cụ IELTS"}
              className="flex items-center gap-2 overflow-x-auto no-scrollbar max-w-full sm:flex-wrap sm:overflow-visible"
            >
              {links.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  rel={link.href.includes("?") ? "nofollow" : undefined}
                  prefetch={false}
                  className={ps.utilityLink}
                >
                  {link.label}
                </Link>
              ))}
            </nav>
          ) : undefined
        }
      />

      {collections.length > 0 && (
        <section
          aria-labelledby="objective-collection-heading"
          className={ps.filterRow}
        >
          <div className={ps.filterMeta}>
            <h2
              id="objective-collection-heading"
              className="text-xs font-semibold text-slate-600 dark:text-slate-400"
            >
              {isEn ? "Collections" : "Bộ đề"}
            </h2>
            <span className="text-xs font-medium text-slate-600 tabular-nums dark:text-slate-400">
              {count} {isEn ? (count === 1 ? "test" : "tests") : "đề"}
            </span>
          </div>
          <nav
            aria-labelledby="objective-collection-heading"
            className={ps.filterRail}
          >
            {collections.map((link) => (
              <PublicFilterPill
                key={link.href}
                href={link.href}
                label={link.label}
                count={link.count}
                active={link.active}
              />
            ))}
          </nav>
        </section>
      )}
    </div>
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
  const skillMeta = PUBLIC_SKILL_META[skill];

  const searchable = entries.map((entry) => ({
    ...entry,
    id: entry.test.slug,
    searchText: [
      entry.test.title_vi,
      entry.test.title_en,
      entry.test.description_vi,
      entry.test.description_en,
      entry.label,
      entry.test.module,
    ]
      .filter(Boolean)
      .join(" "),
  }));

  const { query, setQuery, filtered } = useCatalogFilter(searchable);

  if (!entries.length) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
        {isEn ? "No tests match this filter." : "Không có đề phù hợp với bộ lọc này."}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <CatalogQuickSearch
        totalCount={entries.length}
        shownCount={filtered.length}
        isEn={isEn}
        query={query}
        onQueryChange={setQuery}
      />

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-2 dark:border-slate-700 dark:bg-slate-900">
          <p className="text-sm font-semibold text-slate-900 dark:text-white">
            {isEn ? "No matching tests found" : "Không tìm thấy đề thi phù hợp"}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isEn
              ? "Try a shorter keyword or clear the search filter."
              : "Hãy thử từ khóa ngắn hơn hoặc xóa ô tìm kiếm."}
          </p>
          <button
            type="button"
            onClick={() => setQuery("")}
            className="mt-1 inline-flex min-h-11 items-center rounded-xl border border-slate-200 px-4 text-xs font-semibold text-emerald-700 hover:border-emerald-500 dark:border-slate-700 dark:text-emerald-400 cursor-pointer"
          >
            {isEn ? "Clear search" : "Xóa tìm kiếm"}
          </button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map(({ test, label }) => {
            const href = `/tests/${test.slug}`;
            const description = isEn
              ? test.description_en || test.description_vi
              : test.description_vi || test.description_en;

            return (
              <Card
                key={test.slug}
                className={`flex min-w-0 flex-col justify-between p-5 transition ${skillMeta.borderHoverCls}`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                      <PublicSkillBadge skill={skill} />
                      <Badge variant="secondary">{label}</Badge>
                      <CompletedTestBadge slug={test.slug} isEn={isEn} />
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap pt-0.5 text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      {test.duration_minutes} {isEn ? "min" : "phút"}
                    </span>
                  </div>

                  <h2 className="mt-3.5 [overflow-wrap:anywhere] text-base font-bold leading-snug text-slate-900 dark:text-white">
                    <Link
                      href={href}
                      prefetch={false}
                      className="hover:text-emerald-700 hover:underline dark:hover:text-emerald-400"
                    >
                      {isEn ? test.title_en : test.title_vi}
                    </Link>
                  </h2>

                  {description && (
                    <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {onieFeatureText(description)}
                    </p>
                  )}
                </div>

                <div className="mt-4 space-y-3 border-t border-slate-100 pt-3.5 dark:border-slate-800">
                  <div className="flex items-center gap-2 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    <span>{test.module === "academic" ? "Academic" : "General"}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {test.questionCount} {isEn ? "questions" : "câu"}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 items-stretch gap-2">
                    <Link
                      href={`${href}?mode=${isReading ? "part" : "group"}&part=1`}
                      rel="nofollow"
                      prefetch={false}
                      className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 bg-white px-2.5 text-center text-xs font-semibold text-slate-700 transition hover:border-emerald-500 hover:text-emerald-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:text-emerald-300"
                    >
                      {isReading
                        ? isEn
                          ? "By Part"
                          : "Luyện từng phần"
                        : isEn
                        ? "By Type"
                        : "Luyện theo dạng"}
                    </Link>
                    <Link
                      href={href}
                      prefetch={false}
                      className="inline-flex min-h-11 items-center justify-center gap-1 rounded-xl bg-emerald-700 px-3 text-center text-xs font-bold text-white transition hover:bg-emerald-800"
                    >
                      <span>{isEn ? "Start Test" : "Vào phòng thi"}</span>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
