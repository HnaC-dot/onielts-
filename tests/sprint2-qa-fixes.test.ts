import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveSignedInAuthRedirect } from "@/lib/domain-redirect";
import {
  resolvePassageEvidenceSpans,
  snapOffsetsToWordBoundaries,
} from "@/lib/exam-evidence";
import { copyTextToClipboard } from "@/lib/clipboard";
import {
  createFlashcardItem,
  createFlashcardSet,
  deleteFlashcardSet,
  renameFlashcardSet,
  updateFlashcardItem,
} from "@/lib/db";
import { getUserCompletedTestsMap } from "@/lib/progress-analytics";
import { updateStore } from "@/lib/store";
import { FlashcardsClient } from "@/components/flashcards-client";
import { BottomNavBar } from "@/components/writing/BottomNavBar";
import TextToSpeechPage from "@/app/tools/text-to-speech/page";
import { GET as getCompletedSlugs } from "@/app/api/progress/completed-slugs/route";

vi.mock("server-only", () => ({}));
vi.mock("next-intl", () => ({
  useLocale: () => "vi",
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/",
}));
vi.mock("@/lib/auth", () => ({
  getCurrentUser: async () => ({
    id: "badge-user-1",
    email: "badge@onielts.vn",
    role: "learner",
  }),
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Sprint 2 QA Fixes (BUG-08 .. BUG-17)", () => {
  it("BUG-08: ProgressDashboardClient guards grid cards with min-w-0 & overflow protection to prevent mobile horizontal overflow", () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/progress-dashboard-client.tsx"),
      "utf-8"
    );
    expect(src).toContain("overflow-x-clip");
    expect(src).toContain("min-w-0 max-w-full overflow-hidden");
    expect(src).toContain("flex min-w-0 flex-col gap-2.5 py-3.5 sm:flex-row");
  });

  it("BUG-09: resolveSignedInAuthRedirect preserves safe next URLs and blocks open redirects or /auth self-loops", () => {
    expect(
      resolveSignedInAuthRedirect("/tests/cambridge-ielts-21-academic-reading-test-4")
    ).toBe("/tests/cambridge-ielts-21-academic-reading-test-4");
    expect(resolveSignedInAuthRedirect("/writing/test-4?part=2")).toBe(
      "/writing/test-4?part=2"
    );
    expect(resolveSignedInAuthRedirect("/auth")).toBe("/");
    expect(resolveSignedInAuthRedirect("/auth?next=/profile")).toBe("/");
    expect(resolveSignedInAuthRedirect("//evil.example")).toBe("/");
    expect(resolveSignedInAuthRedirect("https://evil.example")).toBe("/");
    expect(resolveSignedInAuthRedirect(null)).toBe("/");
  });

  it("BUG-10 & BUG-16: Writing single-part mode hides the other task & blocks empty 0-word submission", () => {
    const singlePartBarHtml = renderToStaticMarkup(
      createElement(BottomNavBar, {
        activePart: 2,
        practicePart: 2,
        fullTestHref: "/writing/cambridge-ielts-21-academic-writing-test-4",
        part1WordCount: 0,
        part2WordCount: 255,
        part1MinWords: 150,
        part2MinWords: 250,
        isSubmitted: false,
        isSubmitting: false,
        onSelectPart: () => {},
        onSubmitClick: () => {},
        onResetClick: () => {},
      })
    );
    expect(singlePartBarHtml).toContain("Task 2");
    expect(singlePartBarHtml).not.toContain("Task 1");
    expect(singlePartBarHtml).toContain("Chuyển sang đủ 2 Task");

    const workspaceSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/writing/WritingTestWorkspace.tsx"),
      "utf-8"
    );
    expect(workspaceSrc).toContain("Cả 2 Task đều đang bỏ trống");
    expect(workspaceSrc).toContain("{hasMinWordsToSubmit && (");
    expect(workspaceSrc).toContain("practicePart?: 1 | 2 | null;");
  });

  it("BUG-11: Reading evidence spans never split contractions like don't across a [24] badge", () => {
    const passageText =
      "Dr. Smith notes: 'When you don't have external sensory stimuli, your brain shifts into internal mode.'";
    // Simulate a truncated end offset right after "don" (before "'t")
    const donEnd = passageText.indexOf("don't") + 3;
    const snapped = snapOffsetsToWordBoundaries(passageText, 18, donEnd);
    expect(passageText.slice(snapped.startOffset, snapped.endOffset)).toBe(
      "When you don't"
    );

    // Full pipeline with single-quoted explanation containing contraction don't
    const spans = resolvePassageEvidenceSpans(
      [{ index: 0, kind: "paragraph", label: "D", text: passageText }],
      [
        {
          questionId: "q24",
          number: 24,
          type: "sentence_completion",
          acceptedAnswers: ["sensory stimuli"],
          sectionRef: "Paragraph D",
          explanation_en:
            "Paragraph D states 'When you don't have external sensory stimuli, your brain shifts into internal mode.'",
        },
      ]
    );
    expect(spans).toHaveLength(1);
    const highlighted = passageText.slice(spans[0].startOffset, spans[0].endOffset);
    expect(highlighted).toContain("don't have external sensory stimuli");
    expect(highlighted.endsWith("don")).toBe(false);
  });

  it("BUG-12: Reading sticky bar stays single-row on desktop and scrolls result summary into view cleanly", () => {
    const engineSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/test-engine-client.tsx"),
      "utf-8"
    );
    const summarySrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/exam/graded-result-summary.tsx"),
      "utf-8"
    );
    expect(engineSrc).toContain("window.scrollTo({ top: 0, behavior: \"smooth\" })");
    expect(summarySrc).toContain("scroll-mt-44");
    expect(engineSrc).toContain("lg:flex-nowrap");
  });

  it("BUG-13: copyTextToClipboard catches NotAllowedError and falls back without throwing", async () => {
    const execCommand = vi.fn(() => true);
    const fakeEl = {
      value: "",
      style: {} as Record<string, string>,
      setAttribute: vi.fn(),
      focus: vi.fn(),
      select: vi.fn(),
      setSelectionRange: vi.fn(),
    };
    vi.stubGlobal("window", {});
    vi.stubGlobal("navigator", {
      clipboard: {
        writeText: vi.fn().mockRejectedValue(
          new DOMException("Write permission denied.", "NotAllowedError")
        ),
      },
    });
    vi.stubGlobal("document", {
      body: {
        appendChild: vi.fn(),
        removeChild: vi.fn(),
      },
      createElement: vi.fn(() => fakeEl),
      execCommand,
    });

    await expect(copyTextToClipboard("https://onielts.vn/auth?ref=ABC")).resolves.toBe(
      true
    );
    expect(execCommand).toHaveBeenCalledWith("copy");
  });

  it("BUG-14: Flashcards support creating/renaming/deleting decks and editing owned cards with owner isolation", async () => {
    const owner = "fc-owner-1";
    const intruder = "fc-intruder-2";

    const deck = await createFlashcardSet(owner, "Cambridge 21 Reading");
    expect(deck?.title).toBe("Cambridge 21 Reading");
    expect(deck?.user_id).toBe(owner);

    // Intruder cannot rename or delete owner's deck
    expect(await renameFlashcardSet(intruder, deck!.id, "Hacked")).toBeNull();
    expect(await deleteFlashcardSet(intruder, false, deck!.id)).toBe(false);

    // Owner can rename deck
    const renamed = await renameFlashcardSet(owner, deck!.id, "Cam 21 Vocab");
    expect(renamed?.title).toBe("Cam 21 Vocab");

    // Create card in deck, then edit it
    const created = await createFlashcardItem(owner, {
      term: "mitigate",
      phonetic: "/ˈmɪt.ɪ.ɡeɪt/",
      part_of_speech: "verb",
      definition_vi: "giảm nhẹ",
      definition_en: "make less severe",
      example_sentence: "Trees mitigate heat.",
      set_id: deck!.id,
    });
    expect(created?.card.id).toBeTruthy();

    // Intruder cannot edit owner's card
    expect(
      await updateFlashcardItem(intruder, created!.card.id, {
        term: "hacked",
        definition_vi: "hacked",
      })
    ).toBeNull();

    // Owner edits card successfully
    const updated = await updateFlashcardItem(owner, created!.card.id, {
      term: "mitigate",
      phonetic: "/ˈmɪt.ɪ.ɡeɪt/",
      part_of_speech: "verb",
      definition_vi: "làm dịu bớt, giảm thiểu",
      example_sentence: "Policies can mitigate urban heat islands.",
      set_id: deck!.id,
    });
    expect(updated?.definition_vi).toBe("làm dịu bớt, giảm thiểu");

    // UI renders both Tạo bộ thẻ and Sửa thẻ actions for owned cards
    const html = renderToStaticMarkup(
      createElement(FlashcardsClient, {
        initialSets: [renamed!],
        initialCards: [updated!],
      })
    );
    expect(html).toContain("Tạo bộ thẻ");
    expect(html).toContain('aria-label="Sửa thẻ"');

    // Owner deletes deck cleanly
    expect(await deleteFlashcardSet(owner, false, deck!.id)).toBe(true);
  });

  it("BUG-15: TextToSpeechPage renders cleanly and wires watchdog + server TTS fallback", () => {
    const html = renderToStaticMarkup(createElement(TextToSpeechPage));
    expect(html).toContain("Nghe phát âm");
    expect(html).toContain("British English (en-GB)");

    const ttsSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/tools/text-to-speech/page.tsx"),
      "utf-8"
    );
    expect(ttsSrc).toContain("utteranceRef.current = utter");
    expect(ttsSrc).toContain("/api/speaking/tts");
    expect(ttsSrc).toContain("watchdogRef.current = setTimeout");
  });

  it("BUG-17: Completed tests map includes Writing & Speaking latestAttemptId and disables stale browser cache", async () => {
    const uid = "badge-user-1";
    const nowIso = new Date().toISOString();
    updateStore((store) => {
      store.writing_submissions = [
        {
          id: "wr-badge-1",
          user_id: uid,
          task_type: "task_2",
          prompt_text: "Prompt",
          essay_text: "Essay",
          word_count: 260,
          overall_band: 7.0,
          evaluation: {
            overallBand: 7.0,
            criteria: {
              taskResponse: { band: 7.0, feedbackVi: "ok", feedbackEn: "" },
              coherenceCohesion: { band: 7.0, feedbackVi: "ok", feedbackEn: "" },
              lexicalResource: { band: 7.0, feedbackVi: "ok", feedbackEn: "" },
              grammaticalRange: { band: 7.0, feedbackVi: "ok", feedbackEn: "" },
            },
            inlineErrors: [],
            vocabUpgrades: [],
            band8Rewrite: "",
            summaryVi: "ok",
            testSlug: "cambridge-ielts-21-academic-writing-test-4",
          },
          is_public: false,
          created_at: nowIso,
        },
      ];
    });

    const map = await getUserCompletedTestsMap(uid);
    expect(map["cambridge-ielts-21-academic-writing-test-4"]).toMatchObject({
      slug: "cambridge-ielts-21-academic-writing-test-4",
      skill: "writing",
      bandScore: 7.0,
      latestAttemptId: "wr-badge-1",
    });

    const res = await getCompletedSlugs();
    expect(res.headers.get("Cache-Control")).toContain("no-store");
    const payload = await res.json();
    expect(
      payload.completed["cambridge-ielts-21-academic-writing-test-4"]
    ).toMatchObject({
      skill: "writing",
      bandScore: 7.0,
      latestAttemptId: "wr-badge-1",
    });
  });
});
