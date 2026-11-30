import { describe, expect, it } from "vitest";
import {
  buildAttemptModeKey,
  buildDraftStorageKey,
  buildModeKey,
  getScopedExamAnswers,
  mergeDraftSnapshots,
  readActiveExamAttempt,
  rememberActiveExamAttempt,
  scopeExamDraft,
  type ExamDraftPayload,
} from "@/lib/exam-session";
import type { QuestionType } from "@/lib/types";

const questions = Array.from({ length: 40 }, (_, i) => ({
  id: `q${i + 1}`,
  type: "short_answer" as QuestionType,
}));
const firstAttempt = "a".repeat(32);
const secondAttempt = "b".repeat(32);
const slug = "reading-test-1";
const draft = (modeKey: string, answers: Record<string, string>, updatedAt = "2026-01-01T00:00:00Z"): ExamDraftPayload => ({
  testSlug: slug, modeKey, answers, flagged: {}, annotations: [],
  notesText: "", timerSeconds: 3000, activeSectionIdx: 0, updatedAt,
});

describe("exam progress by active question IDs", () => {
  it("counts 13 of 40 despite legacy, auxiliary, whitespace and duplicate entries", () => {
    const filled = Object.fromEntries(questions.slice(0, 13).map(({ id }) => [id, "an answer"]));
    const answers = { ...filled, q14: "   ", "q3-option": "A", abandoned: "B" };
    const scoped = getScopedExamAnswers([...questions, questions[0]], answers);
    expect(Object.keys(scoped)).toHaveLength(13);
    expect(scoped).toEqual(filled);
    expect(getScopedExamAnswers(questions.slice(1, 5), answers)).toEqual({
      q2: "an answer", q3: "an answer", q4: "an answer", q5: "an answer",
    });
  });

  it("counts each filled multi-choice or drag-and-drop slot once", () => {
    const slots = [
      { id: "q20", type: "mcq_multi" },
      { id: "q21", type: "mcq_multi" },
      { id: "q22", type: "matching_features" },
      { id: "q23", type: "matching_features" },
      { id: "q24", type: "mcq_multi" },
    ] as const;
    const first = { q20: "A. Location", q21: " , ", q22: "B", q23: "", "q20:aux": "C" };
    expect(getScopedExamAnswers(slots, first)).toEqual({ q20: "A. Location", q22: "B" });
    expect(getScopedExamAnswers(slots, { ...first, q21: "C. Cost", q24: "A, B" })).toEqual({
      q20: "A. Location", q21: "C. Cost", q22: "B", q24: "A, B",
    });
  });
});

describe("exam attempt restore and scope migration", () => {
  it("resumes the same mode on reload, isolates modes and keeps old attempts intact", () => {
    const records = new Map<string, string>();
    const storage = {
      getItem: (key: string) => records.get(key) ?? null,
      setItem: (key: string, value: string) => { records.set(key, value); },
    };
    const full = buildModeKey("full");
    const part = buildModeKey("part", 1);
    const group = buildModeKey("group", 1, "g2");
    for (const mode of [full, part, group]) {
      rememberActiveExamAttempt(storage, slug, mode, mode === full ? firstAttempt : secondAttempt);
    }
    const saved = buildAttemptModeKey(full, firstAttempt);
    storage.setItem(buildDraftStorageKey(slug, saved), JSON.stringify(draft(saved, { q1: "A", foreign: "C" })));
    expect(readActiveExamAttempt(storage, slug, part)).toBe(secondAttempt);
    expect(readActiveExamAttempt(storage, slug, group)).toBe(secondAttempt);
    expect(readActiveExamAttempt(storage, "another-test", full)).toBeNull();
    const reloaded = buildAttemptModeKey(full, readActiveExamAttempt(storage, slug, full)!);
    const restored = scopeExamDraft(JSON.parse(storage.getItem(buildDraftStorageKey(slug, reloaded))!), slug, reloaded, questions);
    expect(restored?.answers).toEqual({ q1: "A" });
    expect(scopeExamDraft(restored, slug, buildAttemptModeKey(part, secondAttempt), questions)).toBeNull();
    rememberActiveExamAttempt(storage, slug, full, secondAttempt);
    expect(readActiveExamAttempt(storage, slug, full)).toBe(secondAttempt);
    expect(storage.getItem(buildDraftStorageKey(slug, saved))).toContain("foreign");
  });

  it("filters both legacy copies before merge and respects newer clears in the same attempt", () => {
    const legacy = draft("full", { q1: "A", "group-old": "B" });
    const filtered = scopeExamDraft({ ...legacy, flagged: { q1: true, old: true } }, slug, "full", questions);
    expect(filtered).toMatchObject({ answers: { q1: "A" }, flagged: { q1: true } });
    expect(legacy.answers["group-old"]).toBe("B");
    const key = buildAttemptModeKey("full", firstAttempt);
    const cleared = draft(key, {}, "2026-01-02T00:00:00Z");
    expect(mergeDraftSnapshots(cleared, draft(key, { q1: "A" }), { keepEmpty: true })).toEqual(cleared);
  });
});
