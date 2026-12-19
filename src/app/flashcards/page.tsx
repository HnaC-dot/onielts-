import React from "react";
import { getLocale } from "next-intl/server";
import { getCurrentUser } from "@/lib/auth";
import { getFlashcardsForUser } from "@/lib/db";
import { getUserVocabStats } from "@/lib/vocabloop-db";
import { getServerNowMs } from "@/lib/site-content";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { FlashcardsClient } from "@/components/flashcards-client";

export async function generateMetadata() {
  return buildPublicPageMetadata({
    title: "VocabLoop — Trạm Sạc Từ IELTS (FSRS 4 cấp độ)",
    description:
      "Ôn từ vựng IELTS thông minh với thuật toán FSRS 4 cấp độ, thanh năng lượng ghi nhớ, cứu trợ Keyword Method cùng Onie và xuất Anki CSV.",
    pathname: "/flashcards",
    type: "website",
    noindex: true,
  });
}

export default async function FlashcardsPage() {
  const [locale, user] = await Promise.all([getLocale(), getCurrentUser()]);
  const isEn = locale === "en";
  const [{ sets, cards }, stats] = await Promise.all([
    getFlashcardsForUser(user?.id ?? null),
    getUserVocabStats(user?.id ?? null),
  ]);
  const serverNowMs = getServerNowMs();

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 space-y-6">
      <div>
        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300">
          VocabLoop · FSRS
        </div>
        <h1 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
          {isEn
            ? "VocabLoop — IELTS Vocabulary Charging Station"
            : "VocabLoop — Trạm Sạc Từ IELTS"}
        </h1>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
          {isEn
            ? "4-level FSRS spaced repetition with live memory energy bars, Keyword rescue cues from Onie, and instant capture from any IELTS passage."
            : "Sạc nhanh 10–15 từ trong 3 phút theo thuật toán FSRS 4 cấp độ, theo dõi năng lượng ghi nhớ và giải cứu từ cứng đầu cùng Onie."}
        </p>
      </div>

      <FlashcardsClient
        initialSets={sets}
        initialCards={cards}
        initialStats={stats}
        serverNowMs={serverNowMs}
        initialTab="charge"
      />
    </div>
  );
}
