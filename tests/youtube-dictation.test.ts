import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_DICTATION_CHANNELS,
  applyNextHintWord,
  evaluateDictationInput,
  extractYouTubeVideoId,
  formatCueTimestamp,
  isMostlyAllCaps,
  mergeTranscriptCues,
  normalizeAllCapsText,
  parseManualTranscript,
  parseYouTubeRssXml,
} from "@/lib/youtube-dictation";

describe("YouTube Dictation — URL, RSS, News Caption Normalization, Manual SRT & Word Diff", () => {
  it("extracts valid 11-character YouTube video IDs from all common URL formats", () => {
    expect(extractYouTubeVideoId("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe(
      "dQw4w9WgXcQ"
    );
    expect(extractYouTubeVideoId("https://youtu.be/dQw4w9WgXcQ?t=42")).toBe(
      "dQw4w9WgXcQ"
    );
    expect(extractYouTubeVideoId("https://youtube.com/shorts/AbC123_-XyZ")).toBe(
      "AbC123_-XyZ"
    );
    expect(extractYouTubeVideoId("https://www.youtube.com/embed/AbC123_-XyZ")).toBe(
      "AbC123_-XyZ"
    );
    expect(extractYouTubeVideoId("youtube.com/live/AbC123_-XyZ")).toBe(
      "AbC123_-XyZ"
    );
    expect(extractYouTubeVideoId("dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");

    expect(extractYouTubeVideoId("https://example.com/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(extractYouTubeVideoId("not-a-valid-id")).toBeNull();
    expect(extractYouTubeVideoId("")).toBeNull();
  });

  it("parses CNBC & CNN YouTube RSS XML feeds cleanly", () => {
    const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
      <feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/">
        <entry>
          <yt:videoId>AbCdEfGh123</yt:videoId>
          <title>Fed holds rates steady &amp; signals Q4 outlook</title>
          <author><name>CNBC Television</name></author>
          <published>2026-12-01T10:00:00+00:00</published>
          <media:group>
            <media:thumbnail url="https://i.ytimg.com/vi/AbCdEfGh123/hqdefault.jpg" />
          </media:group>
        </entry>
      </feed>`;

    const cnbc = DEFAULT_DICTATION_CHANNELS.find((c) => c.slug === "cnbc")!;
    expect(cnbc.id).toBe("UCvJJ_dzjViJCoLf5uKUTwoA");
    const cnn = DEFAULT_DICTATION_CHANNELS.find((c) => c.slug === "cnn")!;
    expect(cnn.id).toBe("UCupvZG-5ko_eiXAupbDfxWw");

    const parsed = parseYouTubeRssXml(sampleXml, cnbc);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toEqual({
      videoId: "AbCdEfGh123",
      title: "Fed holds rates steady & signals Q4 outlook",
      thumbnail: "https://i.ytimg.com/vi/AbCdEfGh123/hqdefault.jpg",
      publishedAt: "2026-12-01T10:00:00+00:00",
      channelName: "CNBC Television",
      channelId: "UCvJJ_dzjViJCoLf5uKUTwoA",
      channelSlug: "cnbc",
    });
  });

  it("normalizes ALL-CAPS CNN/CNBC captions while preserving acronyms and merges 2–3s fragments into 5–12s sentences", () => {
    const caps = "THE US CEO TOLD CNBC THAT AI GROWTH BOOSTED GDP IN Q4.";
    expect(isMostlyAllCaps(caps)).toBe(true);
    expect(normalizeAllCapsText(caps)).toBe(
      "The US CEO told CNBC that AI growth boosted GDP in Q4."
    );

    // Fragmented 2.5s news captions -> merged cleanly into natural sentences
    const rawCues = [
      { start: 0, duration: 2.5, text: ">> MARKETS RALLIED TODAY" },
      { start: 2.5, duration: 2.5, text: "AFTER THE US FEDERAL RESERVE" },
      { start: 5.0, duration: 2.5, text: "SIGNALED STEADY INTEREST RATES." },
      { start: 7.6, duration: 2.5, text: "[Music]" },
      { start: 10.2, duration: 3.0, text: "ANALYSTS AT CNBC SAY" },
      { start: 13.2, duration: 3.0, text: "TECH STOCKS LED THE GAIN." },
    ];

    const merged = mergeTranscriptCues(rawCues);
    expect(merged).toHaveLength(2);
    expect(merged[0].text).toBe(
      "Markets rallied today after the US federal reserve signaled steady interest rates."
    );
    expect(merged[0].start).toBe(0);
    expect(merged[0].end).toBe(7.5);
    expect(merged[1].text).toBe("Analysts at CNBC say tech stocks led the gain.");
    expect(merged[1].start).toBe(10.2);
    expect(merged[1].end).toBe(16.2);
  });

  it("parses manual fallback transcripts in SRT, YouTube copy-paste, and plain text formats", () => {
    const srt = `1
00:00:01,000 --> 00:00:06,200
Inflation cooled slightly last month.

2
00:00:06,500 --> 00:00:12,000
Investors are now watching the next jobs report.`;

    const fromSrt = parseManualTranscript(srt);
    expect(fromSrt).toHaveLength(2);
    expect(fromSrt[0].start).toBe(1);
    expect(fromSrt[0].text).toBe("Inflation cooled slightly last month.");
    expect(fromSrt[1].start).toBe(6.5);

    const ytPaste = `0:02
Central banks face a delicate balance.
0:08
Consumers remain cautious about spending.`;
    const fromYt = parseManualTranscript(ytPaste);
    expect(fromYt).toHaveLength(2);
    expect(fromYt[0].start).toBe(2);
    expect(fromYt[1].start).toBe(8);

    const plain = "Markets opened higher. Tech shares gained two percent.";
    const fromPlain = parseManualTranscript(plain);
    expect(fromPlain).toHaveLength(2);
    expect(fromPlain[0].text).toBe("Markets opened higher.");
    expect(fromPlain[1].text).toBe("Tech shares gained two percent.");
  });

  it("grades dictation word-by-word (ignoring case & punctuation) and computes next-word Hint", () => {
    const target = "The Fed held interest rates steady, CEOs said.";

    // Exact match ignoring case & punctuation
    const exact = evaluateDictationInput(
      target,
      "the fed held interest rates steady ceos said"
    );
    expect(exact.isExactMatch).toBe(true);
    expect(exact.accuracyPercent).toBe(100);
    expect(exact.tokens.every((t) => t.status === "correct")).toBe(true);

    // Partial match with 1 wrong word and missing tail
    const partial = evaluateDictationInput(target, "the fed hold interest");
    expect(partial.isExactMatch).toBe(false);
    expect(partial.tokens.some((t) => t.status === "wrong" && t.word === "hold")).toBe(
      true
    );
    expect(partial.tokens.some((t) => t.status === "missing")).toBe(true);

    // Hint reveals the next unmatched word
    const hint1 = applyNextHintWord(target, "the fed");
    expect(hint1.revealedWord).toBe("held");
    expect(hint1.nextInput).toBe("The Fed held");

    expect(formatCueTimestamp(65)).toBe("1:05");
  });

  it("includes additive migration 0012 with owner-only RLS for youtube_dictation_progress", () => {
    const sqlPath = path.resolve(
      process.cwd(),
      "supabase/migrations/0012_youtube_dictation_progress.sql"
    );
    expect(fs.existsSync(sqlPath)).toBe(true);
    const sql = fs.readFileSync(sqlPath, "utf-8");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.youtube_dictation_progress");
    expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
    expect(sql).toContain("auth.uid() = user_id");
    expect(sql).toContain("UNIQUE (user_id, video_id)");
  });
});
