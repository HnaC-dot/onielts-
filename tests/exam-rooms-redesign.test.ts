import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  EXAM_SKILL_THEMES,
  ExamSkillBadge,
  examRoomClassName,
} from "@/components/exam/exam-chrome";
import { ExamBottomNavigator } from "@/components/exam/exam-bottom-navigator";
import { TopBar as WritingTopBar } from "@/components/writing/TopBar";
import { SpeakingTopBar } from "@/components/speaking/SpeakingTopBar";
import { SpeakingBottomPalette } from "@/components/speaking/SpeakingBottomPalette";
import type { TestQuestion } from "@/lib/types";

const ROOT = process.cwd();
const readSrc = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

describe("Exam Rooms Redesign — Shared Chrome, Skill Identity & Agent 14 Guardrails", () => {
  it("renders distinct skill badges and room classes for Reading, Listening, Writing, and Speaking", () => {
    for (const skill of ["reading", "listening", "writing", "speaking"] as const) {
      const html = renderToStaticMarkup(React.createElement(ExamSkillBadge, { skill }));
      expect(html).toContain(`data-exam-skill-badge="${skill}"`);
      expect(html).toContain(EXAM_SKILL_THEMES[skill].upper);
      expect(examRoomClassName(skill).length).toBeGreaterThan(0);
    }
    expect(EXAM_SKILL_THEMES.reading.badgeCls).toContain("emerald");
    expect(EXAM_SKILL_THEMES.listening.badgeCls).toContain("sky");
    expect(EXAM_SKILL_THEMES.writing.badgeCls).toContain("amber");
    expect(EXAM_SKILL_THEMES.speaking.badgeCls).toContain("rose");
  });

  it("prevents Writing Focus Mode 820px Academic/clock overlap via overflow-hidden title container and single-row flex", () => {
    const html = renderToStaticMarkup(
      React.createElement(WritingTopBar, {
        title: "Cambridge IELTS 21 Academic Writing Test 4 — Renewable Energy",
        source: "Cambridge Academic",
        module: "academic",
        elapsedSeconds: 61,
        durationMinutes: 60,
        isPaused: false,
        isSubmitted: false,
        overallBand: null,
        focusMode: true,
        isFocusLocked: false,
        onTogglePause: () => {},
        onToggleFocusMode: () => {},
        onExportPdf: () => {},
      })
    );
    expect(html).toContain('data-exam-skill-badge="writing"');
    expect(html).toContain("Academic");
    expect(html).toContain('data-exam-clock="true"');
    expect(html).toContain("overflow-hidden");
    expect(html).toContain("sm:flex-nowrap");
  });

  it("renders SpeakingTopBar and SpeakingBottomPalette with Rose identity and pending audio indicators", () => {
    const topHtml = renderToStaticMarkup(
      React.createElement(SpeakingTopBar, {
        title: "Speaking 01: Hometown & Learning",
        source: "Cambridge Academic",
        elapsedSeconds: 0,
        isPaused: false,
        averageBand: null,
        gradedCount: 1,
        totalQuestions: 5,
        focusMode: false,
        onTogglePause: () => {},
        onToggleFocusMode: () => {},
        onExportPdf: () => {},
      })
    );
    expect(topHtml).toContain('data-exam-skill-badge="speaking"');
    expect(topHtml).toContain("<span>1/5</span>");
    expect(topHtml).toContain("câu đã chấm");

    const palHtml = renderToStaticMarkup(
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
            ],
          },
        ],
        activeQuestionNumber: 1,
        activePartNumber: 1,
        gradedQuestionNumbers: new Set<number>(),
        pendingQuestionNumbers: new Set<number>([1]),
        onSelectQuestion: () => {},
        onSelectPart: () => {},
      })
    );
    expect(palHtml).toContain("text-rose-700");
    expect(palHtml).toContain("bg-amber-500");
  });

  it("styles ExamBottomNavigator with Sky accents for Listening and Emerald accents for Reading", () => {
    const q: TestQuestion = {
      id: "q-1",
      number: 1,
      type: "short_answer",
      prompt: "Sample",
      correctAnswers: ["answer"],
      explanation_vi: "",
      explanation_en: "",
    };
    const listeningHtml = renderToStaticMarkup(
      React.createElement(ExamBottomNavigator, {
        navigatorItems: [{ q, secIdx: 0 }],
        scopedAnswers: { "q-1": "answer" },
        scopedAnsweredCount: 1,
        flagged: {},
        graded: null,
        subsetSummary: null,
        reviewFilter: "all",
        onReviewFilterChange: () => {},
        effectiveSectionIdx: 0,
        focusMode: false,
        isEn: false,
        skill: "listening",
        onJumpToQuestion: () => {},
      })
    );
    expect(listeningHtml).toContain("bg-sky-700");
    expect(listeningHtml).toContain("text-sky-600");
  });

  it("hides SiteHeader only in standalone exam rooms via data-exam-standalone without affecting /daily-exam or Admin preview", () => {
    const globals = readSrc("src/app/globals.css");
    const engine = readSrc("src/components/test-engine-client.tsx");
    const writing = readSrc("src/components/writing/WritingTestWorkspace.tsx");
    const speaking = readSrc("src/components/speaking/SpeakingTestWorkspace.tsx");

    expect(globals).toContain('body:has([data-exam-standalone="true"]) header[data-site-header="true"]');
    expect(engine).toContain("const isStandaloneExam = !isPreview && !isDaily;");
    expect(engine).toContain('data-exam-standalone={isStandaloneExam ? "true" : undefined}');
    expect(writing).toContain('data-exam-standalone="true"');
    expect(speaking).toContain('data-exam-standalone="true"');
  });

  it("preserves all Agent 14 data-safety and performance contracts across the 4 rooms", () => {
    const speaking = readSrc("src/components/speaking/SpeakingTestWorkspace.tsx");
    const recorder = readSrc("src/components/speaking/AudioRecorderUploader.tsx");
    const writing = readSrc("src/components/writing/WritingTestWorkspace.tsx");
    const pen = readSrc("src/components/exam/pen-drawing-surface.tsx");
    const seoGate = readSrc("src/components/exam/exam-seo-landing-gate.tsx");

    // Speaking POST-002 / POST-035 / POST-037 / POST-044
    expect(speaking).toContain("listPendingSpeakingQuestionsForTest");
    expect(speaking).toContain("allTestGraded && !hasAnyPendingAudio");
    expect(speaking).toContain("convertAudioBlobToWav");
    expect(recorder).not.toContain("setMicLevel");
    expect(recorder).toContain("applyMicLevelToDom");
    expect(recorder).toContain("waveBarRefs");

    // Writing POST-006 / POST-036
    expect(writing).toContain("submissionIdRef.current = null;");
    expect(writing).toContain("clearConfirmedWritingDraft(receipt, storageKey, isSinglePart ? practicePart : null)");

    // Pen Mode POST-018 & SEO Gate POST-034
    expect(pen).toContain("const shouldTrackSurfaceLayout = enabled || strokes.length > 0;");
    expect(seoGate).toContain('from "@/lib/seo-utils"');
    expect(seoGate).not.toContain('from "zod"');
  });
});
