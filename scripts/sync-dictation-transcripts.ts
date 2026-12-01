import { createClient } from "@supabase/supabase-js";
import {
  DEFAULT_DICTATION_CHANNELS,
  buildYouTubeThumbnailUrl,
  decodeHtmlEntities,
  mergeTranscriptCues,
  parseYouTubeRssXml,
  type RawTranscriptCue,
} from "../src/lib/youtube-dictation";

const SUPA_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
const SUPA_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();

if (!SUPA_URL || !SUPA_KEY) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}

const supabase = createClient(SUPA_URL, SUPA_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function parseTimedTextXml(xml: string): RawTranscriptCue[] {
  const cues: RawTranscriptCue[] = [];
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

async function fetchRawTranscript(videoId: string): Promise<RawTranscriptCue[]> {
  const clients = [
    {
      ua: "com.google.android.youtube/20.10.38 (Linux; U; Android 14)",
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
      ua: "com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)",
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
  ];

  for (const cfg of clients) {
    try {
      const res = await fetch(
        "https://www.youtube.com/youtubei/v1/player?prettyPrint=false",
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "User-Agent": cfg.ua },
          body: JSON.stringify({
            context: cfg.context,
            videoId,
            contentCheckOk: true,
            racyCheckOk: true,
          }),
        }
      );
      if (!res.ok) continue;
      const json = (await res.json()) as {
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
      const chosen =
        tracks.find(
          (t) => t.languageCode?.toLowerCase().startsWith("en") && t.kind !== "asr"
        ) ??
        tracks.find((t) => t.languageCode?.toLowerCase().startsWith("en")) ??
        tracks[0];
      if (!chosen?.baseUrl) continue;

      const xmlRes = await fetch(chosen.baseUrl.replace(/\\u0026/g, "&"), {
        headers: { "User-Agent": cfg.ua },
      });
      if (!xmlRes.ok) continue;
      const cues = parseTimedTextXml(await xmlRes.text());
      if (cues.length > 0) return cues;
    } catch {
      // try next client
    }
  }
  return [];
}

async function main() {
  const allVideos: Array<{
    videoId: string;
    title: string;
    channelName: string;
    thumbnail: string;
  }> = [];

  for (const ch of DEFAULT_DICTATION_CHANNELS) {
    const res = await fetch(
      `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(
        ch.id
      )}`
    );
    if (!res.ok) {
      console.warn(`Feed failed for ${ch.name}: HTTP ${res.status}`);
      continue;
    }
    const videos = parseYouTubeRssXml(await res.text(), ch);
    for (const v of videos) {
      allVideos.push({
        videoId: v.videoId,
        title: v.title,
        channelName: v.channelName,
        thumbnail: v.thumbnail || buildYouTubeThumbnailUrl(v.videoId),
      });
    }
  }

  console.log(`Found ${allVideos.length} videos across CNBC & CNN feeds.`);
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  let ok = 0;
  let skipped = 0;

  for (const video of allVideos) {
    const raw = await fetchRawTranscript(video.videoId);
    const cues = mergeTranscriptCues(raw);
    if (cues.length === 0) {
      console.log(`  [SKIP] ${video.videoId} (${video.channelName}) — no captions: ${video.title}`);
      skipped += 1;
      continue;
    }

    const { error } = await supabase.from("ai_cache").upsert(
      {
        cache_key: `yt-transcript:${video.videoId}`,
        feature: "yt_transcript",
        response_json: { video, cues },
        model: "innertube-sync",
        expires_at: expiresAt,
      },
      { onConflict: "cache_key" }
    );
    if (error) {
      console.error(`  [ERR] ${video.videoId}: ${error.message}`);
      skipped += 1;
    } else {
      console.log(`  [OK] ${video.videoId} (${video.channelName}) -> ${cues.length} cues: ${video.title}`);
      ok += 1;
    }
  }

  console.log(`\nDone! Cached: ${ok}, Skipped/No captions: ${skipped}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
