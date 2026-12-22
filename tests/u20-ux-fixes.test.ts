import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ExamSeoLandingGate } from "@/components/exam/exam-seo-landing-gate";
import { ListeningPlayer } from "@/components/exam/listening-player";
import {
  readOrMigrateGuestStorageItem,
  scopeExamStorageKey,
} from "@/lib/exam-session";
import type { IeltsTest, TestSection } from "@/lib/types";
import type { SpeakingTest } from "@/lib/speaking.types";

vi.mock("server-only", () => ({}));

function createMockStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
    clear: () => map.clear(),
  };
}

describe("U20 UX/UI audit fixes & P0 guest submit policy", () => {
  const originalWindow = globalThis.window;

  afterEach(() => {
    if (originalWindow === undefined) {
      // @ts-expect-error restore missing window in node test env
      delete globalThis.window;
    } else {
      globalThis.window = originalWindow;
    }
  });

  describe("1. Guest draft migration on login", () => {
    it("migrates user:guest storage entry into signed-in user scope without losing data", () => {
      const storage = createMockStorage();
      // @ts-expect-error mock minimal browser window for storage helper
      globalThis.window = { localStorage: storage };

      const key = "writing_draft_v2:cambridge-20-test-1";
      const guestKey = scopeExamStorageKey("guest", key);
      const userKey = scopeExamStorageKey("user-123", key);
      storage.setItem(guestKey, JSON.stringify({ essay: "My Task 1 draft" }));

      const migrated = readOrMigrateGuestStorageItem("user-123", key);
      expect(migrated).toBe(JSON.stringify({ essay: "My Task 1 draft" }));
      expect(storage.getItem(userKey)).toBe(migrated);
      expect(storage.getItem(guestKey)).toBeNull();
    });

    it("migrates legacy unscoped guest entry and never overwrites an existing user draft", () => {
      const storage = createMockStorage();
      // @ts-expect-error mock minimal browser window for storage helper
      globalThis.window = { localStorage: storage };

      const key = "speaking_draft_v2:cambridge-21-test-1";
      const legacyGuestKey = scopeExamStorageKey(undefined, key);
      const userKey = scopeExamStorageKey("user-456", key);
      storage.setItem(legacyGuestKey, JSON.stringify({ notes: "Guest note" }));

      expect(readOrMigrateGuestStorageItem("user-456", key)).toBe(
        JSON.stringify({ notes: "Guest note" })
      );

      // Existing signed-in draft always wins over a newer guest key
      storage.setItem(userKey, JSON.stringify({ notes: "Saved account note" }));
      storage.setItem(scopeExamStorageKey("guest", key), JSON.stringify({ notes: "Newer guest" }));
      expect(readOrMigrateGuestStorageItem("user-456", key)).toBe(
        JSON.stringify({ notes: "Saved account note" })
      );
    });
  });

  describe("2. Strict auth enforcement on /api/tests/submit", () => {
    it("does not bypass auth for guest Part 1 submissions", () => {
      const routeSrc = fs.readFileSync(
        path.join(process.cwd(), "src/app/api/tests/submit/route.ts"),
        "utf8"
      );
      expect(routeSrc).not.toContain("isGuestPart1Submit");
      expect(routeSrc).toContain("status: 401");
    });

    it("allows guest Listening Part 1 group reload without kicking to /auth", () => {
      const pageSrc = fs.readFileSync(
        path.join(process.cwd(), "src/app/tests/[slug]/page.tsx"),
        "utf8"
      );
      expect(pageSrc).toContain("parsePracticeModeQuery");
      expect(pageSrc).toContain("sectionIdx === 0");
    });

    it("marks GuestPartLoginModal login link with data-exam-leave-allow so clicking sign-in never triggers leave-exam guard", () => {
      const modalSrc = fs.readFileSync(
        path.join(process.cwd(), "src/components/exam/guest-part-login-modal.tsx"),
        "utf8"
      );
      expect(modalSrc).toContain('data-exam-leave-allow="true"');
      expect(modalSrc).not.toContain('data-allow-exam-leave="true"');
    });
  });

  describe("3. ExamSeoLandingGate preview formatting & layout", () => {
    it("replaces raw {{n}} placeholders with blank lines and uses 2x2 grid for 4 Listening parts", () => {
      const listeningTest: IeltsTest = {
        id: "t-lis-1",
        slug: "cambridge-20-listening-1",
        skill: "listening",
        module: "academic",
        title_vi: "Cambridge 20 Listening Test 1",
        title_en: "Cambridge 20 Listening Test 1",
        description_vi: "Đề luyện nghe Cambridge 20",
        description_en: "Cambridge 20 Listening",
        duration_minutes: 30,
        difficulty: "band_6_7",
        questionCount: 40,
        created_at: "2026-01-01T00:00:00Z",
        is_published: true,
        sections: [
          {
            id: "s1",
            title: "Part 1 — Restaurant",
            questions: [
              {
                id: "q1",
                number: 1,
                type: "note_completion",
                prompt: "Address: {{1}} Road. Cost per person: £{{2}}.",
                correctAnswers: [],
                explanation_vi: "",
                explanation_en: "",
              },
            ],
          },
          { id: "s2", title: "Part 2", questions: [] },
          { id: "s3", title: "Part 3", questions: [] },
          { id: "s4", title: "Part 4", questions: [] },
        ],
      };

      const html = renderToStaticMarkup(
        createElement(ExamSeoLandingGate, {
          skill: "listening",
          slug: listeningTest.slug,
          titleVi: listeningTest.title_vi,
          titleEn: listeningTest.title_en,
          descriptionVi: listeningTest.description_vi,
          descriptionEn: listeningTest.description_en,
          module: "academic",
          durationMinutes: 30,
          questionCount: 40,
          pathname: "/tests/cambridge-20-listening-1",
          loginHref: "/auth?next=%2Ftests%2Fcambridge-20-listening-1",
          isEn: false,
          objectiveTest: listeningTest,
        })
      );

      expect(html).not.toContain("{{1}}");
      expect(html).not.toContain("{{2}}");
      expect(html).toContain("______");
      // 4 Listening parts use balanced 2x2 grid on desktop instead of 3+1 orphan
      expect(html).toContain("md:grid-cols-2");
    });

    it("formats leading reading paragraph letters and capitalizes speaking topic headings", () => {
      const readingTest: IeltsTest = {
        id: "t-read-1",
        slug: "cambridge-20-reading-1",
        skill: "reading",
        module: "academic",
        title_vi: "Cambridge 20 Reading Test 1",
        title_en: "Cambridge 20 Reading Test 1",
        description_vi: "Đề đọc",
        description_en: "Reading",
        duration_minutes: 60,
        difficulty: "band_6_7",
        questionCount: 40,
        created_at: "2026-01-01T00:00:00Z",
        is_published: true,
        sections: [
          {
            id: "p1",
            title: "Passage 1",
            passage: "A Humans have always searched for patterns in nature.",
            questions: [],
          },
        ],
      };

      const readingHtml = renderToStaticMarkup(
        createElement(ExamSeoLandingGate, {
          skill: "reading",
          slug: readingTest.slug,
          titleVi: readingTest.title_vi,
          titleEn: readingTest.title_en,
          descriptionVi: readingTest.description_vi,
          descriptionEn: readingTest.description_en,
          module: "academic",
          durationMinutes: 60,
          questionCount: 40,
          pathname: "/tests/cambridge-20-reading-1",
          loginHref: "/auth?next=%2Ftests%2Fcambridge-20-reading-1",
          isEn: false,
          objectiveTest: readingTest,
        })
      );
      expect(readingHtml).toContain("[A] Humans have always searched");

      const speakingTest: SpeakingTest = {
        slug: "cambridge-20-speaking-1",
        title: "Cambridge 20 Speaking Test 1",
        source: "Cambridge Academic",
        status: "published",
        parts: [
          {
            partNumber: 1,
            title: "Part 1",
            topic: "daily habits and home",
            announcement: "Answer questions 1-4",
            questions: [
              {
                questionNumber: 1,
                partNumber: 1,
                questionType: "part_one",
                promptParagraphs: ["Do you like cooking?"],
                minRecordingSeconds: 3,
                maxRecordingSeconds: 45,
                samples: [],
              },
            ],
          },
          {
            partNumber: 2,
            title: "Part 2",
            topic: "memorable travel",
            announcement: "Speak for 1-2 minutes",
            questions: [],
          },
          {
            partNumber: 3,
            title: "Part 3",
            topic: "tourism and culture",
            announcement: "Discussion",
            questions: [],
          },
        ],
      };

      const speakingHtml = renderToStaticMarkup(
        createElement(ExamSeoLandingGate, {
          skill: "speaking",
          slug: speakingTest.slug,
          titleVi: speakingTest.title,
          titleEn: speakingTest.title,
          descriptionVi: "Đề nói",
          descriptionEn: "Speaking",
          module: "academic",
          durationMinutes: 14,
          questionCount: 12,
          pathname: "/speaking/cambridge-20-speaking-1",
          loginHref: "/auth?next=%2Fspeaking%2Fcambridge-20-speaking-1",
          isEn: false,
          speakingTest,
        })
      );
      expect(speakingHtml).toContain("Daily habits and home");
      expect(speakingHtml).toContain("Memorable travel");
      expect(speakingHtml).toContain("Tourism and culture");
      expect(speakingHtml).not.toContain(">daily habits and home<");
    });
  });

  describe("4. ListeningPlayer practice controls & review transcript dedup", () => {
    const sampleSection: TestSection = {
      id: "sec-1",
      title: "Part 1",
      audioUrl: "https://example.com/audio.mp3",
      audioDuration: 180,
      transcript: [
        { id: "c1", speaker: "Woman", text: "Hello there", startTime: 0, endTime: 3 },
      ],
      questions: [],
    };

    it("renders -5s/+5s quick seek in practice mode and hides duplicate transcript when hideTranscript is true", () => {
      const practiceHtml = renderToStaticMarkup(
        createElement(ListeningPlayer, {
          section: sampleSection,
          exam: false,
          autoplay: false,
          initialTime: 0,
          hideTranscript: false,
          onEnded: () => {},
          onProgress: () => {},
        })
      );
      expect(practiceHtml).toContain("-5s");
      expect(practiceHtml).toContain("+5s");
      expect(practiceHtml).toContain("<details");

      const reviewHtml = renderToStaticMarkup(
        createElement(ListeningPlayer, {
          section: sampleSection,
          exam: false,
          autoplay: false,
          initialTime: 0,
          hideTranscript: true,
          onEnded: () => {},
          onProgress: () => {},
        })
      );
      expect(reviewHtml).not.toContain("<details");
    });

    it("renders -5s/+5s quick seek and playback speed in full exam mode while keeping transcript hidden", () => {
      const examHtml = renderToStaticMarkup(
        createElement(ListeningPlayer, {
          section: sampleSection,
          exam: true,
          autoplay: false,
          initialTime: 0,
          hideTranscript: false,
          onEnded: () => {},
          onProgress: () => {},
        })
      );
      expect(examHtml).toContain("-5s");
      expect(examHtml).toContain("+5s");
      expect(examHtml).toContain('aria-label="Tốc độ phát"');
      expect(examHtml).toContain("1.25×");
      expect(examHtml).not.toContain("<details");
    });
  });
});
