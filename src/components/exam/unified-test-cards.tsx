"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, Clock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { CompletedTestBadge } from "@/components/exam/completed-test-badge";
import {
  PUBLIC_SKILL_META,
  PublicSkillBadge,
  type PublicSkill,
} from "@/components/public/page-shell";
import {
  CatalogQuickSearch,
  useCatalogFilter,
} from "@/components/exam/test-catalog-search";

export interface UnifiedTestCardItem {
  id: string;
  slug: string;
  skill: PublicSkill;
  title: string;
  description: string;
  sourceLabel: string;
  moduleLabel: string;
  durationMinutes: number;
  metaSummary: string;
  primaryHref: string;
  secondaryAction?: {
    href: string;
    label: string;
  };
  partLinks?: Array<{
    href: string;
    shortLabel: string;
    mobileLabel: string;
    title: string;
  }>;
}

export function UnifiedTestCardGrid({
  items,
  isEn,
  emptyLabel,
}: {
  items: UnifiedTestCardItem[];
  isEn: boolean;
  emptyLabel: string;
}) {
  const searchable = items.map((item) => ({
    ...item,
    searchText: [
      item.title,
      item.description,
      item.sourceLabel,
      item.skill,
      item.moduleLabel,
    ]
      .filter(Boolean)
      .join(" "),
  }));

  const { query, setQuery, filtered } = useCatalogFilter(searchable);

  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
        {emptyLabel}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <CatalogQuickSearch
        totalCount={items.length}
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
          {filtered.map((item) => {
            const skillMeta = PUBLIC_SKILL_META[item.skill];
            return (
              <Card
                key={item.id}
                className={`flex min-w-0 flex-col justify-between p-5 transition ${skillMeta.borderHoverCls}`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                      <PublicSkillBadge skill={item.skill} />
                      <Badge variant="secondary">{item.sourceLabel}</Badge>
                      <CompletedTestBadge slug={item.slug} isEn={isEn} />
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap pt-0.5 text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      {item.durationMinutes} {isEn ? "min" : "phút"}
                    </span>
                  </div>

                  <h2 className="mt-3.5 [overflow-wrap:anywhere] text-base font-bold leading-snug text-slate-900 dark:text-white">
                    <Link
                      href={item.primaryHref}
                      prefetch={false}
                      className="hover:text-emerald-700 hover:underline dark:hover:text-emerald-400"
                    >
                      {item.title}
                    </Link>
                  </h2>

                  {item.description && (
                    <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {item.description}
                    </p>
                  )}
                </div>

                <div className="mt-4 space-y-3 border-t border-slate-100 pt-3.5 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    <div className="flex items-center gap-2">
                      <span>{item.moduleLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.metaSummary}</span>
                    </div>
                    {item.partLinks && item.partLinks.length > 0 && (
                      <div
                        role="group"
                        aria-label={isEn ? "Practice by part" : "Luyện từng phần"}
                        className="hidden sm:flex items-center gap-1"
                      >
                        {item.partLinks.map((part) => (
                          <Link
                            key={part.href}
                            href={part.href}
                            rel="nofollow"
                            prefetch={false}
                            title={part.title}
                            className="inline-flex min-h-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs font-semibold text-slate-700 transition hover:border-emerald-500 hover:bg-emerald-50 hover:text-emerald-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:text-emerald-300"
                          >
                            {part.shortLabel}
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>

                  {item.partLinks && item.partLinks.length > 0 && (
                    <div
                      className="grid grid-cols-3 gap-1.5 sm:hidden"
                      role="group"
                      aria-label={isEn ? "Practice by part" : "Luyện từng phần"}
                    >
                      {item.partLinks.map((part) => (
                        <Link
                          key={part.href}
                          href={part.href}
                          rel="nofollow"
                          prefetch={false}
                          className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-2 text-xs font-semibold text-slate-700 transition hover:border-emerald-500 hover:text-emerald-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        >
                          {part.mobileLabel}
                        </Link>
                      ))}
                    </div>
                  )}

                  <div
                    className={
                      item.secondaryAction
                        ? "grid grid-cols-2 items-stretch gap-2"
                        : "flex items-center"
                    }
                  >
                    {item.secondaryAction && (
                      <Link
                        href={item.secondaryAction.href}
                        rel="nofollow"
                        prefetch={false}
                        className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 bg-white px-2.5 text-center text-xs font-semibold text-slate-700 transition hover:border-emerald-500 hover:text-emerald-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:text-emerald-300"
                      >
                        {item.secondaryAction.label}
                      </Link>
                    )}
                    <Link
                      href={item.primaryHref}
                      prefetch={false}
                      className={`inline-flex min-h-11 items-center justify-center gap-1 rounded-xl bg-emerald-700 px-3 text-center text-xs font-bold text-white transition hover:bg-emerald-800 ${
                        item.secondaryAction ? "" : "w-full"
                      }`}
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
