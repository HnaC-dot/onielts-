import { describe, expect, it } from "vitest";
import {
  applyCambridgeHintWord,
  buildCambridgeDictationParts,
  evaluateCambridgeDictationInput,
  filterAndSortCambridgeDictationTests,
  parseCambridgeDictationMeta,
  parseCambridgePartParam,
  stripSpeakerPrefix,
} from "../src/lib/cambridge-dictation";
import { cambridgeDictationHref } from "../src/lib/public-navigation";
import type { IeltsTest } from "../src/lib/types";

function makeTest(overrides: Partial<IeltsTest>): IeltsTest {
  return {
    id: overrides.id ?? "test-1",
    slug: overrides.slug ?? "cambridge-ielts-18-academic-listening-test-1",
    skill: overrides.skill ?? "listening",
    module: "academic",
    title_vi: overrides.title_vi ?? "Cambridge IELTS 18 Academic Listening Test 1",
    title_en: overrides.title_en ?? "Cambridge IELTS 18 Academic Listening Test 1",
    description_vi: "",
    description_en: "",
    duration_minutes: 30,
    difficulty: "band_6_7",
    questionCount: 40,
    is_published: overrides.is_published ?? true,
    is_daily_eligible: false,
    is_premium: false,
    seo_meta: {},
    sections: overrides.sections ?? [],
    created_at: "2026-01-01T00:00:00.000Z",
  };
}

describe("Cambridge 10–21 dictation filtering & ordering", () => {
  it("accepts both cam21-* and cambridge-ielts-10..21-* listening tests and rejects non-Cam 10–21", () => {
    const tests = [
      makeTest({
        id: "1",
        slug: "cam21-academic-listening-test2",
        title_vi: "Cambridge IELTS 21 Test 2",
        title_en: "Cambridge IELTS 21 Test 2",
      }),
      makeTest({
        id: "2",
        slug: "cambridge-ielts-10-academic-listening-test-3",
        title_vi: "Cambridge IELTS 10 Test 3",
        title_en: "Cambridge IELTS 10 Test 3",
      }),
      makeTest({
        id: "3",
        slug: "cambridge-ielts-21-academic-listening-test-4",
        title_vi: "Cambridge IELTS 21 Test 4",
        title_en: "Cambridge IELTS 21 Test 4",
      }),
      // Excluded: Official Cambridge Guide
      makeTest({
        id: "4",
        slug: "official-cambridge-guide-to-ielts-academic-listening-test-1",
        title_vi: "Official Cambridge Guide to IELTS Listening Test 1",
        title_en: "Official Cambridge Guide to IELTS Listening Test 1",
      }),
      // Excluded: Cambridge 9 (below min 10)
      makeTest({
        id: "5",
        slug: "cambridge-ielts-9-academic-listening-test-1",
        title_vi: "Cambridge IELTS 9 Test 1",
        title_en: "Cambridge IELTS 9 Test 1",
      }),
      // Excluded: Reading skill
      makeTest({
        id: "6",
        slug: "cambridge-ielts-20-academic-reading-test-1",
        skill: "reading",
        title_vi: "Cambridge IELTS 20 Reading Test 1",
        title_en: "Cambridge IELTS 20 Reading Test 1",
      }),
      // Excluded: Unpublished
      makeTest({
        id: "7",
        slug: "cambridge-ielts-19-academic-listening-test-2",
        is_published: false,
        title_vi: "Cambridge IELTS 19 Test 2",
        title_en: "Cambridge IELTS 19 Test 2",
      }),
      // Excluded: Non-Cambridge
      makeTest({
        id: "8",
        slug: "ielts-vol-10-academic-listening-test-1",
        title_vi: "IELTS Vol 10 Listening Test 1",
        title_en: "IELTS Vol 10 Listening Test 1",
      }),
    ];

    const result = filterAndSortCambridgeDictationTests(tests);
    expect(result.map((r) => `${r.meta.book}-${r.meta.testNumber}`)).toEqual([
      "21-2",
      "21-4",
      "10-3",
    ]);
    expect(parseCambridgeDictationMeta(tests[3])).toBeNull();
    expect(parseCambridgeDictationMeta(tests[4])).toBeNull();
  });
});

describe("Speaker prefix stripping & part cue normalization", () => {
  it("strips ALL-CAPS and Title-Case speaker prefixes into clean badges", () => {
    expect(
      stripSpeakerPrefix(
        "DIRECTOR: Good morning. Welcome to the Early Learning Childcare Centre.",
        "SPEAKER"
      )
    ).toEqual({
      text: "Good morning. Welcome to the Early Learning Childcare Centre.",
      speaker: "Director",
    });

    expect(
      stripSpeakerPrefix("Hello, Oyster Bay Sailing Club.", "WOMAN")
    ).toEqual({
      text: "Hello, Oyster Bay Sailing Club.",
      speaker: "Woman",
    });

    expect(
      stripSpeakerPrefix("Dr. Evans: Please submit your report on Friday.", null)
    ).toEqual({
      text: "Please submit your report on Friday.",
      speaker: "Dr. Evans",
    });

    // Does not strip generic labels like "Note:" or generic speaker "SPEAKER"
    expect(stripSpeakerPrefix("That's right.", "SPEAKER")).toEqual({
      text: "That's right.",
      speaker: undefined,
    });
  });

  it("builds playable parts, drops instruction cues, and flags long cues & known audio issues", () => {
    const longText =
      "Today I would like to discuss how urban transport systems evolved during the late nineteenth century and why municipal authorities invested heavily in underground railways to ease severe street congestion across major European capitals.";
    const test = makeTest({
      slug: "cambridge-ielts-19-academic-listening-test-1",
      sections: [
        {
          id: "part-1",
          title: "Part 1: Booking",
          audioUrl: "https://example.r2.dev/p1.mp3",
          fallbackAudioUrls: ["https://fallback.example/p1.mp3"],
          questions: [],
          transcript: [
            {
              id: "c0",
              speaker: "NARRATOR",
              text: "Part 1. You will hear a woman phoning a sailing club.",
              startTime: 0,
              endTime: 6,
            },
            {
              id: "c1",
              speaker: "SPEAKER",
              text: "WOMAN: Good morning, how can I help you?",
              startTime: 10.2,
              endTime: 13.4,
            },
            {
              id: "c2",
              speaker: "LECTURER",
              text: longText,
              startTime: 15,
              endTime: 29,
            },
            {
              id: "c3",
              speaker: "MAN",
              text: "Broken timestamp cue",
              startTime: 30,
              endTime: 30,
            },
          ],
        },
      ],
    });

    const parts = buildCambridgeDictationParts(test);
    expect(parts).toHaveLength(1);
    expect(parts[0].cues).toHaveLength(2);
    expect(parts[0].cues[0]).toMatchObject({
      index: 0,
      speaker: "Woman",
      text: "Good morning, how can I help you?",
      isLong: false,
    });
    expect(parts[0].cues[1]).toMatchObject({
      index: 1,
      speaker: "Lecturer",
      isLong: true,
    });
    expect(parts[0].knownAudioIssueVi).toBeTruthy();
  });
});

describe("IELTS-forgiving full-sentence dictation grading & hints", () => {
  it("accepts UK/US spelling, contractions, currency, and dates as exact matches", () => {
    expect(
      evaluateCambridgeDictationInput(
        "The colour of the centre isn't bright.",
        "the color of the center is not bright"
      ).isExactMatch
    ).toBe(true);

    expect(
      evaluateCambridgeDictationInput(
        "It costs £15 on 13th of January.",
        "It costs 15 pounds on January 13."
      ).isExactMatch
    ).toBe(true);

    expect(
      evaluateCambridgeDictationInput(
        "About 20 per cent of visitors arrived at 9:30 am.",
        "about 20% of visitors arrived at 9.30am"
      ).isExactMatch
    ).toBe(true);
  });

  it("reports word-level diff when sentence is partially wrong", () => {
    const res = evaluateCambridgeDictationInput(
      "Welcome to the community centre.",
      "Welcome to the local center"
    );
    expect(res.isExactMatch).toBe(false);
    expect(res.correctCount).toBe(4);
    expect(res.totalExpected).toBe(5);
    expect(res.tokens.some((t) => t.status === "wrong" && t.word === "local")).toBe(
      true
    );
  });

  it("advances hints cleanly even when earlier words used US spelling", () => {
    const hint = applyCambridgeHintWord(
      "The colour looks lovely today.",
      "The color"
    );
    expect(hint.revealedWord).toBe("looks");
    expect(hint.nextInput).toBe("The colour looks");
  });

  it("parses part query param and builds clean dictation links", () => {
    expect(parseCambridgePartParam("3")).toBe(3);
    expect(parseCambridgePartParam("9")).toBe(1);
    expect(parseCambridgePartParam(undefined)).toBe(1);
    expect(cambridgeDictationHref("cam21-academic-listening-test1", 2)).toBe(
      "/luyen-nghe/cambridge/cam21-academic-listening-test1?part=2"
    );
  });
});
