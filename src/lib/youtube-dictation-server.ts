import "server-only";
import { YoutubeTranscript } from "youtube-transcript";
import { createSupabaseAdminClient } from "./supabase/server";
import {
  DEFAULT_DICTATION_CHANNELS,
  buildYouTubeThumbnailUrl,
  decodeHtmlEntities,
  mergeTranscriptCues,
  parseYouTubeRssXml,
  repairDanglingDictationCues,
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

  // Format 2: srv3 <p t="1230" d="3450">...</p> (d attribute may be optional on some tracks)
  const pRegex = /<p\b([^>]*)\bt="(\d+)"([^>]*)>([\s\S]*?)<\/p>/gi;
  while ((m = pRegex.exec(xml)) !== null) {
    const attrs = `${m[1] ?? ""} ${m[3] ?? ""}`;
    const dMatch = attrs.match(/\bd="(\d+)"/i);
    const start = Number(m[2]) / 1000;
    const duration = dMatch ? Number(dMatch[1]) / 1000 : 2.5;
    const text = decodeHtmlEntities((m[4] ?? "").replace(/<[^>]+>/g, " ")).trim();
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

interface CaptionTrackItem {
  baseUrl?: string;
  languageCode?: string;
  kind?: string;
}

function parseJson3Captions(rawJson: string): RawTranscriptCue[] {
  try {
    const parsed = JSON.parse(rawJson) as {
      events?: Array<{
        tStartMs?: number;
        dDurationMs?: number;
        segs?: Array<{ utf8?: string; tOffsetMs?: number }>;
      }>;
    };
    const cues: RawTranscriptCue[] = [];
    for (const ev of parsed.events ?? []) {
      if (!Array.isArray(ev.segs) || typeof ev.tStartMs !== "number") continue;

      // Preserve exact YouTube word-level tOffsetMs when present so sentence splits
      // align cleanly with actual speech timing instead of coarse 3–5s caption blocks.
      const timedSegs = ev.segs
        .map((s) => ({
          text: (s.utf8 ?? "").replace(/\r?\n/g, " ").trim(),
          offsetMs: typeof s.tOffsetMs === "number" && Number.isFinite(s.tOffsetMs) ? s.tOffsetMs : null,
        }))
        .filter((s) => Boolean(s.text));
      if (timedSegs.length === 0) continue;

      const hasWordOffsets =
        timedSegs.length > 1 && timedSegs.some((s) => s.offsetMs !== null && s.offsetMs > 0);
      const eventEndSec =
        ev.tStartMs / 1000 +
        (typeof ev.dDurationMs === "number" && ev.dDurationMs > 0
          ? ev.dDurationMs / 1000
          : 2.5);

      if (hasWordOffsets) {
        for (let i = 0; i < timedSegs.length; i++) {
          const curOffset = timedSegs[i].offsetMs ?? 0;
          const nextOffset = timedSegs[i + 1]?.offsetMs;
          const startSec = (ev.tStartMs + curOffset) / 1000;
          const endSec =
            typeof nextOffset === "number" && nextOffset > curOffset
              ? (ev.tStartMs + nextOffset) / 1000
              : Math.max(startSec + 0.25, eventEndSec);
          cues.push({
            start: startSec,
            duration: Math.max(0.2, endSec - startSec),
            text: timedSegs[i].text,
          });
        }
        continue;
      }

      const text = timedSegs.map((s) => s.text).join(" ").replace(/\s+/g, " ").trim();
      if (!text) continue;
      const start = ev.tStartMs / 1000;
      const duration = Math.max(0.4, eventEndSec - start);
      cues.push({ start, duration, text });
    }
    return cues;
  } catch {
    return [];
  }
}

function pickEnglishCaptionTrack(
  tracks: CaptionTrackItem[]
): CaptionTrackItem | null {
  if (tracks.length === 0) return null;
  return (
    tracks.find(
      (t) => t.languageCode?.toLowerCase().startsWith("en") && t.kind !== "asr"
    ) ??
    tracks.find((t) => t.languageCode?.toLowerCase().startsWith("en")) ??
    tracks[0] ??
    null
  );
}

async function downloadCaptionTrack(
  baseUrl: string,
  userAgent?: string
): Promise<RawTranscriptCue[]> {
  // Try fmt=json3 first (more reliable & structured), then raw XML
  const cleanUrl = baseUrl.replace(/\\u0026/g, "&");
  const json3Url = cleanUrl.includes("fmt=")
    ? cleanUrl.replace(/fmt=[^&]+/, "fmt=json3")
    : `${cleanUrl}&fmt=json3`;
  const headers = userAgent ? { "User-Agent": userAgent } : undefined;

  try {
    const resJson = await fetchWithTimeout(json3Url, { headers }, 6500);
    if (resJson.ok) {
      const body = await resJson.text();
      if (body.trim().startsWith("{")) {
        const parsed = parseJson3Captions(body);
        if (parsed.length > 0) return parsed;
      } else if (body.includes("<timedtext") || body.includes("<transcript")) {
        const parsedXml = parseTimedTextXml(body);
        if (parsedXml.length > 0) return parsedXml;
      }
    }
  } catch {
    // fall through to XML
  }

  try {
    const resXml = await fetchWithTimeout(cleanUrl, { headers }, 6500);
    if (resXml.ok) {
      const xml = await resXml.text();
      return parseTimedTextXml(xml);
    }
  } catch {
    // ignore
  }
  return [];
}

/**
 * Multi-client Innertube player fallback (ANDROID 20.x → IOS 20.x → TVHTML5_SIMPLY_EMBEDDED_PLAYER).
 * Uses current mobile client versions accepted by YouTube's Innertube API.
 */
async function fetchViaInnertubeFallback(
  videoId: string
): Promise<RawTranscriptCue[]> {
  const clients: Array<{
    userAgent: string;
    context: Record<string, unknown>;
  }> = [
    {
      userAgent: "com.google.android.youtube/20.10.38 (Linux; U; Android 14)",
      context: {
        client: {
          clientName: "ANDROID",
          clientVersion: "20.10.38",
          androidSdkVersion: 34,
          hl: "en",
          gl: "US",
        },
      },
    },
    {
      userAgent:
        "com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)",
      context: {
        client: {
          clientName: "IOS",
          clientVersion: "20.10.4",
          deviceModel: "iPhone16,2",
          hl: "en",
          gl: "US",
        },
      },
    },
    {
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      context: {
        client: {
          clientName: "TVHTML5_SIMPLY_EMBEDDED_PLAYER",
          clientVersion: "2.0",
          hl: "en",
          gl: "US",
        },
        thirdParty: {
          embedUrl: "https://www.youtube.com/",
        },
      },
    },
  ];

  for (const cfg of clients) {
    try {
      const playerRes = await fetchWithTimeout(
        "https://www.youtube.com/youtubei/v1/player?prettyPrint=false",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "User-Agent": cfg.userAgent,
          },
          body: JSON.stringify({
            context: cfg.context,
            videoId,
            contentCheckOk: true,
            racyCheckOk: true,
          }),
        },
        6500
      );
      if (!playerRes.ok) continue;

      const json = (await playerRes.json()) as {
        captions?: {
          playerCaptionsTracklistRenderer?: {
            captionTracks?: CaptionTrackItem[];
          };
        };
      };

      const tracks =
        json?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
      const chosen = pickEnglishCaptionTrack(tracks);
      if (!chosen?.baseUrl) continue;

      const cues = await downloadCaptionTrack(chosen.baseUrl, cfg.userAgent);
      if (cues.length > 0) return cues;
    } catch {
      // try next client
    }
  }

  return [];
}

/**
 * Optional managed transcript provider fallback (Supadata) when `SUPADATA_API_KEY` is set.
 */
async function fetchViaSupadataFallback(
  videoId: string
): Promise<RawTranscriptCue[]> {
  const apiKey = (process.env.SUPADATA_API_KEY ?? "").trim();
  if (!apiKey) return [];
  try {
    const res = await fetchWithTimeout(
      `https://api.supadata.ai/v1/youtube/transcript?videoId=${encodeURIComponent(
        videoId
      )}&lang=en`,
      {
        headers: {
          "x-api-key": apiKey,
        },
      },
      8000
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      content?: Array<{ text?: string; offset?: number; duration?: number }>;
    };
    if (!Array.isArray(data.content)) return [];
    return data.content
      .map((item) => ({
        start: typeof item.offset === "number" ? item.offset / 1000 : 0,
        duration:
          typeof item.duration === "number" && item.duration > 0
            ? item.duration / 1000
            : 2.5,
        text: (item.text ?? "").trim(),
      }))
      .filter((c) => Boolean(c.text));
  } catch {
    return [];
  }
}

const YT_TRANSCRIPT_CACHE_PREFIX = "yt-transcript:";
const YT_TRANSCRIPT_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

interface CachedTranscriptPayload {
  video?: YouTubeVideoMeta;
  cues?: DictationCue[];
}

async function readCachedTranscript(
  videoId: string
): Promise<CachedTranscriptPayload | null> {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return null;
    const { data, error } = await admin
      .from("ai_cache")
      .select("response_json, expires_at")
      .eq("cache_key", `${YT_TRANSCRIPT_CACHE_PREFIX}${videoId}`)
      .maybeSingle();
    if (error || !data) return null;
    if (data.expires_at && Date.parse(String(data.expires_at)) < Date.now()) {
      return null;
    }
    const payload = data.response_json as CachedTranscriptPayload | null;
    if (payload && Array.isArray(payload.cues) && payload.cues.length > 0) {
      return payload;
    }
    return null;
  } catch {
    return null;
  }
}

async function writeCachedTranscript(
  videoId: string,
  video: YouTubeVideoMeta,
  cues: DictationCue[],
  source: string
): Promise<void> {
  if (cues.length === 0) return;
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return;
    const expiresAt = new Date(Date.now() + YT_TRANSCRIPT_CACHE_TTL_MS).toISOString();
    await admin.from("ai_cache").upsert(
      {
        cache_key: `${YT_TRANSCRIPT_CACHE_PREFIX}${videoId}`,
        feature: "yt_transcript",
        response_json: { video, cues },
        model: source,
        expires_at: expiresAt,
      },
      { onConflict: "cache_key" }
    );
  } catch {
    // Cache write is best-effort
  }
}

/**
 * Watch-page HTML fallback: extracts `captionTracks` JSON from YouTube's watch page.
 */
async function fetchViaWatchPageFallback(
  videoId: string
): Promise<RawTranscriptCue[]> {
  try {
    const res = await fetchWithTimeout(
      `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&hl=en`,
      {
        headers: {
          Cookie: "CONSENT=YES+cb.20240101-01-p0.en+FX+999",
        },
      },
      7000
    );
    if (!res.ok) return [];
    const html = await res.text();
    const match = html.match(/"captionTracks":(\[[\s\S]*?\])/);
    if (!match?.[1]) return [];
    const tracks = JSON.parse(match[1]) as CaptionTrackItem[];
    const chosen = pickEnglishCaptionTrack(tracks);
    if (!chosen?.baseUrl) return [];
    return await downloadCaptionTrack(chosen.baseUrl);
  } catch {
    return [];
  }
}

/**
 * Extracts & normalizes English transcript cues for a YouTube video.
 * Tries multi-client Innertube → `youtube-transcript` → Watch page HTML scrape.
 * Never throws: returns `blockedOrUnavailable: true` so UI can show manual SRT/text fallback.
 */
export async function fetchYouTubeTranscriptServer(videoId: string): Promise<{
  ok: boolean;
  video: YouTubeVideoMeta;
  cues: DictationCue[];
  source: "cache" | "innertube" | "supadata" | "youtube-transcript" | "watch-page" | "none";
  blockedOrUnavailable: boolean;
  error?: string;
}> {
  // Strategy 0: Shared Supabase transcript cache (instant, immune to Vercel datacenter IP blocks)
  const cached = await readCachedTranscript(videoId);
  if (cached?.cues && cached.cues.length > 0) {
    const video = cached.video ?? (await fetchYouTubeVideoMeta(videoId));
    const repaired = repairDanglingDictationCues(cached.cues, undefined, video.title);
    return {
      ok: true,
      video,
      cues: repaired.cues,
      source: "cache",
      blockedOrUnavailable: false,
    };
  }

  const video = await fetchYouTubeVideoMeta(videoId);

  let rawCues: RawTranscriptCue[] = [];
  let source: "cache" | "innertube" | "supadata" | "youtube-transcript" | "watch-page" | "none" = "none";

  // Strategy 1: Multi-client Innertube (ANDROID 20.x → IOS 20.x → TVHTML5)
  try {
    const innertubeCues = await fetchViaInnertubeFallback(videoId);
    if (innertubeCues.length > 0) {
      rawCues = innertubeCues;
      source = "innertube";
    }
  } catch {
    // fall through
  }

  // Strategy 1.5: Optional Supadata API fallback (if SUPADATA_API_KEY is configured)
  if (rawCues.length === 0) {
    try {
      const supaCues = await fetchViaSupadataFallback(videoId);
      if (supaCues.length > 0) {
        rawCues = supaCues;
        source = "supadata";
      }
    } catch {
      // fall through
    }
  }

  // Strategy 2: youtube-transcript package
  if (rawCues.length === 0) {
    try {
      const items = await YoutubeTranscript.fetchTranscript(videoId, {
        lang: "en",
      }).catch(() => YoutubeTranscript.fetchTranscript(videoId));

      if (Array.isArray(items) && items.length > 0) {
        rawCues = items.map((item) => ({
          start: item.offset > 100000 ? item.offset / 1000 : item.offset,
          duration: item.duration > 1000 ? item.duration / 1000 : item.duration,
          text: item.text ?? "",
        }));
        source = "youtube-transcript";
      }
    } catch {
      // fall through
    }
  }

  // Strategy 3: Watch page captionTracks scrape
  if (rawCues.length === 0) {
    try {
      const watchCues = await fetchViaWatchPageFallback(videoId);
      if (watchCues.length > 0) {
        rawCues = watchCues;
        source = "watch-page";
      }
    } catch {
      // fall through to manual fallback UI
    }
  }

  const cues = mergeTranscriptCues(rawCues, { contextText: video.title });
  if (cues.length === 0) {
    return {
      ok: false,
      video,
      cues: [],
      source: "none",
      blockedOrUnavailable: true,
      error:
        "YouTube đang tạm chặn lấy phụ đề tự động từ IP máy chủ Vercel cho video này. Bạn chỉ cần mở video trên YouTube, copy bản chép lời (hoặc SRT) rồi dán vào ô bên dưới để luyện ngay!",
    };
  }

  // Persist to shared Supabase cache so subsequent requests load instantly
  await writeCachedTranscript(videoId, video, cues, source);

  return {
    ok: true,
    video,
    cues,
    source,
    blockedOrUnavailable: false,
  };
}
