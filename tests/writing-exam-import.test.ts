import { jsx } from "react/jsx-runtime";
import { IntlProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { WritingExamPrompts } from "../src/components/exam/writing-exam-prompts";
import { parseBulkTestJson } from "../src/lib/content-production-shared";
import { validateTestForPublish } from "../src/lib/test-cms-shared";

const store = vi.hoisted(() => ({ ielts_tests: [] as unknown[] }));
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
vi.mock("@/lib/db", () => ({ getIeltsTests: async () => store.ielts_tests }));

import { POST } from "../src/app/api/admin/tests/import/route";
import { getAdminTestById } from "../src/lib/cms-tests";

function fixture() {
  return {
    slug: "academic-writing-qa", title: "Academic Writing QA", source: "Cambridge Academic",
    module: "academic", durationMinutes: 60, status: "published",
    tasks: [
      {
        partNumber: 1, taskType: "task_one", recommendedMinutes: 20, minWords: 150,
        announcement: "Write at least 150 words.",
        promptParagraphs: ["The chart compares library visits.", "Summarise the information."],
        visualType: "bar_chart", imageUrl: "https://example.com/library.png", imageAlt: "Library visits by year",
        samples: [{ id: "sample-1", band: 7.5, paragraphs: ["Library visits increased."], wordCount: 3 }],
      },
      {
        partNumber: 2, taskType: "task_two", recommendedMinutes: 40, minWords: 250,
        announcement: "Write at least 250 words.", promptParagraphs: ["Should public libraries remain free?"],
        samples: [],
      },
    ],
  };
}

describe("Academic Writing bulk import", () => {
  it("keeps both tasks, the visual and samples through Admin normalization", () => {
    const input = fixture();
    const result = parseBulkTestJson(JSON.stringify({ tests: [input] }));
    expect(result.errors).toEqual([]);
    const test = result.tests[0];
    expect(test).toMatchObject({ slug: input.slug, title_vi: input.title, skill: "writing", is_published: false });
    expect(test.writingExam).toEqual({ source: input.source, tasks: input.tasks });
    expect(validateTestForPublish(test).canPublish).toBe(true);

    const html = renderToStaticMarkup(jsx(IntlProvider, {
      locale: "en", timeZone: "UTC",
      children: jsx(WritingExamPrompts, { exam: test.writingExam!, slug: test.slug, title: input.title, isEn: true }),
    }));
    for (const text of ["Task 1", "Task 2", "Library visits by year", "library.png", "Should public libraries remain free?", "Band 7.5"]) {
      expect(html).toContain(text);
    }
  });

  it("previews, stores and reads back both tasks through the Admin route", async () => {
    const input = fixture();
    const request = (mode: "validate" | "import") => new Request("https://example.test/api/admin/tests/import", {
      method: "POST",
      body: JSON.stringify({ mode, format: "json", content: JSON.stringify([input]) }),
    });
    const preview = await POST(request("validate"));
    expect(await preview.json()).toMatchObject({ canImport: true, previews: [{ questionCount: 2, sectionCount: 2 }] });
    const saved = await POST(request("import"));
    expect(saved.status).toBe(201);
    const result = await saved.json();
    const test = await getAdminTestById(result.created[0].id);
    expect(test).toMatchObject({
      is_published: false, questionCount: 2, writingExam: { source: input.source, tasks: input.tasks },
    });
    const duplicate = await POST(request("import"));
    expect(duplicate.status).toBe(400);
    expect(store.ielts_tests).toHaveLength(1);
  });

  it("reports an invalid visual and missing image in the relevant Task", () => {
    const input = fixture();
    input.tasks[0].visualType = "none";
    input.tasks[0].imageUrl = undefined;
    const result = parseBulkTestJson(JSON.stringify(input));
    expect(result.tests).toEqual([]);
    expect(result.errors.map((error) => error.field)).toEqual(["tasks.0.visualType", "tasks.0.imageUrl"]);
  });

  it("rejects swapped tasks, unsafe image URLs and duplicate slugs", () => {
    const swapped = fixture();
    swapped.tasks.reverse();
    expect(parseBulkTestJson(JSON.stringify(swapped)).tests).toHaveLength(0);
    const unsafe = fixture();
    unsafe.tasks[0].imageUrl = "javascript:alert(1)";
    expect(parseBulkTestJson(JSON.stringify(unsafe)).errors.some((issue) => issue.field === "tasks.0.imageUrl")).toBe(true);
    const duplicate = parseBulkTestJson(JSON.stringify([fixture(), fixture()]));
    expect(duplicate.tests).toHaveLength(1);
    expect(duplicate.errors[0].field).toBe("slug");
  });

  it("continues to accept a legacy single Writing prompt", () => {
    const result = parseBulkTestJson(JSON.stringify({
      slug: "legacy-writing", skill: "writing", title_vi: "Legacy Writing",
      writingPrompt: { taskType: "task_2", prompt: "Should access to public libraries be free?", minWords: 250 },
    }));
    expect(result.errors).toEqual([]);
    expect(result.tests[0].writingExam).toBeUndefined();
    expect(validateTestForPublish(result.tests[0]).canPublish).toBe(true);
  });

  it("blocks publish when a structured writingExam fails writingExamSchema", () => {
    const input = fixture();
    const invalidExam = {
      source: input.source,
      tasks: [
        { ...input.tasks[0], imageUrl: null, visualType: "none" as const },
        input.tasks[1],
      ],
    };
    const report = validateTestForPublish({
      skill: "writing",
      sections: [],
      writingExam: invalidExam as unknown as NonNullable<Parameters<typeof validateTestForPublish>[0]["writingExam"]>,
    });
    expect(report.canPublish).toBe(false);
    expect(report.errors.length).toBeGreaterThanOrEqual(2);
  });
});
