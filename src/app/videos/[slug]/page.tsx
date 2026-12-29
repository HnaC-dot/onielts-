import React from "react";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { getCurrentUser } from "@/lib/auth";
import { isStaffRole } from "@/lib/admin-auth";
import { getLearnVideoBySlug } from "@/lib/db";
import {
  buildBreadcrumbJsonLd,
  buildVideoObjectJsonLd,
  serializeJsonLd,
} from "@/lib/seo";
import { listeningHubHref } from "@/lib/public-navigation";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { YouTubeDictationPlayer } from "@/components/dictation/youtube-dictation-player";
import {
  buildYouTubeThumbnailUrl,
  repairDanglingDictationCues,
  type DictationCue,
} from "@/lib/youtube-dictation";
import { Badge } from "@/components/ui/badge";
import { PublicBreadcrumb, PublicPageShell } from "@/components/public/page-shell";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const video = await getLearnVideoBySlug(slug, false);
  if (!video) return { robots: { index: false, follow: false } };
  return buildPublicPageMetadata({
    title: video.title_vi,
    description: video.description_vi,
    pathname: `/videos/${video.slug}`,
    imageUrl: `https://i.ytimg.com/vi/${video.youtube_id}/hqdefault.jpg`,
    imageAlt: video.seo_meta?.ogImageAlt || video.title_vi,
    seoMeta: video.seo_meta,
    type: "article",
  });
}

export default async function VideoDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ preview?: string }>;
}) {
  const [{ slug }, query, locale, user] = await Promise.all([
    params,
    searchParams,
    getLocale(),
    getCurrentUser(),
  ]);
  const isStaff = Boolean(user && isStaffRole(user.role));
  const isPreview = query.preview === "1" && isStaff;

  const video = await getLearnVideoBySlug(slug, isPreview);
  const isEn = locale === "en";
  if (!video) notFound();

  const videoJsonLd = buildVideoObjectJsonLd(video);
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: "Trang chủ", pathname: "/" },
    { name: isEn ? "Video Dictation" : "Video chép chính tả", pathname: listeningHubHref() },
    { name: video.title_vi, pathname: `/videos/${video.slug}` },
  ]);

  const rawInitialCues: DictationCue[] = [];
  const rawInitialTranslations: Record<number, string> = {};
  for (const line of video.transcript ?? []) {
    const text = (line.en ?? "").trim();
    if (!text) continue;
    const start = Number.isFinite(line.startSec) ? Math.max(0, line.startSec) : 0;
    const end =
      Number.isFinite(line.endSec) && line.endSec > start
        ? line.endSec
        : start + 5;
    const idx = rawInitialCues.length;
    rawInitialCues.push({
      index: idx,
      start,
      end,
      duration: Math.round((end - start) * 100) / 100,
      text,
    });
    const vi = (line.vi ?? "").trim();
    if (vi) rawInitialTranslations[idx] = vi;
  }

  const videoContext = [
    video.title_en,
    video.title_vi,
    video.description_en,
    video.description_vi,
  ]
    .filter(Boolean)
    .join(" ");
  const { cues: initialCues, translations: initialTranslations } =
    repairDanglingDictationCues(rawInitialCues, rawInitialTranslations, videoContext);

  return (
    <PublicPageShell width="wide" pattern="workspace">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(videoJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />

      {video.is_published === false && isPreview && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
          Chế độ xem trước bản nháp (chỉ Admin / Editor nhìn thấy).
        </div>
      )}

      <PublicBreadcrumb
        items={[
          { label: isEn ? "Home" : "Trang chủ", href: "/" },
          { label: isEn ? "Video Dictation" : "Video chép chính tả", href: listeningHubHref() },
          { label: isEn ? video.title_en : video.title_vi },
        ]}
      />

      <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2">
          <Badge>{video.level}</Badge>
          <Badge variant="secondary">{video.duration_label}</Badge>
          {video.is_premium && <Badge variant="amber">Premium</Badge>}
        </div>
        <h1 className="ht-tests-h1 mt-2 text-2xl font-bold text-slate-900 sm:text-3xl dark:text-white">
          {isEn ? video.title_en : video.title_vi}
        </h1>
        <p className="mt-1.5 max-w-3xl text-sm text-slate-600 dark:text-slate-400">
          {isEn ? video.description_en : video.description_vi}
        </p>
      </div>

      <YouTubeDictationPlayer
        videoId={video.youtube_id}
        initialMeta={{
          videoId: video.youtube_id,
          title: isEn ? video.title_en : video.title_vi,
          channelName: video.level || "Ôn IELTS",
          thumbnail: buildYouTubeThumbnailUrl(video.youtube_id),
        }}
        isAuthenticated={Boolean(user)}
        ownerId={user?.id ?? "guest"}
        initialCues={initialCues}
        initialTranslations={initialTranslations}
        embedded
        authNextPath={`/videos/${video.slug}`}
      />
    </PublicPageShell>
  );
}
