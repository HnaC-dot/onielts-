import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { normalizeInstructionSpacing } from "@/lib/reading-display";
import {
  endsWithDanglingWord,
  mergeTranscriptCues,
  repairCaptionProperNouns,
  repairDanglingDictationCues,
} from "@/lib/youtube-dictation";
import { formatExamClockDisplay } from "@/lib/exam-clock";
import { ExplanationDrawer } from "@/components/exam/explanation-drawer";
import { ListeningPlayer } from "@/components/exam/listening-player";
import { ListeningReviewTranscript } from "@/components/exam/listening-review-transcript";
import { TopBar as WritingTopBar } from "@/components/writing/TopBar";
import { SpeakingTopBar } from "@/components/speaking/SpeakingTopBar";
import {
  BlogCover,
  isGenericBlogCover,
  resolveBlogCoverTheme,
} from "@/components/blog-cover";
import type { QuestionGradeDetail } from "@/lib/test-grader";
import type { ListeningCue } from "@/lib/types";

function readSource(relativePath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relativePath), "utf-8");
}

describe("Sprint 3 QA fixes (BUG-18..BUG-22 & UX-1..UX-5)", () => {
  describe("BUG-18: Test catalog card badges & duration alignment", () => {
    it("keeps duration pinned on the right without wrapping under badges", () => {
      const catalogSrc = readSource("src/components/exam/objective-test-catalog.tsx");
      const testsPageSrc = readSource("src/app/tests/page.tsx");

      expect(catalogSrc).toContain('className="flex items-start justify-between gap-2"');
      expect(catalogSrc).toContain('className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5"');
      expect(catalogSrc).toContain("shrink-0 items-center gap-1 whitespace-nowrap");

      expect(testsPageSrc).toContain('className="flex items-start justify-between gap-2"');
      expect(testsPageSrc).toContain("shrink-0 items-center gap-1 whitespace-nowrap");
    });
  });

  describe("BUG-19: Spacing in SpeakingTopBar badge and exam instructions", () => {
    it("renders SpeakingTopBar graded badge with explicit flex gap and separate spans", () => {
      const html = renderToStaticMarkup(
        createElement(SpeakingTopBar, {
          title: "Cambridge IELTS 20 Speaking Test 1",
          source: "Cambridge Academic",
          elapsedSeconds: 0,
          isPaused: false,
          averageBand: null,
          gradedCount: 0,
          totalQuestions: 11,
          focusMode: false,
          onTogglePause: () => {},
          onToggleFocusMode: () => {},
          onExportPdf: () => {},
        })
      );

      expect(html).toContain("gap-1");
      expect(html).toContain("<span>0/11</span>");
      expect(html).toContain("câu đã chấm");
    });

    it("normalizes missing spaces after punctuation in exam instructions without breaking abbreviations or decimals", () => {
      expect(
        normalizeInstructionSpacing(
          "Which paragraph contains the following information?Write the correct letter, A–G."
        )
      ).toBe(
        "Which paragraph contains the following information? Write the correct letter, A–G."
      );
      expect(
        normalizeInstructionSpacing(
          "Complete the notes below.Choose ONE WORD ONLY from the passage."
        )
      ).toBe("Complete the notes below. Choose ONE WORD ONLY from the passage.");
      expect(
        normalizeInstructionSpacing(
          "Write NO MORE THAN TWO WORDS.Write your answers in boxes 1–5.NB You may use any letter."
        )
      ).toBe(
        "Write NO MORE THAN TWO WORDS. Write your answers in boxes 1–5. NB You may use any letter."
      );

      // Must not alter abbreviations, decimals, domains, or query strings
      expect(normalizeInstructionSpacing("U.S. economy grew 3.5% on onielts.vn")).toBe(
        "U.S. economy grew 3.5% on onielts.vn"
      );
      expect(normalizeInstructionSpacing("N.B. You may use any letter.")).toBe(
        "N.B. You may use any letter."
      );
      expect(normalizeInstructionSpacing("Ph.D. candidates visit /tests?mode=part")).toBe(
        "Ph.D. candidates visit /tests?mode=part"
      );
    });
  });

  describe("BUG-20: Dictation dangling-word merge and context-aware proper-noun repair", () => {
    it("detects dangling trailing articles/prepositions/conjunctions", () => {
      expect(endsWithDanglingWord("Today Evie decided to buy a")).toBe(true);
      expect(endsWithDanglingWord("She walked into the")).toBe(true);
      expect(endsWithDanglingWord("She walked into the store.")).toBe(false);
      expect(endsWithDanglingWord("She paused,")).toBe(false);
    });

    it("prevents mergeTranscriptCues from splitting right after a dangling article", () => {
      const raw = [
        { start: 0, duration: 10.5, text: "Today Eevee decided to walk into town and buy a" },
        { start: 10.5, duration: 2.2, text: "new umbrella before the storm started." },
        { start: 15.0, duration: 4.5, text: "The sky turned dark very quickly." },
      ];
      const merged = mergeTranscriptCues(raw, {
        contextText: "A Stormy Day — Evie's story",
      });

      expect(merged).toHaveLength(2);
      expect(merged[0].text).toBe(
        "Today Evie decided to walk into town and buy a new umbrella before the storm started."
      );
      expect(merged[1].text).toBe("The sky turned dark very quickly.");
    });

    it("repairs pre-split video cues, aligns Vietnamese translations, and only fixes Eevee->Evie when context confirms Evie", () => {
      const cues = [
        { index: 0, start: 0, end: 5, duration: 5, text: "Eevee went out to buy a" },
        { index: 1, start: 5.1, end: 9, duration: 3.9, text: "new raincoat before the rain." },
        { index: 2, start: 10, end: 14, duration: 4, text: "Then she ran home." },
      ];
      const translations = {
        0: "Evie ra ngoài để mua một",
        1: "chiếc áo mưa mới trước cơn mưa.",
        2: "Sau đó cô ấy chạy về nhà.",
      };

      const repaired = repairDanglingDictationCues(cues, translations, "A Stormy Day with Evie");
      expect(repaired.cues).toHaveLength(2);
      expect(repaired.cues[0].text).toBe("Evie went out to buy a new raincoat before the rain.");
      expect(repaired.cues[0].start).toBe(0);
      expect(repaired.cues[0].end).toBe(9);
      expect(repaired.translations[0]).toBe(
        "Evie ra ngoài để mua một chiếc áo mưa mới trước cơn mưa."
      );
      expect(repaired.translations[1]).toBe("Sau đó cô ấy chạy về nhà.");

      // Unrelated context must NOT touch Eevee
      expect(repairCaptionProperNouns("Eevee evolved into Vaporeon.", "Pokemon Guide")).toBe(
        "Eevee evolved into Vaporeon."
      );
    });
  });

  describe("BUG-21: Mascot invite positioning & mobile header truncation", () => {
    it("places mascot invite above Onie with dismiss button and scroll auto-dismiss", () => {
      const mascotSrc = readSource("src/components/home-mascot.tsx");
      expect(mascotSrc).toContain("bottom-full mb-2");
      expect(mascotSrc).toContain("dismissOnScroll");
      expect(mascotSrc).toContain('aria-label={en ? "Dismiss tip" : "Đóng gợi ý"}');
    });

    it("keeps brand logo untruncated on mobile and gives exam TopBar full-width title row below sm", () => {
      const brandSrc = readSource("src/components/brand-logo.tsx");
      const headerSrc = readSource("src/components/site-header.tsx");
      const writingTopBarSrc = readSource("src/components/writing/TopBar.tsx");
      const speakingTopBarSrc = readSource("src/components/speaking/SpeakingTopBar.tsx");

      expect(brandSrc).toContain("whitespace-nowrap");
      expect(headerSrc).toContain("hidden h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 sm:inline-flex");
      expect(writingTopBarSrc).toContain("max-sm:basis-full");
      expect(speakingTopBarSrc).toContain("max-sm:basis-full");
    });
  });

  describe("BUG-22: Permissions-Policy header", () => {
    it("removes deprecated interest-cohort=() directive from next.config.ts", () => {
      const configSrc = readSource("next.config.ts");
      expect(configSrc).not.toContain("interest-cohort");
      expect(configSrc).toContain('value: "camera=(), geolocation=(), microphone=(self)"');
    });
  });

  describe("UX-1: In-place VI | EN explanation toggle", () => {
    const baseDetail: QuestionGradeDetail = {
      questionId: "q1",
      number: 1,
      type: "tfng",
      userAnswer: "TRUE",
      acceptedAnswers: ["FALSE"],
      isCorrect: false,
      explanation_vi: "Bài đọc nói điều ngược lại.",
      explanation_en: "The passage states the opposite.",
    };

    it("renders VI | EN toggle buttons in ExplanationDrawer when both languages exist", () => {
      const html = renderToStaticMarkup(
        createElement(ExplanationDrawer, {
          detail: baseDetail,
          allDetails: [baseDetail],
          isEn: false,
          onClose: () => {},
          onSelectDetail: () => {},
        })
      );

      expect(html).toContain('aria-label="Ngôn ngữ giải thích"');
      expect(html).toContain(">VI<");
      expect(html).toContain(">EN<");
      expect(html).toContain("Bài đọc nói điều ngược lại.");
    });

    it("omits the VI | EN toggle when only one explanation language exists", () => {
      const viOnly: QuestionGradeDetail = { ...baseDetail, explanation_en: "" };
      const html = renderToStaticMarkup(
        createElement(ExplanationDrawer, {
          detail: viOnly,
          allDetails: [viOnly],
          isEn: false,
          onClose: () => {},
          onSelectDetail: () => {},
        })
      );

      expect(html).not.toContain('aria-label="Ngôn ngữ giải thích"');
    });
  });

  describe("UX-2: Progress dashboard TB vs Latest labels", () => {
    it("labels estimated skill band as average and shows Latest Band alongside raw score", () => {
      const progressSrc = readSource("src/components/progress-dashboard-client.tsx");
      expect(progressSrc).toContain('"TB 5 bài gần nhất"');
      expect(progressSrc).toContain('"Avg (last 5)"');
      expect(progressSrc).toContain(
        'Band ${summary.latestScores.reading.band.toFixed(1)} (${summary.latestScores.reading.rawScore}/${summary.latestScores.reading.maxScore}'
      );
      expect(progressSrc).toContain(
        'Band ${summary.latestScores.listening.band.toFixed(1)} (${summary.latestScores.listening.rawScore}/${summary.latestScores.listening.maxScore}'
      );
    });
  });

  describe("UX-3: Writing & Speaking countdown / count-up clock", () => {
    it("formats countdown, low-time warning, overtime, and count-up accurately", () => {
      expect(formatExamClockDisplay(0, 3600, "countdown")).toEqual({
        formatted: "01:00:00",
        isLowTime: false,
        isOverTime: false,
      });
      expect(formatExamClockDisplay(60, 3600, "countdown")).toEqual({
        formatted: "59:00",
        isLowTime: false,
        isOverTime: false,
      });
      expect(formatExamClockDisplay(3400, 3600, "countdown", 300)).toEqual({
        formatted: "03:20",
        isLowTime: true,
        isOverTime: false,
      });
      expect(formatExamClockDisplay(3675, 3600, "countdown")).toEqual({
        formatted: "+01:15",
        isLowTime: false,
        isOverTime: true,
      });
      expect(formatExamClockDisplay(125, 3600, "countup")).toEqual({
        formatted: "02:05",
        isLowTime: false,
        isOverTime: false,
      });
    });

    it("defaults Writing TopBar and SpeakingTopBar to countdown with click-to-toggle button", () => {
      const writingHtml = renderToStaticMarkup(
        createElement(WritingTopBar, {
          title: "Cambridge IELTS 21 Academic Writing Test 4",
          source: "Cambridge Academic",
          module: "academic",
          elapsedSeconds: 60,
          durationMinutes: 60,
          isPaused: false,
          isSubmitted: false,
          overallBand: null,
          focusMode: false,
          onTogglePause: () => {},
          onToggleFocusMode: () => {},
          onExportPdf: () => {},
        })
      );
      expect(writingHtml).toContain("59:00");
      expect(writingHtml).toContain("Đang đếm ngược");

      const speakingHtml = renderToStaticMarkup(
        createElement(SpeakingTopBar, {
          title: "Cambridge IELTS 20 Speaking Test 1",
          source: "Cambridge Academic",
          elapsedSeconds: 0,
          isPaused: false,
          averageBand: null,
          gradedCount: 0,
          totalQuestions: 11,
          focusMode: false,
          onTogglePause: () => {},
          onToggleFocusMode: () => {},
          onExportPdf: () => {},
        })
      );
      expect(speakingHtml).toContain("14:00");
      expect(speakingHtml).toContain("Đang đếm ngược");
    });
  });

  describe("UX-4: Listening inline ▶ buttons & full-test practice controls toggle", () => {
    it("renders an explicit Play button on inline monologue transcript cues", () => {
      const monologueCues: ListeningCue[] = [
        { id: "c1", speaker: "Lecturer", text: "Good morning everyone.", startTime: 0, endTime: 4 },
        { id: "c2", speaker: "Lecturer", text: "Today we examine coral reefs.", startTime: 4, endTime: 9 },
      ];

      const html = renderToStaticMarkup(
        createElement(ListeningReviewTranscript, {
          cues: monologueCues,
          details: [],
          playerRef: { current: null },
          focusMode: false,
          isEn: false,
          onListen: () => {},
        })
      );

      expect(html).toContain('aria-label="Nghe đoạn này"');
      expect(html).toContain("Good morning everyone.");
      expect(html).toContain("Today we examine coral reefs.");
    });

    it("always renders -5s/+5s seek and playback speed directly in Listening Full Test mode without hiding transcript protection", () => {
      const engineSrc = readSource("src/components/test-engine-client.tsx");
      expect(engineSrc).toContain("exam={listeningExam}");
      expect(engineSrc).not.toContain("listeningPracticeControls");

      const html = renderToStaticMarkup(
        createElement(ListeningPlayer, {
          section: {
            id: "part-4",
            title: "Part 4",
            audioUrl: "https://example.com/part4.mp3",
            audioDuration: 436,
            transcript: [
              { id: "c1", speaker: "Lecturer", text: "Good morning everyone.", startTime: 0, endTime: 4 },
            ],
            questions: [],
          },
          exam: true,
          autoplay: false,
          initialTime: 0,
          isEn: false,
          onEnded: () => {},
          onProgress: () => {},
        })
      );

      expect(html).toContain("-5s");
      expect(html).toContain("+5s");
      expect(html).toContain('aria-label="Lùi 5 giây"');
      expect(html).toContain('aria-label="Tua tới 5 giây"');
      expect(html).toContain('aria-label="Tốc độ phát"');
      expect(html).not.toContain("<details");
    });
  });

  describe("UX-5: Category-distinct Blog cover visuals with Onie branding", () => {
    it("detects generic /og-default.png covers and resolves distinct themes by category", () => {
      expect(isGenericBlogCover(null)).toBe(true);
      expect(isGenericBlogCover("")).toBe(true);
      expect(isGenericBlogCover("/og-default.png")).toBe(true);
      expect(isGenericBlogCover("https://onielts.vn/og-default.png?v=2")).toBe(true);
      expect(isGenericBlogCover("/uploads/blog/reading-guide.webp")).toBe(false);

      expect(resolveBlogCoverTheme("Reading").key).toBe("reading");
      expect(resolveBlogCoverTheme("Listening").key).toBe("listening");
      expect(resolveBlogCoverTheme("Writing").key).toBe("writing");
      expect(resolveBlogCoverTheme("Speaking").key).toBe("speaking");
      expect(resolveBlogCoverTheme("Từ vựng").key).toBe("vocabulary");
      expect(resolveBlogCoverTheme("Lộ trình học").key).toBe("guide");
    });

    it("renders Onie editorial banner instead of generic /og-default.png and preserves custom covers", () => {
      const fallbackHtml = renderToStaticMarkup(
        createElement(BlogCover, {
          coverImageUrl: "/og-default.png",
          alt: "Mẹo IELTS Listening",
          title: "Cách nghe IELTS Listening không bỏ sót đáp án",
          category: "Listening",
          slug: "meo-ielts-listening",
          isEn: false,
        })
      );
      expect(fallbackHtml).toContain('data-blog-cover-theme="listening"');
      expect(fallbackHtml).toContain("Ôn IELTS · Onie");
      expect(fallbackHtml).not.toContain("/og-default.png");

      const customHtml = renderToStaticMarkup(
        createElement(BlogCover, {
          coverImageUrl: "https://cdn.example.com/custom-cover.webp",
          alt: "Custom cover",
          title: "Custom article",
          category: "Writing",
        })
      );
      expect(customHtml).toContain('<img src="https://cdn.example.com/custom-cover.webp"');
    });
  });
});
