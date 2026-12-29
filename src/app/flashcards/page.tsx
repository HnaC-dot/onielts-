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
import {
  PublicPageHeader,
  PublicPageShell,
  publicPageStyles as ps,
} from "@/components/public/page-shell";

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
    <PublicPageShell pattern="workspace" tight>
      <PublicPageHeader
        title={isEn ? "VocabLoop — IELTS Flashcards" : "VocabLoop — Trạm Sạc Từ IELTS"}
        description={
          isEn
            ? `FSRS spaced repetition, 3D Spacebar flip cards, and direct sync from ${totalEntries} Cambridge 21 Reading words.`
            : `Ôn từ vựng theo thuật toán FSRS 4 cấp độ hoặc lật thẻ 3D bằng phím Space, đồng bộ trực tiếp từ kho ${totalEntries} từ Cambridge 21.`
        }
        headingClassName="ht-pages-h1 text-2xl sm:text-3xl font-bold"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/vocabulary" prefetch={false} className={ps.utilityLink}>
              <BookOpen className="h-4 w-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
              {isEn ? "Reading Vocab" : "Học theo bài"}
            </Link>
            <span className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 text-xs font-bold text-white">
              <Zap className="h-4 w-4 shrink-0" aria-hidden="true" />
              VocabLoop (FSRS)
            </span>
            <Link
              href="/vocabulary/so-tay"
              prefetch={false}
              className="hidden sm:inline-flex min-h-11 items-center px-2 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
            >
              {isEn ? "Reading Notebook →" : "Sổ tay bài đọc →"}
            </Link>
          </div>
        }
      />

      <FlashcardsClient
        key={`${initialTab}:${initialSetId ?? "all"}`}
        initialSets={sets}
        initialCards={cards}
        initialStats={stats}
        serverNowMs={serverNowMs}
        initialTab={initialTab}
        initialSetId={initialSetId}
      />
    </PublicPageShell>
  );
}
