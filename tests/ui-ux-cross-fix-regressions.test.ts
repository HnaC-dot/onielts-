import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_THEME_CONFIG,
  buildThemeCssVariables,
} from "@/lib/appearance-shared";
import { computeContrastRatio } from "@/lib/heading-typography";
import { BandScorePanel } from "@/components/writing/BandScorePanel";
import { SpeakingBandScoreCard } from "@/components/speaking/SpeakingBandScoreCard";
import { SpeakingBottomPalette } from "@/components/speaking/SpeakingBottomPalette";
import type { TaskGradingResult } from "@/lib/writing.types";
import type { SpeakingQuestionGradingResult } from "@/lib/speaking.types";

const ROOT = process.cwd();
const readSrc = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

describe("UI/UX Cross-Fix Regression Suite (P0, P1, P2/P3, R01–R06)", () => {
  it("P0-01: Reading first tap does not mount Retake on focus alone and reserves toolbar height", () => {
    const src = readSrc("src/components/test-engine-client.tsx");
    // Focusing a question must NOT trigger hasUnsavedWork
    expect(src).not.toMatch(/hasUnsavedWork\s*=[\s\S]{0,250}questionId\s*!==\s*""/);
    // Retake button stays mounted and disabled instead of conditionally inserting a new row
    expect(src).toContain("disabled={isFocusLocked || !hasUnsavedWork}");
  });

  it("P0-02: Speaking preserves pending audio per question, revokes ObjectURLs, and guards active recording", () => {
    const workspace = readSrc("src/components/speaking/SpeakingTestWorkspace.tsx");
    const recorder = readSrc("src/components/speaking/AudioRecorderUploader.tsx");
    expect(workspace).toContain("pendingAudioByQ");
    expect(workspace).toContain("speaking-recording-guard-title");
    expect(workspace).toContain("stopAndSave");
    expect(workspace).toContain("stopAndDiscard");
    expect(recorder).toContain("URL.revokeObjectURL");
    expect(recorder).toContain("unmountedRef.current");

    // Bottom palette renders pending indicator for unsubmitted questions
    const html = renderToStaticMarkup(
      React.createElement(SpeakingBottomPalette, {
        parts: [
          {
            partNumber: 1,
            title: "Part 1",
            announcement: "Answer questions 1-2",
            questions: [
              {
                questionNumber: 1,
                partNumber: 1,
                questionType: "part_one",
                promptParagraphs: ["Q1"],
                minRecordingSeconds: 3,
                maxRecordingSeconds: 45,
                samples: [],
              },
              {
                questionNumber: 2,
                partNumber: 1,
                questionType: "part_one",
                promptParagraphs: ["Q2"],
                minRecordingSeconds: 3,
                maxRecordingSeconds: 45,
                samples: [],
              },
            ],
          },
        ],
        activeQuestionNumber: 2,
        activePartNumber: 1,
        gradedQuestionNumbers: new Set<number>(),
        pendingQuestionNumbers: new Set<number>([1]),
        onSelectQuestion: () => {},
        onSelectPart: () => {},
      })
    );
    expect(html).toContain('title="Part 1 · Question 1 (Có bản ghi chưa gửi)"');
    expect(html).toContain("bg-amber-500");
  });

  it("P0-03 & #11 & #30: Dictation does not hijack Tab, clamps speed popover, and localizes VI controls", () => {
    const src = readSrc("src/components/dictation/youtube-dictation-player.tsx");
    expect(src).not.toContain('e.key === "Tab"');
    expect(src).not.toContain("e.key === 'Tab'");
    expect(src).toContain("Alt+R");
    expect(src).toContain("settingsShiftX");
    expect(src).toContain("max-w-[calc(100vw-1.5rem)]");
    expect(src).toContain("Nghe lại");
    expect(src).toContain("+ Ghi chú");
  });

  it("#04: Writing Task 1 lightbox zoom expands image past container width cleanly", () => {
    const src = readSrc("src/components/writing/QuestionPanel.tsx");
    expect(src).toContain("maxWidth: 'none'");
    expect(src).toContain("shrink-0");
    expect(src).toContain("useDialogA11y");
  });

  it("#05 & #21: QuestionGroupRenderer scales fontSize (sm/base/lg) and uses container queries for narrow tables", () => {
    const renderer = readSrc("src/components/exam/question-group-renderer.tsx");
    const engine = readSrc("src/components/test-engine-client.tsx");
    expect(engine).toContain("fontSize={fontSize}");
    expect(renderer).toContain("fontSize?:");
    expect(renderer).toContain("@container/qgroup");
    expect(renderer).toContain("@[740px]/qgroup:");
    expect(renderer).toContain("scrollIntoView");
  });

  it("#06: Reading restore dialog focuses safe Continue CTA and persists mobilePane", () => {
    const engine = readSrc("src/components/test-engine-client.tsx");
    const session = readSrc("src/lib/exam-session.ts");
    expect(engine).toContain("dialogPrimaryBtnRef");
    expect(engine).toContain("mobilePane");
    expect(session).toContain('mobilePane?: "passage" | "questions"');
  });

  it("#12, #13, #23: Site header search cancels stale requests, renders backdrop outside header, scrolls active item, and closes menu on navigation", () => {
    const src = readSrc("src/components/site-header.tsx");
    expect(src).toContain("AbortController");
    expect(src).toContain("resolvedSearchQuery");
    expect(src).toContain("scrollIntoView");
    expect(src).toContain("useDialogA11y");
    // Search modal must be rendered outside <header> so backdrop-blur doesn't clip fixed inset-0
    const headerCloseIdx = src.indexOf("</header>");
    const searchDialogIdx = src.indexOf('role="dialog"');
    expect(headerCloseIdx).toBeGreaterThan(-1);
    expect(searchDialogIdx).toBeGreaterThan(headerCloseIdx);
  });

  it("#14 & #15: Reading Part 1 links include part=1 and /demo redirects to /demo/writing", () => {
    const catalog = readSrc("src/components/exam/objective-test-catalog.tsx");
    const testsPage = readSrc("src/app/tests/page.tsx");
    const slugPage = readSrc("src/app/tests/[slug]/page.tsx");
    const nextConfig = readSrc("next.config.ts");
    expect(catalog).toContain("&part=1");
    expect(testsPage).toContain("&part=1");
    expect(slugPage).toContain('!query.part || query.part === "1"');
    expect(nextConfig).toContain('source: "/demo"');
    expect(nextConfig).toContain('destination: "/demo/writing"');
  });

  it("#16 & R03: /dictation forwards mode=shadowing, /luyen-nghe supports tab=shadowing & empty state, and Shadowing cleans up microphone tracks", () => {
    const dictationPage = readSrc("src/app/dictation/page.tsx");
    const luyenNghe = readSrc("src/app/luyen-nghe/page.tsx");
    const dictationClient = readSrc("src/components/dictation-client.tsx");
    expect(dictationPage).toContain('params.mode === "shadowing"');
    expect(luyenNghe).toContain('activeTab === "shadowing"');
    expect(dictationClient).toContain("stopShadowRecording");
    expect(dictationClient).toContain("startingMicRef");
    expect(dictationClient).toContain("micError");
  });

  it("#17, #18 & R01: Flashcards shows inline modalError, Writing guards guest timeout submit and preserves practicePart on reset", () => {
    const flashcards = readSrc("src/components/flashcards-client.tsx");
    const writing = readSrc("src/components/writing/WritingTestWorkspace.tsx");
    expect(flashcards).toContain("modalError");
    expect(flashcards).toContain('role="alert"');
    expect(writing).toContain("if (!isAuthenticated)");
    expect(writing).toContain("setActivePart(practicePart ?? initialPart)");
  });

  it("#19: Root layout reserves min viewport height above footer and exempts exam rooms", () => {
    const layout = readSrc("src/app/layout.tsx");
    const globals = readSrc("src/app/globals.css");
    expect(layout).toContain("min-h-[calc(100svh-4rem)]");
    expect(globals).toContain('body:has([data-exam-room="true"]) main');
  });

  it("#25 & #31: Default primary color passes WCAG AA >= 4.5:1 against white, migrates legacy #059669, and Home H1 has single typography source", () => {
    expect(DEFAULT_THEME_CONFIG.primaryColor).toBe("#047857");
    expect(computeContrastRatio("#ffffff", DEFAULT_THEME_CONFIG.primaryColor)).toBeGreaterThanOrEqual(4.5);

    const legacyCss = buildThemeCssVariables({
      ...DEFAULT_THEME_CONFIG,
      primaryColor: "#059669",
    });
    expect(legacyCss).toContain("--primary: #047857;");
    expect(legacyCss).not.toContain(".bg-emerald-600 {");

    const button = readSrc("src/components/ui/button.tsx");
    expect(button).toContain("bg-primary text-primary-foreground shadow-sm hover:bg-primary-hover");

    const homePage = readSrc("src/app/page.tsx");
    expect(homePage).not.toContain("sm:leading-[1.12]");
  });

  it("#27: GuestPartLoginModal has skill-neutral fallback copy (no hardcoded Reading Part 4)", () => {
    const modal = readSrc("src/components/exam/guest-part-login-modal.tsx");
    expect(modal).not.toContain("Part 2, 3, 4");
  });

  it("#28: Pomodoro collapsed badge displays active remainingSec rather than hardcoded 25:00", () => {
    const widget = readSrc("src/components/study-with-me-widget.tsx");
    expect(widget).not.toContain('"25:00"');
    expect(widget).toContain("formatClock(pomodoro.remainingSec)");
  });

  it("#29: Listening and Speaking tablists do not wrap non-tab links or labels", () => {
    const engine = readSrc("src/components/test-engine-client.tsx");
    const speaking = readSrc("src/components/speaking/SpeakingTestWorkspace.tsx");
    expect(speaking).not.toMatch(/role="tablist"[\s\S]{0,120}Chế độ:/);
    expect(engine).toContain('outside role="tablist" for strict ARIA semantics');
  });

  it("R02: Daily Exam anchors deadline without pausing on dialogs and guards initialReviewAttempt from hydration overwrite", () => {
    const engine = readSrc("src/components/test-engine-client.tsx");
    const dailyPage = readSrc("src/app/daily-exam/page.tsx");
    expect(engine).toContain("dailyDeadlineMsRef");
    expect(engine).toContain("if (!isDaily && dialog) return;");
    expect(dailyPage).toContain("Math.max(0, totalDuration - elapsedSec)");
  });

  it("R04: Mentor and Conversations filter error turns and cap outgoing history safely", () => {
    const mentorPage = readSrc("src/app/mentor/page.tsx");
    const mentorRoute = readSrc("src/app/api/mentor/chat/route.ts");
    const convClient = readSrc("src/components/conversations-client.tsx");
    expect(mentorPage).toContain("errorMsg");
    expect(mentorPage).toContain("messages.slice(-6)");
    expect(mentorRoute).toContain(".transform((items) => items.slice(-6))");
    expect(convClient).toContain("messages.slice(-6)");
  });

  it("R06: Writing BandScorePanel & SpeakingBandScoreCard use container queries, wrapping labels, and Markdown rendering", () => {
    const sampleWriting: TaskGradingResult = {
      partNumber: 2,
      overallBand: 7.5,
      summaryMetrics: {
        vocabularyComplexity: "C1",
        grammarMistakes: 2,
        vocabularyRepetition: "low",
      },
      criteria: {
        taskResponse: {
          score: 7.5,
          comment: "Addresses **both views** with clear position.",
          strengths: ["Clear thesis with **strong examples**."],
          improvements: ["Avoid repeating `however`."],
        },
        coherenceCohesion: { score: 7.5, comment: "Logical progression." },
        lexicalResource: { score: 7.5, comment: "Precise academic lexis." },
        grammaticalRangeAccuracy: {
          score: 7.0,
          comment: "Complex structures used accurately.",
        },
      },
      inlineIssues: [],
      samples: [],
    };

    const writingChild = React.createElement(BandScorePanel, {
      partNumber: 2,
      taskResult: sampleWriting,
      overallTestBand: 7.5,
      submittedEssay: "Sample IELTS essay text with enough words to evaluate cleanly.",
      activeRevisionMode: null,
      revisionData: null,
      loadingRevisionMode: null,
      onRequestRevision: () => {},
      onCloseRevision: () => {},
      onExportDocx: () => {},
    });
    const intlProps = {
      locale: "vi",
      messages: {},
    } as React.ComponentProps<typeof NextIntlClientProvider>;
    const writingHtml = renderToStaticMarkup(
      React.createElement(NextIntlClientProvider, intlProps, writingChild)
    );
    expect(writingHtml).toContain("@container/rubric");
    expect(writingHtml).toContain("@[460px]/rubric:grid-cols-2");
    expect(writingHtml).toContain('title="Grammatical Range &amp; Accuracy (GRA)"');
    expect(writingHtml).not.toContain('truncate text-xs font-bold');

    const sampleSpeaking: SpeakingQuestionGradingResult = {
      questionNumber: 1,
      overallBand: 7.0,
      wordCount: 45,
      speakingTimeSeconds: 28,
      summaryMetrics: {
        vocabularyComplexity: "B2–C1",
        vocabularyRepetition: "low",
      },
      criteria: {
        fluencyCoherence: { score: 7.0, comment: "Natural pace with **minor pauses**." },
        lexicalResource: { score: 7.0, comment: "Idiomatic phrasing." },
        grammaticalRangeAccuracy: { score: 7.0, comment: "Good mix of tenses." },
        pronunciation: { score: 7.0, comment: "Clear stress patterns." },
        taskResponse: { score: 7.0, comment: "On topic." },
      },
      pronunciation: {
        accuracyPercent: 86,
        actualTranscriptWords: [],
        polishedTranscript: "Sample speaking answer.",
      },
      samples: [],
    };

    const speakingChild = React.createElement(SpeakingBandScoreCard, {
      result: sampleSpeaking,
      onExportDocx: () => {},
    });
    const speakingHtml = renderToStaticMarkup(
      React.createElement(NextIntlClientProvider, intlProps, speakingChild)
    );
    expect(speakingHtml).toContain("@container/rubric");
    expect(speakingHtml).toContain("@[460px]/rubric:grid-cols-2");
    expect(speakingHtml).toContain('title="Grammatical Range &amp; Accuracy (GRA)"');
    expect(speakingHtml).not.toContain('truncate text-xs font-bold');
  });

  it("places StudyWithMeWidget bottom-left and HomeMascot bottom-right so they never overlap", () => {
    const swm = readSrc("src/components/study-with-me-widget.tsx");
    const mascot = readSrc("src/components/home-mascot.tsx");
    expect(swm).toContain("left-3 sm:left-4");
    expect(swm).not.toMatch(/positionClass\s*=\s*liftBottom[\s\S]{0,160}right-3/);
    expect(mascot).toContain("fixed right-2");
    expect(mascot).toContain("sm:right-4");
  });
});
