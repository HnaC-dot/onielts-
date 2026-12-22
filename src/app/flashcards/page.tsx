import React from "react";
import Link from "next/link";
import { BookOpen, Zap } from "lucide-react";
import { getLocale } from "next-intl/server";
import { getCurrentUser } from "@/lib/auth";
import { getFlashcardsForUser } from "@/lib/db";
import { getUserVocabStats } from "@/lib/vocabloop-db";
import { getServerNowMs } from "@/lib/site-content";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { totalEntries } from "@/app/vocabulary/catalog";
import { FlashcardsClient } from "@/components/flashcards-client";

export async function generateMetadata() {
  return buildPublicPageMetadata({
    title: "VocabLoop — Trạm Sạc Từ IELTS (FSRS & Lật thẻ 3D)",
    description:
      "Ôn từ vựng IELTS thông minh với thuật toán FSRS 4 cấp độ, chế độ lật thẻ 3D bằng phím Space, thanh năng lượng ghi nhớ và cứu trợ Keyword Method cùng Onie.",
    pathname: "/flashcards",
    type: "website",
    noindex: true,
  });
}

export default async function FlashcardsPage({
  searchParams,
}: {
  searchParams?: Promise<{ set?: string; mode?: string }>;
}) {
  const [locale, user, resolvedSearch] = await Promise.all([
    getLocale(),
    getCurrentUser(),
    searchParams ?? Promise.resolve<{ set?: string; mode?: string }>({}),
  ]);
  const isEn = locale === "en";
  const [{ sets, cards }, stats] = await Promise.all([
    getFlashcardsForUser(user?.id ?? null),
    getUserVocabStats(user?.id ?? null),
  ]);
  const serverNowMs = getServerNowMs();
  const requestedMode = resolvedSearch?.mode;
  const initialTab =
    requestedMode === "flip"
      ? "flip"
      : requestedMode === "vault"
        ? "vault"
        : "charge";
  const initialSetId =
    typeof resolvedSearch?.set === "string" && resolvedSearch.set.trim()
      ? resolvedSearch.set.trim()
      : undefined;

  return (
    <div className="mx-auto max-w-6xl px-3.5 py-4 sm:px-6 sm:py-6 space-y-4 sm:space-y-6">
      {/* Unified Vocabulary Ecosystem Sub-Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
        <div className="grid grid-cols-2 w-full sm:w-auto sm:inline-flex items-center gap-2">
          <Link
            href="/vocabulary"
            prefetch={false}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-emerald-400 hover:text-emerald-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-emerald-700 dark:hover:text-emerald-300"
          >
            <BookOpen className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">
              {isEn ? "Reading Vocab" : "Học theo bài"}
            </span>
          </Link>
          <span className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white shadow-2xs">
            <Zap className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">
              {isEn ? "VocabLoop (FSRS)" : "VocabLoop (FSRS)"}
            </span>
          </span>
        </div>
        <Link
          href="/vocabulary/so-tay"
          prefetch={false}
          className="hidden sm:inline text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
        >
          {isEn ? "Open Reading Notebook →" : "Mở Sổ tay bài đọc →"}
        </Link>
      </div>

      <div className="space-y-1">
        <div className="hidden sm:inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300">
          VocabLoop · FSRS
        </div>
        <h1 className="text-xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
          {isEn
            ? "VocabLoop — IELTS Vocabulary"
            : "VocabLoop — Trạm Sạc Từ IELTS"}
        </h1>
        <p className="hidden sm:block text-sm text-slate-600 dark:text-slate-400">
          {isEn
            ? `4-level FSRS spaced repetition, 3D Spacebar flip cards, live memory energy bars, and direct sync from ${totalEntries} Cambridge 21 Reading words.`
            : `Sạc nhanh 10–15 từ với thuật toán FSRS 4 cấp độ hoặc lật thẻ 3D bằng phím Space, đồng bộ trực tiếp từ kho ${totalEntries} từ Cambridge 21.`}
        </p>
      </div>

      <FlashcardsClient
        key={`${initialTab}:${initialSetId ?? "all"}`}
        initialSets={sets}
        initialCards={cards}
        initialStats={stats}
        serverNowMs={serverNowMs}
        initialTab={initialTab}
        initialSetId={initialSetId}
      />
    </div>
  );
}
