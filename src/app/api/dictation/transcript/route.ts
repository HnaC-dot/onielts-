import { NextResponse } from "next/server";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";
import {
  extractYouTubeVideoId,
  YOUTUBE_VIDEO_ID_REGEX,
} from "@/lib/youtube-dictation";
import { fetchYouTubeTranscriptServer } from "@/lib/youtube-dictation-server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(req: Request) {
  const clientKey = getRequestClientKey(req);
  const rl = await checkRateLimit(`yt-transcript:${clientKey}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: "Bạn thao tác quá nhanh, vui lòng thử lại sau ít giây." },
      { status: 429 }
    );
  }

  const { searchParams } = new URL(req.url);
  const raw = (searchParams.get("videoId") ?? searchParams.get("url") ?? "").trim();
  const videoId = YOUTUBE_VIDEO_ID_REGEX.test(raw)
    ? raw
    : extractYouTubeVideoId(raw);

  if (!videoId) {
    return NextResponse.json(
      { ok: false, error: "Video ID hoặc đường dẫn YouTube không hợp lệ." },
      { status: 400 }
    );
  }

  const result = await fetchYouTubeTranscriptServer(videoId);
  return NextResponse.json(result, {
    headers: {
      "Cache-Control": result.ok
        ? "public, s-maxage=3600, stale-while-revalidate=86400"
        : "no-store",
    },
  });
}
