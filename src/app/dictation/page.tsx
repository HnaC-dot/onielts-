import React from "react";
import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import { getDictationLessons } from "@/lib/db";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { fetchYouTubeChannelFeeds } from "@/lib/youtube-dictation-server";
import { DictationHubClient } from "@/components/dictation/dictation-hub-client";
import { PublicBreadcrumb, PublicPageHeader, PublicPageShell } from "@/components/public/page-shell";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ lesson?: string }>;
}) {
  const [lessons, params] = await Promise.all([
    getDictationLessons(false),
    searchParams,
  ]);
  const matchedLesson = params.lesson
    ? lessons.find((l) => l.slug === params.lesson)
    : undefined;
  if (matchedLesson) {
    return buildPublicPageMetadata({
      title: `${matchedLesson.title_vi} — Luyện nghe chép chính tả IELTS`,
      description: `Luyện nghe chép chính tả bài "${matchedLesson.title_vi}" (${matchedLesson.sentences.length} câu, trình độ ${matchedLesson.difficulty}) kèm chấm từng từ và dịch tiếng Việt.`,
      pathname: `/dictation?lesson=${encodeURIComponent(matchedLesson.slug)}`,
      seoMeta: matchedLesson.seo_meta,
      type: "article",
    });
  }
  const totalSentences = lessons.reduce((sum, l) => sum + l.sentences.length, 0);
  return buildPublicPageMetadata({
    title: "Chép chính tả YouTube (CNN/CNBC) & Dictation / Shadowing IELTS",
    description: `Luyện nghe chép chính tả từ video YouTube bất kỳ (CNBC, CNN...) và ${lessons.length} bài IELTS (${totalSentences} câu chuẩn giọng Anh – Mỹ – Úc) kèm chấm từng từ, dịch tiếng Việt và phiên âm IPA.`,
    pathname: "/luyen-nghe",
    type: "website",
  });
}

export default async function DictationPage({
  searchParams,
}: {
  searchParams: Promise<{ lesson?: string; mode?: string }>;
}) {
  const [locale, params, lessons, feed] = await Promise.all([
    getLocale(),
    searchParams,
    getDictationLessons(),
    fetchYouTubeChannelFeeds("all").catch(() => ({
      videos: [],
      channels: [],
      partialError: undefined,
    })),
  ]);
  const isEn = locale === "en";
  const matchedLesson = params.lesson
    ? lessons.find((l) => l.slug === params.lesson)
    : undefined;
  // MASTER-095: Redirect unknown ?lesson= slugs to hub instead of rendering duplicate Soft-404 studio page
  if (params.lesson && !matchedLesson) {
    redirect("/luyen-nghe?tab=dictation");
  }

  return (
    <PublicPageShell pattern="catalog">
      <PublicBreadcrumb
        items={[
          { label: isEn ? "Home" : "Trang chủ", href: "/" },
          { label: isEn ? "Video Dictation" : "Chép chính tả YouTube" },
        ]}
      />
      <PublicPageHeader
        title={
          matchedLesson
            ? isEn
              ? matchedLesson.title_en || matchedLesson.title_vi
              : matchedLesson.title_vi
            : isEn
            ? "YouTube & IELTS Dictation Studio"
            : "Chép chính tả YouTube & Luyện nghe IELTS"
        }
        description={
          isEn
            ? "Practice sentence-by-sentence dictation from any YouTube video (CNBC, CNN, or custom URL) alongside IELTS Shadowing lessons."
            : "Luyện nghe chép chính tả từng câu từ video YouTube bất kỳ (CNBC, CNN hoặc dán link) kết hợp kho bài mẫu IELTS & Shadowing."
        }
        headingClassName="ht-tests-h1 text-2xl sm:text-3xl font-bold"
      />

      <DictationHubClient
        lessons={lessons}
        initialSlug={params.lesson}
        initialMode={params.mode === "shadowing" ? "shadowing" : "dictation"}
        initialVideos={feed.videos}
        initialFeedError={feed.partialError}
      />
    </PublicPageShell>
  );
}
