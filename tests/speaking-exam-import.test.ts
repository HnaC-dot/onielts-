import { jsx } from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import { SpeakingBottomPalette } from "../src/components/speaking/SpeakingBottomPalette";
import { describe, expect, it, vi } from "vitest";
import type { IeltsTest } from "../src/lib/types";

const store = vi.hoisted(() => ({ ielts_tests: [] as IeltsTest[] }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/admin-auth", () => ({
  verifySameOrigin: () => true,
  requireStaff: async () => ({ ok: true, user: { id: "staff", email: "staff@example.test", role: "admin" } }),
  recordAuditLog: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ isSupabaseConfigured: () => false }));
vi.mock("@/lib/store", () => ({
  readStore: () => store,
  updateStore: (update: (state: typeof store) => void) => update(store),
}));
vi.mock("@/lib/db", () => ({
  getIeltsTests: async () => store.ielts_tests,
  getIeltsTestBySlug: async (slug: string) => store.ielts_tests.find((test) => test.slug === slug) ?? null,
  getPublishedSpeakingExams: async () => store.ielts_tests.filter((test) => test.is_published && test.speakingExam),
}));

import { POST } from "../src/app/api/admin/tests/import/route";
import { getAdminTestById, updateCmsTest } from "../src/lib/cms-tests";
import { parseBulkTestJson } from "../src/lib/content-production-shared";
import { getSpeakingTestBySlug, getSpeakingTestCatalog } from "../src/lib/speaking-catalog";
import { formatSpeakingPromptForTts } from "../src/lib/speaking-service";

function fixture() {
  return {
    slug: "speaking-audit-test", title: "Speaking Audit Test", source: "Forecast Academic", status: "published",
    parts: [
      { partNumber: 1, title: "Part 1", announcement: "Answer questions 1-18",
        questions: Array.from({ length: 18 }, (_, index) => ({
          questionNumber: index + 1, partNumber: 1, questionType: "part_one", promptParagraphs: [`First part question ${index + 1}?`],
          minRecordingSeconds: 3, maxRecordingSeconds: 45, samples: [], questionAudioUrl: null,
        })),
      },
      { partNumber: 2, title: "Part 2", announcement: "Answer question 19",
        questions: [{ questionNumber: 19, partNumber: 2, questionType: "part_two",
          promptParagraphs: ["Describe a local park.", "You should say:", "where it is", "when you go", "what you do", "why you like it"],
          minRecordingSeconds: 20, maxRecordingSeconds: 150, prepSeconds: 60,
          questionAudioUrl: "https://example.test/cue.mp3",
          samples: [{ id: "one", band: 7.5, text: "I visit the park.", wordCount: 4, femaleAudioUrl: "https://example.test/sample.mp3" }],
        }],
      },
      { partNumber: 3, title: "Part 3", announcement: "Answer questions 20-24",
        questions: Array.from({ length: 5 }, (_, index) => ({
          questionNumber: index + 20, partNumber: 3, questionType: "part_three", promptParagraphs: [`Why do parks matter in question ${index + 20}?`],
          minRecordingSeconds: 5, maxRecordingSeconds: 75, samples: [], questionAudioUrl: null,
        })),
      },
    ],
  };
}

function request(input: unknown, mode: "validate" | "import") {
  return new Request("https://example.test/api/admin/tests/import", {
    method: "POST",
    body: JSON.stringify({ mode, format: "json", content: JSON.stringify(input) }),
  });
}

describe("Speaking bulk import and catalog", () => {
  it("retains all 24 questions through preview, import, publication and lookup", async () => {
    const input = fixture();
    const preview = await POST(request([input], "validate"));
    expect(await preview.json()).toMatchObject({ canImport: true, previews: [{ questionCount: 24, sectionCount: 3 }] });
    const response = await POST(request([input], "import"));
    expect(response.status).toBe(201);
    const { created: [row] } = await response.json();
    expect(await getSpeakingTestBySlug(input.slug)).toBeNull();
    const saved = await getAdminTestById(row.id);
    expect(saved).toMatchObject({ is_published: false, questionCount: 24, speakingExam: { parts: input.parts } });
    const edited = await updateCmsTest(row.id, {
      slug: input.slug, skill: "speaking", title_vi: input.title, is_published: true,
    }, { id: "staff", email: "staff@example.test", role: "admin" });
    expect(edited.ok).toBe(true);
    const published = await getSpeakingTestBySlug(input.slug);
    expect(published).toMatchObject({ slug: input.slug, parts: input.parts });
    const palette = renderToStaticMarkup(jsx(SpeakingBottomPalette, {
      parts: published!.parts, activeQuestionNumber: 24, activePartNumber: 3, gradedQuestionNumbers: new Set(),
      onSelectQuestion: () => {}, onSelectPart: () => {},
    }));
    expect(palette).toContain('title="Part 1 · Question 18"');
    expect(palette).toContain('title="Part 2 · Question 19"');
    expect(palette).toContain('aria-current="step" title="Part 3 · Question 24"');
    expect((await getSpeakingTestCatalog()).some((test) => test.slug === input.slug)).toBe(true);
    expect((await POST(request(input, "import"))).status).toBe(400);
    expect(await getSpeakingTestBySlug("not-in-the-catalog")).toBeNull();
    expect(await getSpeakingTestBySlug("academic-speaking-practice-test-01")).toBeNull();
  });

  it("rejects missing Parts, invalid cue cards, non-sequential numbers and unsafe URLs", () => {
    const short = fixture();
    short.parts.pop();
    expect(parseBulkTestJson(JSON.stringify(short)).tests).toEqual([]);
    const reordered = fixture();
    reordered.parts.reverse();
    expect(parseBulkTestJson(JSON.stringify(reordered)).tests).toEqual([]);
    const broken = fixture();
    broken.parts[1].questions[0].promptParagraphs[1] = "Anything";
    broken.parts[1].questions[0].questionAudioUrl = "javascript:alert(1)";
    expect(parseBulkTestJson(JSON.stringify(broken)).errors.map((issue) => issue.field)).toEqual(
      expect.arrayContaining(["parts.1.questions.0.promptParagraphs.1", "parts.1.questions.0.questionAudioUrl"]),
    );
    const duplicate = fixture();
    duplicate.parts[0].questions[1].questionNumber = 1;
    expect(parseBulkTestJson(JSON.stringify(duplicate)).errors.some((issue) => issue.field === "parts.0.questions.1.questionNumber")).toBe(true);
  });

  it("retains legacy Speaking prompt imports", () => {
    const legacy = parseBulkTestJson(JSON.stringify({
      slug: "legacy-speaking", title_vi: "Legacy Speaking", skill: "speaking",
      speakingPrompts: { part1: ["Where do you live?", "Do you like it?"], part2: { topic: "Describe a place.", bullets: ["where it is", "why you go"] }, part3: ["Why do cities change?", "What could improve?"] },
    }));
    expect(legacy.errors).toEqual([]);
    expect(legacy.tests[0].speakingPrompts?.part1).toHaveLength(2);
  });

  it("formats Speaking prompts cleanly for TTS without duplicate punctuation or examiner cues", () => {
    expect(
      formatSpeakingPromptForTts(["How do you usually spend your weekends? [Why/Why not?]"])
    ).toBe("How do you usually spend your weekends?");
    expect(
      formatSpeakingPromptForTts([
        "Describe a journey [e.g. by car, plane, boat] that you remember well.",
        "You should say:",
        "where you went",
        "how you travelled",
        "and explain why you remember it.",
      ])
    ).toBe(
      "Describe a journey [e.g. by car, plane, boat] that you remember well. You should say: where you went. how you travelled. and explain why you remember it."
    );
  });
});
