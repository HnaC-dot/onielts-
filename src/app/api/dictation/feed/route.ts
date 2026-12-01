import { NextResponse } from "next/server";
import { fetchYouTubeChannelFeeds } from "@/lib/youtube-dictation-server";

export const revalidate = 1800;

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const rawChannel = (searchParams.get("channel") ?? "all").toLowerCase();
  const channel =
    rawChannel === "cnbc" || rawChannel === "cnn" ? rawChannel : "all";

  const result = await fetchYouTubeChannelFeeds(channel);

  return NextResponse.json(
    {
      ok: true,
      channel,
      videos: result.videos,
      channels: result.channels,
      partialError: result.partialError,
    },
    {
      headers: {
        "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=3600",
      },
    }
  );
}
