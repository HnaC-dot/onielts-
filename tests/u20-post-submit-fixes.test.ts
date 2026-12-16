import { describe, expect, it, vi } from "vitest";
import { detectWritingInlineIssues } from "@/lib/writing-inline-issues";
import { computeSideBySideDiff } from "@/lib/writing-diff";
import {
  formatSpeakingPartLabel,
  formatWritingTaskLabel,
  getQuestionTypeLabel,
} from "@/lib/progress-shared";
import {
  clearRememberedStudy,
  readResume,
  rememberStudy,
} from "@/lib/study-resume";
import { scopeExamStorageKey } from "@/lib/exam-session";
import {
  computeSpeakingSessions,
  computeWritingSessions,
} from "@/lib/progress-analytics";

vi.mock("server-only", () => ({}));

function createMemoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
  };
}

describe("Wave 1–4 U20 post-submit UX & logic fixes", () => {
  it("does not flag Mac/iPad typographic quotes, dashes, or Task 1 currency/unit symbols as Vietnamese typos", () => {
    const essay =
      "In 2024, students’ spending reached £1,250 (€1,480) — a 15% increase at 22°C ± 1°C, while “remote work” grew 2× faster.";
    const issues = detectWritingInlineIssues(essay);
    expect(issues).toHaveLength(0);

    // Vietnamese diacritics are still caught reliably
    const viEssay = "This essay viết about climate change and không có errors.";
    const viIssues = detectWritingInlineIssues(viEssay);
    expect(viIssues.some((i) => i.text.includes("viết"))).toBe(true);
    expect(viIssues.some((i) => i.text.includes("không"))).toBe(true);
  });

  it("ignores punctuation/capitalization noise in Speaking diff when ignoreCaseAndPunctuation is enabled", () => {
    const original = "i really enjoy reading books in my free time";
    const punctuatedOnly = "I really enjoy reading books in my free time.";

    const strictDiff = computeSideBySideDiff(original, punctuatedOnly);
    expect(strictDiff.originalSegments.some((s) => s.type === "removed")).toBe(true);

    const speechDiff = computeSideBySideDiff(original, punctuatedOnly, {
      ignoreCaseAndPunctuation: true,
    });
    expect(speechDiff.originalSegments.some((s) => s.type === "removed")).toBe(false);
    expect(speechDiff.revisedSegments.some((s) => s.type === "added")).toBe(false);

    // Real lexical upgrades are still highlighted cleanly
    const upgraded = computeSideBySideDiff(
      "i think it is very good for students",
      "I believe it is exceptionally beneficial for students.",
      { ignoreCaseAndPunctuation: true }
    );
    expect(upgraded.originalSegments.some((s) => s.type === "removed")).toBe(true);
    expect(upgraded.revisedSegments.some((s) => s.type === "added")).toBe(true);
  });

  it("maps Listening v1 question types and Writing/Speaking labels cleanly without raw snake_case", () => {
    const listeningV1Types = [
      "multiple_choice",
      "multiple_choice_multi",
      "form_completion",
      "matching",
      "flow_chart_completion",
      "plan_labelling",
      "diagram_labelling",
      "map_diagram_labelling",
    ];
    for (const type of listeningV1Types) {
      expect(getQuestionTypeLabel(type, false)).not.toContain("_");
      expect(getQuestionTypeLabel(type, true)).not.toContain("_");
    }

    expect(formatWritingTaskLabel("academic_t1")).toContain("Task 1");
    expect(formatWritingTaskLabel("task_2")).toContain("Task 2");
    expect(formatSpeakingPartLabel("part_1")).toBe("Speaking Part 1");
    expect(formatSpeakingPartLabel("part_2")).toContain("Speaking Part 2");
    expect(formatSpeakingPartLabel("part_3")).toBe("Speaking Part 3");
  });

  it("computes official 1/3 + 2/3 IELTS Writing sessions and ignores Band 0.0 unattempted tasks", () => {
    const ts = "2026-12-16T02:00:00.000Z";
    const sessions = computeWritingSessions([
      { id: "t1", task_type: "academic_t1", overall_band: 5.5, word_count: 160, created_at: ts },
      { id: "t2", task_type: "task_2", overall_band: 7.0, word_count: 270, created_at: ts },
      { id: "blank", task_type: "academic_t1", overall_band: 0, word_count: 0, created_at: "2026-12-15T01:00:00.000Z" },
    ]);

    expect(sessions).toHaveLength(1);
    // (5.5 + 7.0 * 2) / 3 = 19.5 / 3 = 6.5 (NOT naive 6.25!)
    expect(sessions[0].band).toBe(6.5);
    expect(sessions[0].taskType).toBe("full_test");
  });

  it("groups Speaking answers into balanced Part 1/2/3 sessions instead of dropping Part 1 & 2", () => {
    const base = Date.parse("2026-12-16T02:00:00.000Z");
    const iso = (minOffset: number) => new Date(base + minOffset * 60_000).toISOString();

    const sessions = computeSpeakingSessions([
      // 4 Part 1 answers (all 6.0)
      { id: "q1", part: "part_1", overall_band: 6.0, audio_duration_sec: 25, created_at: iso(0) },
      { id: "q2", part: "part_1", overall_band: 6.0, audio_duration_sec: 25, created_at: iso(1) },
      { id: "q3", part: "part_1", overall_band: 6.0, audio_duration_sec: 25, created_at: iso(2) },
      { id: "q4", part: "part_1", overall_band: 6.0, audio_duration_sec: 25, created_at: iso(3) },
      // 1 Part 2 Cue Card (7.5)
      { id: "q5", part: "part_2", overall_band: 7.5, audio_duration_sec: 110, created_at: iso(6) },
      // 4 Part 3 answers (7.5)
      { id: "q6", part: "part_3", overall_band: 7.5, audio_duration_sec: 45, created_at: iso(9) },
      { id: "q7", part: "part_3", overall_band: 7.5, audio_duration_sec: 45, created_at: iso(10) },
      { id: "q8", part: "part_3", overall_band: 7.5, audio_duration_sec: 45, created_at: iso(11) },
      { id: "q9", part: "part_3", overall_band: 7.5, audio_duration_sec: 45, created_at: iso(12) },
    ]);

    expect(sessions).toHaveLength(1);
    // Balanced across 3 parts: (6.0 + 7.5 + 7.5) / 3 = 7.0
    expect(sessions[0].band).toBe(7.0);
    expect(sessions[0].part).toBe("full_test");
  });

  it("hides completed Speaking tests from ResumeStudy and clears remembered study cleanly", () => {
    const storage = createMemoryStorage();
    vi.stubGlobal("localStorage", storage);
    try {
      const owner = "user-u20";
      const slug = "cambridge-20-speaking-test-1";

      rememberStudy(owner, { skill: "speaking", slug, title: "Speaking Test 1" });
      const speakingKey = scopeExamStorageKey(owner, `on-ielts:speaking-session:${slug}`);

      // In-progress Speaking test resumes
      storage.setItem(
        speakingKey,
        JSON.stringify({ gradedByQuestion: { 1: { overallBand: 6.5 } }, completed: false })
      );
      expect(readResume(owner, storage)?.href).toBe(`/speaking/${slug}`);

      // Completed Speaking test does NOT show stuck resume banner
      storage.setItem(
        speakingKey,
        JSON.stringify({ gradedByQuestion: { 1: { overallBand: 6.5 } }, completed: true })
      );
      expect(readResume(owner, storage)).toBeNull();

      // Explicit clear removes remembered entry
      storage.setItem(
        speakingKey,
        JSON.stringify({ gradedByQuestion: { 1: { overallBand: 6.5 } }, completed: false })
      );
      clearRememberedStudy(owner, slug);
      expect(readResume(owner, storage)).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
