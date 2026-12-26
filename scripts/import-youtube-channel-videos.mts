/**
 * Zero-cost YouTube Channel Video Importer for `learn_videos` in Supabase.
 *
 * Fetches the latest N videos from any YouTube channel `/videos` page,
 * extracts dual-track aligned millisecond captions (Manual + ASR `tOffsetMs`),
 * and upserts clean, SEO-ready records into `learn_videos`.
 *
 * Usage:
 *   npx tsx --env-file=.env.local scripts/import-youtube-channel-videos.mts \
 *     --channel "https://www.youtube.com/@marktilbury/videos" \
 *     --name "Mark Tilbury" \
 *     --level "Band 6.0–8.0" \
 *     --limit 30
 */
import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import {
  alignCuesWithAsrWords,
  mergeTranscriptCues,
  parseYouTubeJson3Captions,
  type DictationCue,
  type RawTranscriptCue,
} from "../src/lib/youtube-dictation";

interface ChannelVideoStub {
  videoId: string;
  title: string;
  durationLabel: string;
}

interface CaptionTrackItem {
  baseUrl?: string;
  languageCode?: string;
  kind?: string;
}

const INNERTUBE_CLIENTS = [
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
];

function slugifyTitle(raw: string, fallbackId: string): string {
  const base = raw
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
  return base || `video-${fallbackId.toLowerCase()}`;
}

function formatDurationSeconds(totalSec: number): string {
  if (!Number.isFinite(totalSec) || totalSec <= 0) return "10:00";
  const rounded = Math.round(totalSec);
  const h = Math.floor(rounded / 3600);
  const m = Math.floor((rounded % 3600) / 60);
  const s = rounded % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${m}:${String(s).padStart(2, "0")}`;
}

function extractDurationFromLockup(lvm: Record<string, unknown>): string {
  const overlays = (
    (lvm.contentImage as Record<string, unknown> | undefined)
      ?.thumbnailViewModel as Record<string, unknown> | undefined
  )?.overlays as Array<Record<string, unknown>> | undefined;
  if (!Array.isArray(overlays)) return "";
  for (const ov of overlays) {
    const badges = (
      ov.thumbnailBottomOverlayViewModel as Record<string, unknown> | undefined
    )?.badges as Array<Record<string, unknown>> | undefined;
    if (!Array.isArray(badges)) continue;
    for (const b of badges) {
      const text = (
        b.thumbnailBadgeViewModel as Record<string, unknown> | undefined
      )?.text;
      if (typeof text === "string" && /^\d{1,2}:\d{2}(?::\d{2})?$/.test(text.trim())) {
        return text.trim();
      }
    }
  }
  return "";
}

async function fetchChannelLatestVideos(
  channelUrl: string,
  limit: number
): Promise<ChannelVideoStub[]> {
  const normalizedUrl = channelUrl.endsWith("/videos")
    ? channelUrl
    : `${channelUrl.replace(/\/+$/, "")}/videos`;

  const res = await fetch(normalizedUrl, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      "Accept-Language": "en-US,en;q=0.9",
      Cookie: "CONSENT=YES+cb.20240101-01-p0.en+FX+999",
    },
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch channel page (${res.status}): ${normalizedUrl}`);
  }
  const html = await res.text();
  const marker = "var ytInitialData = ";
  const start = html.indexOf(marker);
  if (start === -1) throw new Error("Could not locate ytInitialData in channel page");
  const end = html.indexOf(";</script>", start);
  const data = JSON.parse(html.slice(start + marker.length, end)) as Record<string, unknown>;

  const tabs =
    (
      (data.contents as Record<string, unknown> | undefined)
        ?.twoColumnBrowseResultsRenderer as Record<string, unknown> | undefined
    )?.tabs as Array<Record<string, unknown>> | undefined;
  const selectedTab =
    tabs?.find((t) => (t.tabRenderer as Record<string, unknown> | undefined)?.selected) ??
    tabs?.[1];
  const contents =
    (
      (
        (selectedTab?.tabRenderer as Record<string, unknown> | undefined)
          ?.content as Record<string, unknown> | undefined
      )?.richGridRenderer as Record<string, unknown> | undefined
    )?.contents as Array<Record<string, unknown>> | undefined;

  const videos: ChannelVideoStub[] = [];
  const seen = new Set<string>();

  for (const item of contents ?? []) {
    const content = (item.richItemRenderer as Record<string, unknown> | undefined)
      ?.content as Record<string, unknown> | undefined;
    if (!content) continue;

    // 2025/2026 YouTube lockupViewModel
    const lvm = content.lockupViewModel as Record<string, unknown> | undefined;
    if (lvm && typeof lvm.contentId === "string" && !seen.has(lvm.contentId)) {
      const title =
        (
          (
            (lvm.metadata as Record<string, unknown> | undefined)
              ?.lockupMetadataViewModel as Record<string, unknown> | undefined
          )?.title as Record<string, unknown> | undefined
        )?.content;
      const durationLabel = extractDurationFromLockup(lvm);
      if (typeof title === "string" && title.trim()) {
        seen.add(lvm.contentId);
        videos.push({
          videoId: lvm.contentId,
          title: title.trim(),
          durationLabel,
        });
      }
      if (videos.length >= limit) break;
      continue;
    }

    // Legacy videoRenderer fallback
    const vr = content.videoRenderer as Record<string, unknown> | undefined;
    if (vr && typeof vr.videoId === "string" && !seen.has(vr.videoId)) {
      const runs = (vr.title as Record<string, unknown> | undefined)?.runs as
        | Array<{ text?: string }>
        | undefined;
      const title = runs?.map((r) => r.text ?? "").join("").trim() ?? "";
      const durationLabel = String(
        (vr.lengthText as Record<string, unknown> | undefined)?.simpleText ?? ""
      ).trim();
      if (title) {
        seen.add(vr.videoId);
        videos.push({ videoId: vr.videoId, title, durationLabel });
      }
      if (videos.length >= limit) break;
    }
  }

  return videos;
}

async function downloadJson3(url: string, userAgent: string): Promise<RawTranscriptCue[]> {
  const cleanUrl = url.replace(/\\u0026/g, "&");
  const json3Url = cleanUrl.includes("fmt=")
    ? cleanUrl.replace(/fmt=[^&]+/, "fmt=json3")
    : `${cleanUrl}&fmt=json3`;
  const res = await fetch(json3Url, {
    headers: { "User-Agent": userAgent, "Accept-Language": "en-US,en;q=0.9" },
  });
  if (!res.ok) return [];
  const body = await res.text();
  if (!body.trim().startsWith("{")) return [];
  return parseYouTubeJson3Captions(body);
}

async function fetchAlignedCues(
  videoId: string,
  contextText: string
): Promise<{ cues: DictationCue[]; mode: "dual" | "manual" | "asr" | "none" }> {
  for (const cfg of INNERTUBE_CLIENTS) {
    try {
      const playerRes = await fetch(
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
        }
      );
      if (!playerRes.ok) continue;
      const json = (await playerRes.json()) as {
        captions?: {
          playerCaptionsTracklistRenderer?: {
            captionTracks?: CaptionTrackItem[];
          };
        };
      };
      const tracks = json?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
      const manual = tracks.find(
        (t) => t.languageCode?.toLowerCase().startsWith("en") && t.kind !== "asr"
      );
      const asr = tracks.find(
        (t) => t.languageCode?.toLowerCase().startsWith("en") && t.kind === "asr"
      );

      if (manual?.baseUrl && asr?.baseUrl) {
        const [manualCues, asrCues] = await Promise.all([
          downloadJson3(manual.baseUrl, cfg.userAgent),
          downloadJson3(asr.baseUrl, cfg.userAgent),
        ]);
        if (manualCues.length > 0) {
          const merged = mergeTranscriptCues(manualCues, { contextText });
          const aligned =
            asrCues.length > 0 ? alignCuesWithAsrWords(merged, asrCues) : merged;
          if (aligned.length > 0) {
            return { cues: aligned, mode: asrCues.length > 0 ? "dual" : "manual" };
          }
        }
        if (asrCues.length > 0) {
          return { cues: mergeTranscriptCues(asrCues, { contextText }), mode: "asr" };
        }
      } else if (manual?.baseUrl) {
        const manualCues = await downloadJson3(manual.baseUrl, cfg.userAgent);
        if (manualCues.length > 0) {
          return { cues: mergeTranscriptCues(manualCues, { contextText }), mode: "manual" };
        }
      } else if (asr?.baseUrl) {
        const asrCues = await downloadJson3(asr.baseUrl, cfg.userAgent);
        if (asrCues.length > 0) {
          return { cues: mergeTranscriptCues(asrCues, { contextText }), mode: "asr" };
        }
      }
    } catch {
      // try next client
    }
  }
  return { cues: [], mode: "none" };
}

function argValue(args: string[], flag: string, fallback: string): string {
  const idx = args.indexOf(flag);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const channelUrl = argValue(
    args,
    "--channel",
    "https://www.youtube.com/@marktilbury/videos"
  );
  const channelName = argValue(args, "--name", "Mark Tilbury");
  const level = argValue(args, "--level", "Band 6.0–8.0");
  const limit = Math.max(1, Math.min(50, Number(argValue(args, "--limit", "30")) || 30));

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  }

  const sb = createClient(url, key);
  const { data: existingRows, error: exErr } = await sb
    .from("learn_videos")
    .select("youtube_id, slug");
  if (exErr) throw exErr;
  const existingIds = new Set((existingRows ?? []).map((r) => r.youtube_id));
  const existingSlugs = new Set((existingRows ?? []).map((r) => r.slug));

  const stubs = await fetchChannelLatestVideos(channelUrl, limit);
  console.log(`Found ${stubs.length} latest videos from ${channelName} (dryRun=${dryRun})`);

  let inserted = 0;
  let skippedExisting = 0;
  let skippedNoCaptions = 0;
  const modes = { dual: 0, manual: 0, asr: 0, none: 0 };

  for (const stub of stubs) {
    if (existingIds.has(stub.videoId)) {
      console.log(`  [EXISTS] ${stub.videoId} — ${stub.title}`);
      skippedExisting++;
      continue;
    }

    const { cues, mode } = await fetchAlignedCues(stub.videoId, stub.title);
    modes[mode]++;
    if (cues.length === 0) {
      console.log(`  [NO-CAPTIONS] ${stub.videoId} — ${stub.title}`);
      skippedNoCaptions++;
      continue;
    }

    let slug = slugifyTitle(stub.title, stub.videoId);
    if (existingSlugs.has(slug)) {
      slug = `${slug}-${stub.videoId.slice(0, 6).toLowerCase()}`;
    }

    const lastEnd = cues[cues.length - 1]?.end ?? 0;
    const durationLabel = stub.durationLabel || formatDurationSeconds(lastEnd);
    const sentenceCount = cues.length;

    const transcript = cues.map((c) => ({
      startSec: c.start,
      endSec: c.end,
      en: c.text,
      vi: "",
    }));

    const metaDescription = `Luyện nghe chép chính tả qua video "${stub.title}" (${channelName}, ${level}, ${sentenceCount} câu phụ đề đồng bộ, tự dừng cuối từng câu, kiểm tra sai khác từng từ & tra IPA).`;
    const record = {
      id: crypto.randomUUID(),
      slug,
      youtube_id: stub.videoId,
      title_vi: stub.title,
      title_en: stub.title,
      description_vi: `Video luyện nghe chép chính tả từ kênh ${channelName}: "${stub.title}". Gồm ${sentenceCount} câu phụ đề đồng bộ thời gian thực, tự dừng cuối mỗi câu để luyện nghe sâu.`,
      description_en: `Interactive English listening dictation video from ${channelName}: "${stub.title}" with ${sentenceCount} synced sentences.`,
      level,
      duration_label: durationLabel,
      transcript,
      is_published: true,
      is_premium: false,
      seo_meta: {
        ogImage: `https://i.ytimg.com/vi/${stub.videoId}/hqdefault.jpg`,
        ogTitle: stub.title,
        metaTitle: `${stub.title} – Video chép chính tả IELTS`,
        ogImageAlt: `Video chép chính tả: ${stub.title}`,
        robotsIndex: true,
        robotsFollow: true,
        ogDescription: metaDescription,
        primaryKeyword: stub.title,
        metaDescription,
        secondaryKeywords: [
          channelName,
          "video chép chính tả IELTS",
          "luyện nghe IELTS dictation",
          "chép chính tả tiếng Anh theo câu",
          level,
        ],
      },
    };

    if (!dryRun) {
      const { error: insErr } = await sb.from("learn_videos").insert(record);
      if (insErr) {
        console.error(`  [ERR] ${slug}:`, insErr.message);
        continue;
      }
    }
    existingIds.add(stub.videoId);
    existingSlugs.add(slug);
    inserted++;
    console.log(
      `  [${mode.toUpperCase()}] + ${slug} (${durationLabel}, ${sentenceCount} cues)`
    );
    await new Promise((r) => setTimeout(r, 150));
  }

  console.log("Done!", {
    fetched: stubs.length,
    inserted,
    skippedExisting,
    skippedNoCaptions,
    modes,
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
