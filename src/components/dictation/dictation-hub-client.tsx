"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale } from "next-intl";
import {
  ArrowRight,
  Clock,
  Headphones,
  Link2,
  PlayCircle,
  RefreshCw,
  Tv,
  Video,
} from "lucide-react";
import type { DictationLesson } from "@/lib/types";
import {
  DEFAULT_DICTATION_CHANNELS,
  extractYouTubeVideoId,
  type YouTubeFeedVideo,
} from "@/lib/youtube-dictation";
import { DictationClient } from "../dictation-client";
import { Card } from "../ui/card";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";

interface DictationHubClientProps {
  lessons: DictationLesson[];
  initialSlug?: string;
  initialVideos: YouTubeFeedVideo[];
  initialFeedError?: string;
}

function formatPublishedDate(iso: string, isEn: boolean): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "";
  const diffMs = Date.now() - ts;
  const diffHours = Math.floor(diffMs / 3_600_000);
  if (diffHours < 1) return isEn ? "Just now" : "Vừa đăng";
  if (diffHours < 24) return isEn ? `${diffHours}h ago` : `${diffHours} giờ trước`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return isEn ? `${diffDays}d ago` : `${diffDays} ngày trước`;
  return new Date(ts).toLocaleDateString(isEn ? "en-US" : "vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export function DictationHubClient({
  lessons,
  initialSlug,
  initialVideos,
  initialFeedError,
}: DictationHubClientProps) {
  const router = useRouter();
  const locale = useLocale();
  const isEn = locale === "en";

  const [hubTab, setHubTab] = useState<"youtube" | "ielts">(() =>
    initialSlug ? "ielts" : "youtube"
  );
  const [urlInput, setUrlInput] = useState("");
  const [urlError, setUrlError] = useState("");
  const [channelFilter, setChannelFilter] = useState<"all" | "cnbc" | "cnn">("all");
  const [videos, setVideos] = useState<YouTubeFeedVideo[]>(initialVideos);
  const [feedLoading, setFeedLoading] = useState(false);
  const [feedError, setFeedError] = useState<string>(initialFeedError ?? "");

  const filteredVideos = useMemo(() => {
    if (channelFilter === "all") return videos;
    return videos.filter((v) => v.channelSlug === channelFilter);
  }, [videos, channelFilter]);

  const handleStartFromUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const videoId = extractYouTubeVideoId(urlInput);
    if (!videoId) {
      setUrlError(
        isEn
          ? "Please paste a valid YouTube video URL (youtube.com/watch?v=... or youtu.be/...) or 11-character video ID."
          : "Vui lòng dán link YouTube hợp lệ (youtube.com/watch?v=..., youtu.be/...) hoặc mã Video ID 11 ký tự."
      );
      return;
    }
    setUrlError("");
    router.push(`/dictation/${encodeURIComponent(videoId)}`);
  };

  const handleRefreshFeed = async () => {
    setFeedLoading(true);
    setFeedError("");
    try {
      const res = await fetch("/api/dictation/feed?channel=all");
      const data = (await res.json()) as {
        videos?: YouTubeFeedVideo[];
        partialError?: string;
      };
      if (Array.isArray(data.videos)) {
        setVideos(data.videos);
      }
      if (data.partialError) {
        setFeedError(data.partialError);
      }
    } catch {
      setFeedError(
        isEn
          ? "Could not refresh YouTube news feed right now."
          : "Không thể tải lại danh sách video tin tức lúc này."
      );
    } finally {
      setFeedLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Studio Mode Switcher */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setHubTab("youtube")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition cursor-pointer ${
            hubTab === "youtube"
              ? "bg-emerald-600 text-white shadow-sm"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          }`}
        >
          <Video className="h-4 w-4" />
          {isEn ? "YouTube Dictation (CNN / CNBC / Any URL)" : "YouTube Dictation (CNN · CNBC · Link bất kỳ)"}
        </button>

        <button
          type="button"
          onClick={() => setHubTab("ielts")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition cursor-pointer ${
            hubTab === "ielts"
              ? "bg-emerald-600 text-white shadow-sm"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          }`}
        >
          <Headphones className="h-4 w-4" />
          {isEn
            ? `IELTS Lessons & Shadowing (${lessons.length})`
            : `Bài mẫu IELTS & Shadowing (${lessons.length})`}
        </button>
      </div>

      {hubTab === "ielts" ? (
        <DictationClient lessons={lessons} initialSlug={initialSlug} />
      ) : (
        <div className="space-y-6">
          {/* Paste any YouTube URL Card */}
          <Card className="border-emerald-200/80 bg-gradient-to-br from-emerald-50/70 via-white to-white p-5 sm:p-6 dark:border-emerald-900/50 dark:from-emerald-950/30 dark:via-slate-950 dark:to-slate-950">
            <div className="flex flex-col gap-4">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                  <Link2 className="h-3.5 w-3.5" />
                  {isEn ? "Practice with any English YouTube video" : "Luyện nghe với bất kỳ video YouTube tiếng Anh nào"}
                </div>
                <h2 className="mt-2 text-lg font-bold text-slate-900 dark:text-white">
                  {isEn
                    ? "Paste a YouTube link to start sentence-by-sentence dictation"
                    : "Dán link YouTube bất kỳ để luyện chép chính tả từng câu"}
                </h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  {isEn
                    ? "Auto-extracts & normalizes English captions into 5–12s sentences, with word-level diff, Vietnamese translation, IPA pronunciation, and SRT paste fallback."
                    : "Tự động lấy & gom phụ đề tiếng Anh thành từng câu 5–12 giây, chấm lỗi từng từ, dịch tiếng Việt, tra phiên âm IPA và hỗ trợ dán SRT thủ công."}
                </p>
              </div>

              <form
                onSubmit={handleStartFromUrl}
                className="flex flex-col gap-2.5 sm:flex-row"
              >
                <input
                  type="text"
                  value={urlInput}
                  onChange={(e) => {
                    setUrlInput(e.target.value);
                    if (urlError) setUrlError("");
                  }}
                  placeholder="https://www.youtube.com/watch?v=... hoặc https://youtu.be/..."
                  aria-label={isEn ? "YouTube video URL" : "Đường dẫn video YouTube"}
                  className="h-11 flex-1 rounded-xl border border-slate-300 bg-white px-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
                <Button type="submit" size="default" className="h-11 px-5 shrink-0">
                  <PlayCircle className="h-4 w-4" />
                  {isEn ? "Start Dictation" : "Luyện ngay"}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </form>

              {urlError && (
                <p className="text-xs font-medium text-red-600 dark:text-red-400">
                  {urlError}
                </p>
              )}
            </div>
          </Card>

          {/* Latest News Feed Header & Channel Filter */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-white">
                  <Tv className="h-5 w-5 text-emerald-600" />
                  {isEn
                    ? "Latest News Clips (CNBC & CNN)"
                    : "Video tin tức mới nhất (CNBC & CNN)"}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isEn
                    ? "Updated automatically from official YouTube RSS feeds — click any video to practice."
                    : "Cập nhật tự động từ RSS chính thức của YouTube (không cần API key) — bấm vào video để luyện ngay."}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: "all", label: isEn ? `All (${videos.length})` : `Tất cả (${videos.length})` },
                    ...DEFAULT_DICTATION_CHANNELS.map((ch) => ({
                      id: ch.slug,
                      label: `${ch.name} (${videos.filter((v) => v.channelSlug === ch.slug).length})`,
                    })),
                  ] as Array<{ id: "all" | "cnbc" | "cnn"; label: string }>
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setChannelFilter(tab.id)}
                    className={`rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                      channelFilter === tab.id
                        ? "bg-emerald-600 text-white"
                        : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={feedLoading}
                  onClick={() => void handleRefreshFeed()}
                  title={isEn ? "Refresh latest videos" : "Tải lại video mới nhất"}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${feedLoading ? "animate-spin" : ""}`} />
                </Button>
              </div>
            </div>

            {feedError && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                {isEn
                  ? `Notice: Some RSS feeds had an issue (${feedError}). You can still paste any YouTube URL above.`
                  : `Lưu ý: Một phần RSS tạm thời chậm phản hồi (${feedError}). Bạn vẫn có thể dán link YouTube bất kỳ ở ô phía trên.`}
              </div>
            )}

            {filteredVideos.length === 0 ? (
              <Card className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                {isEn
                  ? "No videos loaded yet. Click refresh or paste any YouTube URL above to start practicing."
                  : "Chưa tải được danh sách video mới nhất. Hãy bấm nút tải lại hoặc dán link YouTube bất kỳ ở ô phía trên để luyện ngay."}
              </Card>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {filteredVideos.map((video) => (
                  <Link
                    key={video.videoId}
                    href={`/dictation/${encodeURIComponent(video.videoId)}`}
                    className="group block focus-visible:outline-none"
                  >
                    <Card className="flex h-full flex-col overflow-hidden transition group-hover:border-emerald-400 group-hover:shadow-md dark:group-hover:border-emerald-700">
                      <div className="relative aspect-video w-full overflow-hidden bg-slate-900">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={video.thumbnail}
                          alt={video.title}
                          loading="lazy"
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/60 via-transparent to-transparent" />
                        <span className="absolute left-2.5 top-2.5">
                          <Badge
                            variant={video.channelSlug === "cnbc" ? "default" : "secondary"}
                            className="shadow-sm"
                          >
                            {video.channelName}
                          </Badge>
                        </span>
                        <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-lg bg-slate-950/80 px-2 py-1 text-[11px] font-bold text-white">
                          <PlayCircle className="h-3.5 w-3.5 text-emerald-400" />
                          {isEn ? "Practice" : "Luyện nghe"}
                        </span>
                      </div>

                      <div className="flex flex-1 flex-col justify-between p-4">
                        <h3 className="line-clamp-2 text-sm font-bold leading-snug text-slate-900 group-hover:text-emerald-700 dark:text-white dark:group-hover:text-emerald-400">
                          {video.title}
                        </h3>
                        <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {formatPublishedDate(video.publishedAt, isEn)}
                          </span>
                          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                            {isEn ? "Dictate →" : "Chép chính tả →"}
                          </span>
                        </div>
                      </div>
                    </Card>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
