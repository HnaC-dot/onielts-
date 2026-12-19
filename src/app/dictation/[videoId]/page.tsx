import React from "react";
import { notFound } from "next/navigation";
import { getAuthState } from "@/lib/auth";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { YOUTUBE_VIDEO_ID_REGEX } from "@/lib/youtube-dictation";
import { fetchYouTubeVideoMeta } from "@/lib/youtube-dictation-server";
import { YouTubeDictationPlayer } from "@/components/dictation/youtube-dictation-player";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ videoId: string }>;
}) {
  const { videoId } = await params;
  if (!YOUTUBE_VIDEO_ID_REGEX.test(videoId)) {
    return { robots: { index: false, follow: false } };
  }
  const meta = await fetchYouTubeVideoMeta(videoId);
  const isUnresolvedPlaceholder = meta.title === `YouTube Video (${videoId})`;
  return buildPublicPageMetadata({
    title: `${meta.title} — YouTube Dictation`,
    description: `Luyện nghe chép chính tả từng câu từ video "${meta.title}" (${meta.channelName}) kèm chấm từng từ, dịch tiếng Việt và phiên âm IPA.`,
    pathname: `/dictation/${videoId}`,
    imageUrl: meta.thumbnail || undefined,
    noindex: isUnresolvedPlaceholder,
    type: "website",
  });
}

export default async function YouTubeDictationVideoPage({
  params,
}: {
  params: Promise<{ videoId: string }>;
}) {
  const { videoId } = await params;

  if (!YOUTUBE_VIDEO_ID_REGEX.test(videoId)) {
    notFound();
  }

  const [authState, initialMeta] = await Promise.all([
    getAuthState(),
    fetchYouTubeVideoMeta(videoId),
  ]);

  return (
    <YouTubeDictationPlayer
      videoId={videoId}
      initialMeta={initialMeta}
      isAuthenticated={Boolean(authState.user)}
      ownerId={authState.user?.id ?? "guest"}
    />
  );
}
