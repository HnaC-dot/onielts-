import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { computeInlineTrackChanges, computeSideBySideDiff } from "@/lib/writing-diff";
import {
  buildBandEvolutionStops,
  buildSpeechEvolutionStops,
  getRevisionCacheKey,
  getSpeechRevisionCacheKey,
  summarizeRevisionDelta,
} from "@/lib/writing-band-slider";
import { BandEvolutionSlider } from "@/components/writing/BandEvolutionSlider";
import { SpeechDiffCompare } from "@/components/speaking/SpeechDiffCompare";
import type { RevisionComparison } from "@/lib/writing.types";

describe("Writing Interactive Band Evolution Slider", () => {
  it("builds 4 smooth progressive stops for Band < 8.0 and 2 focused C1-C2 stops for Band >= 8.0", () => {
    const b45 = buildBandEvolutionStops(4.5);
    expect(b45.map((s) => [s.kind, s.band])).toEqual([
      ["original", 4.5],
      ["polished", 5.0],
      ["naturalness", 6.0],
      ["enhanced", 7.0],
    ]);

    const b5 = buildBandEvolutionStops(5.0);
    expect(b5.map((s) => [s.kind, s.band])).toEqual([
      ["original", 5.0],
      ["polished", 5.5],
      ["naturalness", 6.5],
      ["enhanced", 7.5],
    ]);

    const b6 = buildBandEvolutionStops(6.0);
    expect(b6.map((s) => [s.kind, s.band])).toEqual([
      ["original", 6.0],
      ["polished", 6.5],
      ["naturalness", 7.0],
      ["enhanced", 8.0],
    ]);

    const b7 = buildBandEvolutionStops(7.0);
    expect(b7.map((s) => [s.kind, s.band])).toEqual([
      ["original", 7.0],
      ["polished", 7.5],
      ["naturalness", 8.0],
      ["enhanced", 8.5],
    ]);

    const b8 = buildBandEvolutionStops(8.0);
    expect(b8).toHaveLength(2);
    expect(b8.map((s) => [s.kind, s.band])).toEqual([
      ["original", 8.0],
      ["enhanced", 8.5],
    ]);

    const b9 = buildBandEvolutionStops(9.0);
    expect(b9).toHaveLength(2);
    expect(b9[1].band).toBe(9.0);
  });

  it("generates consistent cache keys for polished, naturalness, and enhanced stops", () => {
    expect(getRevisionCacheKey(2, "polished", 7.0)).toBe("2:polished");
    expect(getRevisionCacheKey(2, "naturalness", 7.1)).toBe("2:naturalness:7");
    expect(getRevisionCacheKey(1, "enhanced", 8.4)).toBe("1:enhanced:8.5");
  });

  it("summarizes changed chunks and word deltas accurately", () => {
    const delta = summarizeRevisionDelta(
      "Many people thinks that public transport is very good for cities.",
      "Numerous residents believe that reliable public transit substantially benefits metropolitan areas."
    );
    expect(delta.changedChunks).toBeGreaterThanOrEqual(1);
    expect(delta.addedWords).toBeGreaterThan(0);
    expect(delta.removedWords).toBeGreaterThan(0);
    expect(delta.wordDelta).toBe(0);
  });

  it("renders accessible range slider, milestone stops, inline issues, and cache count on SSR", () => {
    const essay =
      "Many people thinks that investing in public transport reduces traffic congestion in big cities every day.";
    const cachedPolished: RevisionComparison = {
      partNumber: 2,
      mode: "polished",
      originalText: essay,
      revisedText:
        "Many people think that investing in public transport reduces traffic congestion in major cities every day.",
      originalWordCount: 16,
      revisedWordCount: 16,
    };

    const html = renderToStaticMarkup(
      React.createElement(BandEvolutionSlider, {
        partNumber: 2,
        currentBand: 6.0,
        submittedEssay: essay,
        inlineIssues: [
          {
            start: 5,
            end: 18,
            text: "people thinks",
            suggestion: "people think",
            reason: "Lỗi hòa hợp chủ ngữ số nhiều.",
            category: "grammar",
          },
        ],
        isPremium: false,
        activeRevisionMode: null,
        revisionData: null,
        revisionsCache: {
          "2:polished": cachedPolished,
        },
        loadingRevisionMode: null,
        onRequestRevision: () => {},
        onCloseRevision: () => {},
      })
    );

    expect(html).toContain('type="range"');
    expect(html).toContain("Thanh trượt nâng Band — Task 2");
    expect(html).toContain("Band 6.0");
    expect(html).toContain("Band 6.5");
    expect(html).toContain("Band 7.0");
    expect(html).toContain("Band 8.0");
    expect(html).toContain("1 lỗi phát hiện (bấm vùng tô hồng)");
    expect(html).toContain("2/4 nấc sẵn sàng");
    expect(html).toContain("Premium");
  });
});

describe("Speaking Interactive Band Evolution Slider", () => {
  it("builds 4 stops when polishedTranscript is available and 3 stops when unavailable", () => {
    const withPolished = buildSpeechEvolutionStops(6.0, true);
    expect(withPolished.map((s) => [s.kind, s.band])).toEqual([
      ["original", 6.0],
      ["polished", 6.5],
      ["naturalness", 7.0],
      ["enhanced", 8.0],
    ]);

    const withoutPolished = buildSpeechEvolutionStops(6.0, false);
    expect(withoutPolished.map((s) => [s.kind, s.band])).toEqual([
      ["original", 6.0],
      ["naturalness", 7.0],
      ["enhanced", 8.0],
    ]);

    expect(getSpeechRevisionCacheKey(3, "naturalness", 7.1)).toBe("3:naturalness:7");
    expect(getSpeechRevisionCacheKey(3, "enhanced", 8.4)).toBe("3:enhanced:8.5");
  });

  it("renders Speaking 4-stop range slider with instant free polished stop on SSR", () => {
    const html = renderToStaticMarkup(
      React.createElement(SpeechDiffCompare, {
        questionNumber: 1,
        currentBand: 6.0,
        originalTranscript: "I like travel with my family because it make me feel happy.",
        polishedTranscript: "I love travelling with my family because it makes me feel really happy.",
        activeMode: null,
        comparison: null,
        revisionsCache: {},
        loadingMode: null,
        isFreeUser: true,
        onRequestMode: () => {},
        onClose: () => {},
      })
    );

    expect(html).toContain('type="range"');
    expect(html).toContain("Thanh trượt nâng Band bài nói");
    expect(html).toContain("Band 6.0");
    expect(html).toContain("Band 6.5");
    expect(html).toContain("Band 7.0");
    expect(html).toContain("Band 8.0");
    expect(html).toContain("2/4 nấc sẵn sàng");
    expect(html).toContain("· Free");
    expect(html).toContain("Nấc 2–3 Premium");
  });

  it("computeInlineTrackChanges pairs removed original phrases beside upgraded additions while keeping paragraphs", () => {
    const segments = computeInlineTrackChanges(
      "Many people thinks public transport is very good.\n\nCities need better roads.",
      "Many people think reliable public transit excels.\n\nCities need safer roads."
    );

    expect(segments).toEqual([
      { type: "equal", text: "Many people " },
      { type: "removed", text: "thinks" },
      { type: "added", text: "think reliable" },
      { type: "equal", text: " public " },
      { type: "removed", text: "transport is very good." },
      { type: "added", text: "transit excels." },
      { type: "equal", text: "\n\nCities need " },
      { type: "removed", text: "better" },
      { type: "added", text: "safer" },
      { type: "equal", text: " roads." },
    ]);

    const speakingSegments = computeInlineTrackChanges(
      "i like travel with my family",
      "I love travelling with my family.",
      { ignoreCaseAndPunctuation: true }
    );
    expect(speakingSegments.some((s) => s.type === "removed" && s.text === "like travel")).toBe(true);
    expect(speakingSegments.some((s) => s.type === "added" && s.text === "love travelling")).toBe(true);
    // "I" and "family." matched case/punctuation-insensitively without spurious churn
    expect(speakingSegments[0]).toEqual({ type: "equal", text: "I " });
  });

  it("coalesces side-by-side phrases and counts real phrase hunks instead of per-word pills", () => {
    const orig = "get news in glue and some have is super good";
    const rev =
      "Honestly, I usually have bread in the morning for breakfast, and sometimes I pick up a fresh loaf from the bakery because the bread there is super good.";

    const side = computeSideBySideDiff(orig, rev, { ignoreCaseAndPunctuation: true });
    const addedSegments = side.revisedSegments.filter((s) => s.type === "added");
    expect(addedSegments.length).toBeLessThanOrEqual(4);
    expect(addedSegments[0]?.text).toBe("Honestly, I usually have bread");

    const delta = summarizeRevisionDelta(orig, rev, { ignoreCaseAndPunctuation: true });
    expect(delta.changedChunks).toBeLessThanOrEqual(4);
    expect(delta.wordDelta).toBe(18);
  });
});
