import React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getAuthState } from "@/lib/auth";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { YOUTUBE_VIDEO_ID_REGEX } from "@/lib/youtube-dictation";
import { fetchYouTubeVideoMeta } from "@/lib/youtube-dictation-server";
import { YouTubeDictationPlayer } from "@/components/dictation/youtube-dictation-player";
import { Card } from "@/components/ui/card";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ videoId: string }>;
}) {
  const { videoId } = await params;
  if (!YOUTUBE_VIDEO_ID_REGEX.test(videoId)) {
    return buildPublicPageMetadata({
      title: "YouTube Dictation — Video không hợp lệ",
      description: "Luyện nghe chép chính tả từ video YouTube trên Ôn IELTS.",
      pathname: `/dictation/${videoId}`,
      noindex: true,
    });
  }
  const meta = await fetchYouTubeVideoMeta(videoId);
  return buildPublicPageMetadata({
    title: `${meta.title} — YouTube Dictation`,
    description: `Luyện nghe chép chính tả từng câu từ video "${meta.title}" (${meta.channelName}) kèm chấm từng từ, dịch tiếng Việt và phiên âm IPA.`,
    pathname: `/dictation/${videoId}`,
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
    return (
      <div className="mx-auto max-w-2xl px-4 py-16">
        <Card className="p-8 text-center space-y-4">
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Mã video YouTube không hợp lệ
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Vui lòng quay lại trang Chép chính tả và dán đường dẫn YouTube hợp lệ (ví dụ: youtube.com/watch?v=... hoặc youtu.be/...).
          </p>
          <Link
            href="/dictation"
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại YouTube Dictation
          </Link>
        </Card>
      </div>
    );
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
    />
  );
}
