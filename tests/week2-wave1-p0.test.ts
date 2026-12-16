import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FlashcardItem, FlashcardSet, IeltsTest } from "../src/lib/types";

const store = vi.hoisted(() => ({
  ielts_tests: [] as IeltsTest[],
  seo_redirects: [] as unknown[],
}));

const { currentUser, deleteCard } = vi.hoisted(() => ({
  currentUser: vi.fn(),
  deleteCard: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));
vi.mock("next-intl", () => ({
  useLocale: () => "vi",
}));
vi.mock("@/lib/admin-auth", () => ({
  verifySameOrigin: () => true,
  recordAuditLog: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({
  getCurrentUser: currentUser,
}));
vi.mock("@/lib/supabase/server", () => ({
  isSupabaseConfigured: () => false,
  createSupabaseAdminClient: () => null,
}));
vi.mock("@/lib/store", () => ({
  readStore: () => store,
  updateStore: (update: (state: typeof store) => void) => update(store),
}));
vi.mock("@/lib/rate-limit", () => ({
  checkRateLimit: async () => ({ allowed: true }),
  getRequestClientKey: () => "wave1-p0-test",
}));
vi.mock("@/lib/db", () => ({
  deleteFlashcardItem: deleteCard,
  reviewFlashcardItem: vi.fn(),
}));

import { duplicateCmsTest, updateCmsTest } from "../src/lib/cms-tests";
import { DELETE as deleteFlashcardRoute } from "../src/app/api/flashcards/review/route";
import { FlashcardsClient } from "../src/components/flashcards-client";

const actor = { id: "admin-1", email: "admin@onielts.vn", role: "admin" as const };

function makeReadingTestWithGroups(): IeltsTest {
  return {
    id: "test-reading-groups-1",
    slug: "cambridge-20-reading-test-1",
    skill: "reading",
    module: "academic",
    title_vi: "Cambridge 20 Reading Test 1",
    title_en: "Cambridge 20 Reading Test 1",
    description_vi: "Đề đọc mẫu",
    description_en: "Sample reading test",
    duration_minutes: 60,
    difficulty: "band_6_7",
    questionCount: 2,
    is_published: true,
    is_daily_eligible: false,
    is_premium: false,
    seo_meta: {},
    sections: [
      {
        id: "orig-s1",
        title: "Passage 1",
        passage: "Sample academic passage text with diagram details.",
        groups: [
          {
            id: "orig-g1",
            questionRange: { start: 1, end: 2 },
            type: "map_labelling",
            instruction: "Label the diagram below.",
            questionIds: ["orig-q1", "orig-q2"],
            diagram: {
              imageUrl: "https://cdn.example.r2.dev/diagram.webp",
              alt: "Diagram alt",
              hotspots: [
                { questionNumber: 1, questionId: "orig-q1", xPercent: 25, yPercent: 40 },
                { questionNumber: 2, questionId: "orig-q2", xPercent: 70, yPercent: 60 },
              ],
            },
          },
        ],
        questions: [
          {
            id: "orig-q1",
            number: 1,
            type: "map_labelling",
            prompt: "Label A",
            correctAnswers: ["valve"],
            explanation_vi: "Giải thích 1",
            explanation_en: "",
            groupId: "orig-g1",
          },
          {
            id: "orig-q2",
            number: 2,
            type: "map_labelling",
            prompt: "Label B",
            correctAnswers: ["chamber"],
            explanation_vi: "Giải thích 2",
            explanation_en: "",
            groupId: "orig-g1",
          },
        ],
      },
    ],
    created_at: "2026-12-01T00:00:00.000Z",
  };
}

function makeWritingExamTest(): IeltsTest {
  return {
    id: "test-writing-1",
    slug: "writing-cbt-preserve-test",
    skill: "writing",
    module: "academic",
    title_vi: "Writing CBT Test 1",
    title_en: "Writing CBT Test 1",
    description_vi: "Mô tả",
    description_en: "Desc",
    duration_minutes: 60,
    difficulty: "band_6_7",
    questionCount: 2,
    is_published: false,
    is_daily_eligible: false,
    is_premium: false,
    seo_meta: {},
    sections: [],
    writingExam: {
      source: "Forecast Academic",
      tasks: [
        {
          partNumber: 1,
          taskType: "task_one",
          announcement: "You should spend about 20 minutes on this task.",
          minWords: 150,
          recommendedMinutes: 20,
          visualType: "bar_chart",
          promptParagraphs: ["The chart shows water usage across four countries."],
          imageUrl: "https://cdn.example.r2.dev/chart.webp",
          imageAlt: "Water usage chart",
          samples: [],
        },
        {
          partNumber: 2,
          taskType: "task_two",
          announcement: "You should spend about 40 minutes on this task.",
          minWords: 250,
          recommendedMinutes: 40,
          promptParagraphs: ["Some people believe public transport should be free. Discuss both views."],
          samples: [],
        },
      ],
    },
    created_at: "2026-12-01T00:00:00.000Z",
  };
}

function makeListeningV1Test(): IeltsTest {
  return {
    ...makeReadingTestWithGroups(),
    id: "test-listening-v1",
    slug: "listening-v1-test",
    skill: "listening",
    listening: {
      version: 1,
      sourceId: "cam-20-t1",
      source: "Cambridge IELTS",
      bookNumber: 20,
      testNumber: 1,
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  store.ielts_tests = [];
  store.seo_redirects = [];
  currentUser.mockResolvedValue({ id: "user-1", role: "learner" });
  deleteCard.mockResolvedValue(true);
});

describe("Wave 1 P0 fixes", () => {
  it("remaps group questionIds, question groupId, and diagram hotspot questionIds when duplicating a test", async () => {
    const original = makeReadingTestWithGroups();
    store.ielts_tests.push(original);

    const res = await duplicateCmsTest(original.id, actor);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const clonedSection = res.test.sections[0];
    expect(clonedSection).toBeDefined();
    expect(clonedSection.questions).toHaveLength(2);
    const clonedQIds = clonedSection.questions.map((q) => q.id);
    expect(clonedQIds).not.toContain("orig-q1");
    expect(clonedQIds).not.toContain("orig-q2");

    const clonedGroup = clonedSection.groups?.[0];
    expect(clonedGroup).toBeDefined();
    expect(clonedGroup?.id).not.toBe("orig-g1");
    expect(clonedGroup?.questionIds).toEqual(clonedQIds);
    expect(clonedSection.questions.every((q) => q.groupId === clonedGroup?.id)).toBe(true);
    expect(clonedGroup?.diagram?.hotspots?.map((h) => h.questionId)).toEqual(clonedQIds);
  });

  it("rejects duplicating Listening v1 tests via generic CMS clone to prevent data loss", async () => {
    const listening = makeListeningV1Test();
    store.ielts_tests.push(listening);

    const res = await duplicateCmsTest(listening.id, actor);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.status).toBe(409);
  });

  it("preserves existing writingExam during partial updateCmsTest PATCH", async () => {
    const writing = makeWritingExamTest();
    store.ielts_tests.push(writing);

    const res = await updateCmsTest(
      writing.id,
      {
        slug: writing.slug,
        skill: "writing",
        module: "academic",
        title_vi: "Writing CBT Test 1 (Updated)",
        title_en: "Writing CBT Test 1 (Updated)",
        duration_minutes: 60,
        is_published: true,
      },
      actor
    );

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.test.is_published).toBe(true);
    expect(res.test.writingExam?.tasks).toHaveLength(2);
    expect(res.test.writingExam?.source).toBe("Forecast Academic");
  });

  it("returns 404 when DELETE /api/flashcards/review cannot delete a card (e.g. public card)", async () => {
    deleteCard.mockResolvedValue(false);
    const req = new Request("http://localhost/api/flashcards/review", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cardId: "public-card-1" }),
    });
    const res = await deleteFlashcardRoute(req);
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ ok: false });
  });

  it("hides Delete on public flashcards, renders due-card count, and shows empty state", () => {
    const sets: FlashcardSet[] = [
      { id: "set-pub", user_id: "public", title: "Sample IELTS", description: "", is_public: true, created_at: "2026-12-01T00:00:00Z" },
      { id: "set-own", user_id: "user-1", title: "My Deck", description: "", is_public: false, created_at: "2026-12-01T00:00:00Z" },
    ];
    const nowMs = Date.parse("2026-12-16T00:00:00Z");
    const cards: FlashcardItem[] = [
      {
        id: "c-pub", set_id: "set-pub", user_id: "public", term: "ubiquitous",
        phonetic: "/juːˈbɪkwɪtəs/", part_of_speech: "adj", definition_vi: "phổ biến khắp nơi",
        definition_en: "", example_sentence: "", ease_factor: 2.5, interval_days: 1,
        repetitions: 1, next_review_at: "2026-12-20T00:00:00Z", created_at: "2026-12-01T00:00:00Z",
      },
      {
        id: "c-own-due", set_id: "set-own", user_id: "user-1", term: "mitigate",
        phonetic: "/ˈmɪtɪɡeɪt/", part_of_speech: "verb", definition_vi: "giảm thiểu",
        definition_en: "", example_sentence: "", ease_factor: 2.5, interval_days: 1,
        repetitions: 1, next_review_at: "2026-12-15T00:00:00Z", created_at: "2026-12-01T00:00:00Z",
      },
      {
        id: "c-own-future", set_id: "set-own", user_id: "user-1", term: "proliferate",
        phonetic: "/prəˈlɪfəreɪt/", part_of_speech: "verb", definition_vi: "sinh sôi nhanh",
        definition_en: "", example_sentence: "", ease_factor: 2.5, interval_days: 6,
        repetitions: 2, next_review_at: "2026-12-22T00:00:00Z", created_at: "2026-12-01T00:00:00Z",
      },
    ];

    const html = renderToStaticMarkup(
      React.createElement(FlashcardsClient, { initialSets: sets, initialCards: cards, serverNowMs: nowMs })
    );
    // 2 delete buttons for owned cards, 0 for public card
    const deleteButtons = html.match(/aria-label="Xóa thẻ"/g) ?? [];
    expect(deleteButtons).toHaveLength(2);
    // 2 due cards (public + c-own-due) out of 3 total
    expect(html).toContain("Ôn thẻ đến hạn (2)");
    expect(html).toContain("Bộ thẻ mẫu");

    const emptyHtml = renderToStaticMarkup(
      React.createElement(FlashcardsClient, { initialSets: sets, initialCards: [], serverNowMs: nowMs })
    );
    expect(emptyHtml).toContain("Chưa có thẻ từ vựng nào trong bộ này.");
  });

  it("guards showModal() calls and suppresses all SiteWidgets overlays in exam rooms", () => {
    const mascotSrc = fs.readFileSync(
      path.join(process.cwd(), "src/components/home-mascot.tsx"),
      "utf8"
    );
    expect(mascotSrc).toContain("if (dialog.current && !dialog.current.open)");

    const engineSrc = fs.readFileSync(
      path.join(process.cwd(), "src/components/test-engine-client.tsx"),
      "utf8"
    );
    expect(engineSrc).not.toContain("submitDialogRef.current?.showModal()");
    expect(engineSrc).toContain("if (submitDialogRef.current && !submitDialogRef.current.open)");

    const widgetsSrc = fs.readFileSync(
      path.join(process.cwd(), "src/components/site-widgets.tsx"),
      "utf8"
    );
    expect(widgetsSrc).toContain('pathname === "/demo/writing"');
    expect(widgetsSrc).toContain("const effectivePopupOpen = !suppressOverlays && popupOpen;");
    expect(widgetsSrc).toContain("const effectiveCookieOpen = !suppressOverlays && cookieOpen;");
    expect(widgetsSrc).toMatch(/const bannerActive =\s*!suppressOverlays\s*&&/);
  });
});
