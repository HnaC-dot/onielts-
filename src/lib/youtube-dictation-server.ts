import "server-only";
import { YoutubeTranscript } from "youtube-transcript";
import {
  DEFAULT_DICTATION_CHANNELS,
  buildYouTubeThumbnailUrl,
  decodeHtmlEntities,
  mergeTranscriptCues,
  parseYouTubeRssXml,
  type DictationChannelConfig,
  type DictationCue,
  type RawTranscriptCue,
  type YouTubeFeedVideo,
} from "./youtube-dictation";

export interface YouTubeVideoMeta {
  videoId: string;
  title: string;
  channelName: string;
  thumbnail: string;
}

const FETCH_TIMEOUT_MS = 9000;

async function fetchWithTimeout(
  url: string,
  init: RequestInit & { next?: { revalidate?: number } } = {},
  timeoutMs = FETCH_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
        ...(init.headers ?? {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetches latest videos from CNBC / CNN public YouTube RSS feeds (no API key).
 * Cached by Next.js fetch cache for 30 minutes (`revalidate: 1800`).
 */
export async function fetchYouTubeChannelFeeds(
  channelFilter: "all" | "cnbc" | "cnn" = "all"
): Promise<{
  videos: YouTubeFeedVideo[];
  channels: readonly DictationChannelConfig[];
  partialError?: string;
}> {
  const targetChannels =
    channelFilter === "all"
      ? DEFAULT_DICTATION_CHANNELS
      : DEFAULT_DICTATION_CHANNELS.filter((c) => c.slug === channelFilter);

  const results = await Promise.allSettled(
    targetChannels.map(async (channel) => {
      const url = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(
        channel.id
      )}`;
      const res = await fetchWithTimeout(url, {
        next: { revalidate: 1800 },
      });
      if (!res.ok) {
        throw new Error(`${channel.name} RSS returned HTTP ${res.status}`);
      }
      const xml = await res.text();
      return parseYouTubeRssXml(xml, channel);
    })
  );

  const videos: YouTubeFeedVideo[] = [];
  const errors: string[] = [];

  for (const r of results) {
    if (r.status === "fulfilled") {
      videos.push(...r.value);
    } else {
      errors.push(
        r.reason instanceof Error ? r.reason.message : "Failed to load channel feed"
      );
    }
  }

  // Deduplicate by videoId & sort newest first
  const seen = new Set<string>();
  const unique = videos
    .filter((v) => {
      if (seen.has(v.videoId)) return false;
      seen.add(v.videoId);
      return true;
    })
    .sort((a, b) => {
      const ta = Date.parse(a.publishedAt) || 0;
      const tb = Date.parse(b.publishedAt) || 0;
      return tb - ta;
    });

  return {
    videos: unique,
    channels: DEFAULT_DICTATION_CHANNELS,
    partialError: errors.length > 0 ? errors.join("; ") : undefined,
  };
}

/**
 * Fetches public video title & channel name via YouTube oEmbed (no API key required).
 */
export async function fetchYouTubeVideoMeta(
  videoId: string
): Promise<YouTubeVideoMeta> {
  const fallback: YouTubeVideoMeta = {
    videoId,
    title: `YouTube Video (${videoId})`,
    channelName: "YouTube",
    thumbnail: buildYouTubeThumbnailUrl(videoId),
  };

  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
      `https://www.youtube.com/watch?v=${videoId}`
    )}&format=json`;
    const res = await fetchWithTimeout(
      oembedUrl,
      { next: { revalidate: 3600 } },
      5000
    );
    if (!res.ok) return fallback;
    const data = (await res.json()) as {
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
    };
    return {
      videoId,
      title: data.title?.trim() || fallback.title,
      channelName: data.author_name?.trim() || fallback.channelName,
      thumbnail: data.thumbnail_url?.trim() || fallback.thumbnail,
    };
  } catch {
    return fallback;
  }
}

function parseTimedTextXml(xml: string): RawTranscriptCue[] {
  const cues: RawTranscriptCue[] = [];

  // Format 1: <text start="1.23" dur="3.45">...</text>
  const textRegex =
    /<text\b[^>]*\bstart="([^"]+)"[^>]*\bdur="([^"]+)"[^>]*>([\s\S]*?)<\/text>/gi;
  let m: RegExpExecArray | null;
  while ((m = textRegex.exec(xml)) !== null) {
    const start = Number(m[1]);
    const duration = Number(m[2]);
    const text = decodeHtmlEntities(m[3] ?? "").trim();
    if (Number.isFinite(start) && text) {
      cues.push({
        start,
        duration: Number.isFinite(duration) && duration > 0 ? duration : 2.5,
        text,
      });
    }
  }
  if (cues.length > 0) return cues;

  // Format 2: srv3 <p t="1230" d="3450">...</p>
  const pRegex =
    /<p\b[^>]*\bt="(\d+)"[^>]*\bd="(\d+)"[^>]*>([\s\S]*?)<\/p>/gi;
  while ((m = pRegex.exec(xml)) !== null) {
    const start = Number(m[1]) / 1000;
    const duration = Number(m[2]) / 1000;
    const text = decodeHtmlEntities((m[3] ?? "").replace(/<[^>]+>/g, " ")).trim();
    if (Number.isFinite(start) && text) {
      cues.push({
        start,
        duration: Number.isFinite(duration) && duration > 0 ? duration : 2.5,
        text,
      });
    }
  }
  return cues;
}

/**
 * Secondary server-side extractor using YouTube's public Innertube player endpoint
 * (ANDROID client) to locate English caption tracks when `youtube-transcript` fails.
 */
async function fetchViaInnertubeFallback(
  videoId: string
): Promise<RawTranscriptCue[]> {
  const playerRes = await fetchWithTimeout(
    "https://www.youtube.com/youtubei/v1/player?prettyPrint=false",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "com.google.android.youtube/19.29.37 (Linux; U; Android 14)",
      },
      body: JSON.stringify({
        context: {
          client: {
            clientName: "ANDROID",
            clientVersion: "19.29.37",
            hl: "en",
            gl: "US",
          },
        },
        videoId,
      }),
    },
    7000
  );

  if (!playerRes.ok) return [];
  const json = (await playerRes.json()) as {
    captions?: {
      playerCaptionsTracklistRenderer?: {
        captionTracks?: Array<{
          baseUrl?: string;
          languageCode?: string;
          kind?: string;
        }>;
      };
    };
  };

  const tracks =
    json?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
  if (tracks.length === 0) return [];

  // Prefer human English captions, then auto-generated English (en / en-US / en-GB)
  const chosen =
    tracks.find(
      (t) =>
        t.languageCode?.toLowerCase().startsWith("en") && t.kind !== "asr"
    ) ??
    tracks.find((t) => t.languageCode?.toLowerCase().startsWith("en")) ??
    tracks[0];

  if (!chosen?.baseUrl) return [];

  const capRes = await fetchWithTimeout(chosen.baseUrl, {}, 7000);
  if (!capRes.ok) return [];
  const xml = await capRes.text();
  return parseTimedTextXml(xml);
}

/**
 * Extracts & normalizes English transcript cues for a YouTube video.
 * Tries `youtube-transcript` first, then falls back to Innertube player captions.
 * Never throws: returns `blockedOrUnavailable: true` so UI can show manual SRT/text fallback.
 */
export async function fetchYouTubeTranscriptServer(videoId: string): Promise<{
  ok: boolean;
  video: YouTubeVideoMeta;
  cues: DictationCue[];
  source: "youtube-transcript" | "innertube" | "none";
  blockedOrUnavailable: boolean;
  error?: string;
}> {
  const video = await fetchYouTubeVideoMeta(videoId);

  let rawCues: RawTranscriptCue[] = [];
  let source: "youtube-transcript" | "innertube" | "none" = "none";

  // Strategy 1: youtube-transcript package (prefer English)
  try {
    const items = await YoutubeTranscript.fetchTranscript(videoId, {
      lang: "en",
    }).catch(() => YoutubeTranscript.fetchTranscript(videoId));

    if (Array.isArray(items) && items.length > 0) {
      rawCues = items.map((item) => ({
        // `youtube-transcript` returns offset & duration in seconds (or ms on older versions)
        start: item.offset > 100000 ? item.offset / 1000 : item.offset,
        duration: item.duration > 1000 ? item.duration / 1000 : item.duration,
        text: item.text ?? "",
      }));
      source = "youtube-transcript";
    }
  } catch {
    // fall through to Strategy 2
  }

  // Strategy 2: Innertube ANDROID player fallback
  if (rawCues.length === 0) {
    try {
      const fallbackCues = await fetchViaInnertubeFallback(videoId);
      if (fallbackCues.length > 0) {
        rawCues = fallbackCues;
        source = "innertube";
      }
    } catch {
      // fall through to manual fallback UI
    }
  }

  const cues = mergeTranscriptCues(rawCues);
  if (cues.length === 0) {
    return {
      ok: false,
      video,
      cues: [],
      source: "none",
      blockedOrUnavailable: true,
      error:
        "Không thể tự động lấy phụ đề tiếng Anh từ YouTube (video không có phụ đề CC hoặc YouTube tạm chặn IP server). Bạn có thể dán nhanh transcript/SRT bên dưới để luyện ngay.",
    };
  }

  return {
    ok: true,
    video,
    cues,
    source,
    blockedOrUnavailable: false,
  };
}
