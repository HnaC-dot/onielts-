/**
 * Zero-cost YouTube Dual-Track Caption Resync for `learn_videos` in Supabase.
 *
 * Fetches YouTube's free `fmt=json3` captions (both manual punctuation track AND
 * word-level ASR `tOffsetMs` track when available), aligns every sentence to exact
 * millisecond speech boundaries, and updates `learn_videos.transcript`.
 *
 * Usage:
 *   npx tsx --env-file=.env.local scripts/resync-learn-videos-timestamps.mts --dry-run
 *   npx tsx --env-file=.env.local scripts/resync-learn-videos-timestamps.mts
 *   npx tsx --env-file=.env.local scripts/resync-learn-videos-timestamps.mts --slug why-beef-prices-keep-rising
 */
import { createClient } from "@supabase/supabase-js";
import {
  alignCuesWithAsrWords,
  mergeTranscriptCues,
  parseYouTubeJson3Captions,
  type DictationCue,
  type RawTranscriptCue,
} from "../src/lib/youtube-dictation";

interface CaptionTrackItem {
  baseUrl?: string;
  languageCode?: string;
  kind?: string;
}

const USER_AGENTS = [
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

async function fetchAlignedCuesForVideo(
  videoId: string,
  contextText: string
): Promise<{ cues: DictationCue[]; mode: "dual" | "manual" | "asr" | "none" }> {
  for (const cfg of USER_AGENTS) {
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

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const slugIdx = args.indexOf("--slug");
  const onlySlug = slugIdx >= 0 ? args[slugIdx + 1] : null;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  }

  const sb = createClient(url, key);
  let query = sb
    .from("learn_videos")
    .select("id, slug, youtube_id, title_en, title_vi, transcript")
    .order("created_at", { ascending: false });
  if (onlySlug) {
    query = query.eq("slug", onlySlug);
  }

  const { data: videos, error } = await query;
  if (error) throw error;
  if (!videos || videos.length === 0) {
    console.log("No learn_videos found.");
    return;
  }

  console.log(`Resyncing ${videos.length} learn_videos (dryRun=${dryRun})...`);
  let updated = 0;
  let skipped = 0;
  const modes = { dual: 0, manual: 0, asr: 0, none: 0 };

  for (const v of videos) {
    const oldTranscript = Array.isArray(v.transcript) ? v.transcript : [];
    const hasVi = oldTranscript.some(
      (line: { vi?: string }) => typeof line?.vi === "string" && line.vi.trim().length > 0
    );
    if (hasVi) {
      console.log(`  [SKIP has-vi] ${v.slug}`);
      skipped++;
      continue;
    }

    const contextText = [v.title_en, v.title_vi].filter(Boolean).join(" ");
    const { cues, mode } = await fetchAlignedCuesForVideo(v.youtube_id, contextText);
    modes[mode]++;

    if (cues.length === 0) {
      console.log(`  [MISS] ${v.slug} (${v.youtube_id})`);
      skipped++;
      continue;
    }

    const nextTranscript = cues.map((c) => ({
      startSec: c.start,
      endSec: c.end,
      en: c.text,
      vi: "",
    }));

    console.log(
      `  [${mode.toUpperCase()}] ${v.slug}: ${oldTranscript.length} -> ${nextTranscript.length} cues`
    );
    if (onlySlug || dryRun) {
      for (const sample of nextTranscript.slice(0, 6)) {
        console.log(`      ${sample.startSec.toFixed(2)}–${sample.endSec.toFixed(2)}s: ${sample.en}`);
      }
    }

    if (!dryRun) {
      const { error: upErr } = await sb
        .from("learn_videos")
        .update({ transcript: nextTranscript })
        .eq("id", v.id);
      if (upErr) {
        console.error(`  [ERR] ${v.slug}:`, upErr.message);
        skipped++;
        continue;
      }
    }
    updated++;
    await new Promise((r) => setTimeout(r, 120));
  }

  console.log("Done!", { total: videos.length, updated, skipped, modes });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
