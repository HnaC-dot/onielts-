import { describe, expect, it } from "vitest";
import {
  classifyIeltsPersona,
  IELTS_PERSONAS,
  isValidPersonaId,
  PERSONA_QUESTIONS,
} from "@/lib/ielts-persona";
import {
  buildSampleWrappedData,
  classifyVietnamPeakHour,
  computeMonthlyWrappedSummary,
} from "@/lib/wrapped-shared";
import { cleanShareText, wrapTextLines } from "@/lib/share-card";

describe("Mini-test 90s IELTS Persona (/he-ielts), Wrapped & Canvas Text Wrapping", () => {
  it("contains exactly 6 questions (2 TFNG traps, 2 Band upgrades, 2 study habits)", () => {
    expect(PERSONA_QUESTIONS).toHaveLength(6);
    expect(PERSONA_QUESTIONS.filter((q) => q.category === "tfng")).toHaveLength(2);
    expect(PERSONA_QUESTIONS.filter((q) => q.category === "upgrade")).toHaveLength(2);
    expect(PERSONA_QUESTIONS.filter((q) => q.category === "habit")).toHaveLength(2);
  });

  it("classifies learners accurately into all 5 distinct IELTS personas", () => {
    const skimmerRes = classifyIeltsPersona({
      "q1-tfng-1": "q1-a",
      "q2-tfng-2": "q2-a",
      "q3-upgrade-1": "q3-c",
      "q4-upgrade-2": "q4-b",
      "q5-habit-1": "q5-b",
      "q6-habit-2": "q6-a",
    });
    expect(skimmerRes.persona.id).toBe("skimmer");
    expect(skimmerRes.persona.ctaHref).toBe("/tests/reading");
    expect(skimmerRes.stats).toHaveLength(3);

    const nightOwlRes = classifyIeltsPersona({
      "q1-tfng-1": "q1-b",
      "q2-tfng-2": "q2-c",
      "q3-upgrade-1": "q3-c",
      "q4-upgrade-2": "q4-a",
      "q5-habit-1": "q5-a",
      "q6-habit-2": "q6-b",
    });
    expect(nightOwlRes.persona.id).toBe("night_owl");
    expect(nightOwlRes.persona.ctaHref).toBe("/flashcards");

    const wordByWordRes = classifyIeltsPersona({
      "q1-tfng-1": "q1-c",
      "q2-tfng-2": "q2-a",
      "q3-upgrade-1": "q3-a",
      "q4-upgrade-2": "q4-a",
      "q5-habit-1": "q5-b",
      "q6-habit-2": "q6-b",
    });
    expect(wordByWordRes.persona.id).toBe("word_by_word");
    expect(wordByWordRes.persona.ctaHref).toBe("/writing");

    const paraphraseLordRes = classifyIeltsPersona({
      "q1-tfng-1": "q1-b",
      "q2-tfng-2": "q2-c",
      "q3-upgrade-1": "q3-b",
      "q4-upgrade-2": "q4-b",
      "q5-habit-1": "q5-b",
      "q6-habit-2": "q6-c",
    });
    expect(paraphraseLordRes.persona.id).toBe("paraphrase_lord");
    expect(paraphraseLordRes.trapCorrectCount).toBe(2);
    expect(paraphraseLordRes.upgradeCorrectCount).toBe(2);
    expect(paraphraseLordRes.persona.ctaHref).toBe("/speaking");

    const lastMinuteRes = classifyIeltsPersona({
      "q1-tfng-1": "q1-c",
      "q2-tfng-2": "q2-b",
      "q3-upgrade-1": "q3-a",
      "q4-upgrade-2": "q4-c",
      "q5-habit-1": "q5-c",
      "q6-habit-2": "q6-a",
    });
    expect(lastMinuteRes.persona.id).toBe("last_minute");
    expect(lastMinuteRes.persona.ctaHref).toBe("/daily-exam");

    expect(Object.keys(IELTS_PERSONAS)).toHaveLength(5);
    expect(isValidPersonaId("night_owl")).toBe(true);
    expect(isValidPersonaId("unknown")).toBe(false);
  });

  it("aggregates monthly IELTS Wrapped metrics in Vietnam timezone accurately", () => {
    // 16:30 UTC == 23:30 Asia/Ho_Chi_Minh (night_owl)
    const peakNight = classifyVietnamPeakHour([
      "2026-12-10T16:30:00.000Z",
      "2026-12-11T17:15:00.000Z",
    ]);
    expect(peakNight.bucket).toBe("night_owl");

    // 05:30 UTC == 12:30 Asia/Ho_Chi_Minh (noon_warrior)
    const peakNoon = classifyVietnamPeakHour(["2026-12-10T05:30:00.000Z"]);
    expect(peakNoon.bucket).toBe("noon_warrior");

    const summary = computeMonthlyWrappedSummary({
      monthKey: "2026-12",
      testAttempts: [
        { skill: "reading", band_score: 7.0, completed_at: "2026-12-10T16:30:00.000Z" },
        { skill: "reading", band_score: 7.5, completed_at: "2026-12-12T17:00:00.000Z" },
        { skill: "listening", band_score: 6.5, completed_at: "2026-12-14T16:15:00.000Z" },
      ],
      writingSubmissions: [{ overall_band: 6.5, created_at: "2026-12-15T17:30:00.000Z" }],
      speakingSubmissions: [],
      vocabReviews: [
        { card_id: "c1", rating: 1, reviewed_at: "2026-12-15T18:00:00.000Z" },
        { card_id: "c1", rating: 3, reviewed_at: "2026-12-16T18:00:00.000Z" },
      ],
      flashcards: [
        {
          id: "c1",
          term: "exacerbate",
          definition_vi: "làm trầm trọng thêm",
          fsrs_lapses: 4,
          is_leech: true,
        },
      ],
      vocabStats: { current_streak: 5, longest_streak: 9, total_xp: 480 },
    });

    expect(summary.hasRealData).toBe(true);
    expect(summary.totalTestsAndSkills).toBe(4);
    expect(summary.totalVocabReviewed).toBe(2);
    expect(summary.strongestSkill).toBe("reading");
    expect(summary.averageBand).toBe(7.0);
    expect(summary.peakBucket).toBe("night_owl");
    expect(summary.stubbornWord?.term).toBe("exacerbate");
    expect(summary.stubbornWord?.lapses).toBe(4);

    const sample = buildSampleWrappedData("2026-12");
    expect(sample.isSample).toBe(true);
    expect(sample.hasRealData).toBe(true);
  });

  it("wraps Canvas text within maxWidth & maxLines and strips raw markdown asterisks", () => {
    const fakeCtx = {
      measureText: (t: string) => ({ width: t.length * 10 }),
    };
    const dirty = "**Onie Roast:** Đây là một câu rất dài với **dấu sao** cần xuống dòng sạch sẽ không tràn khung.";
    expect(cleanShareText(dirty)).not.toContain("*");

    const lines = wrapTextLines(fakeCtx, dirty, 220, 3);
    expect(lines.length).toBeLessThanOrEqual(3);
    for (const line of lines) {
      expect(fakeCtx.measureText(line).width).toBeLessThanOrEqual(220);
      expect(line).not.toContain("*");
    }
    expect(lines[lines.length - 1].endsWith("…")).toBe(true);
  });
});
