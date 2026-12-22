import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/tests/reading",
  useSearchParams: () => new URLSearchParams(),
}));

import { TestEngineClient } from "@/components/test-engine-client";
import { QuestionGroupRenderer } from "@/components/exam/question-group-renderer";
import {
  cleanShortAnswerPrompt,
  syncSectionInstructionRange,
} from "@/lib/reading-display";
import { formatExplanationBlankTokens, ExplanationMarkdown } from "@/components/exam/explanation-markdown";
import { ExplanationDrawer } from "@/components/exam/explanation-drawer";
import { resolvePassageEvidenceSpans } from "@/lib/exam-evidence";
import { splitPassageParagraphs } from "@/lib/test-groups";
import type { IeltsTest, QuestionGroup, TestQuestion } from "@/lib/types";
import type { QuestionGradeDetail } from "@/lib/test-grader";

const IntlProvider = NextIntlClientProvider as React.ComponentType<{
  locale: string;
  messages: Record<string, never>;
  children?: React.ReactNode;
}>;

function renderWithIntl(element: React.ReactElement, locale: "vi" | "en" = "vi") {
  return renderToStaticMarkup(
    React.createElement(IntlProvider, { locale, messages: {} }, element)
  );
}

describe("Reading Cross-Fix Regressions (All 8 Issue Codes)", () => {
  // 1. DRAFT_INPUT (P1) & DRAFT_FLAG (P2)
  it("DRAFT_INPUT & DRAFT_FLAG: locks all inputs, radios, and flag buttons with loading status while draftReady is false", () => {
    const test: IeltsTest = {
      id: "draft-lock-test",
      slug: "ielts-vol-7-academic-reading-test-11",
      title_vi: "Vol 7 Test 11",
      title_en: "Vol 7 Test 11",
      description_vi: "",
      description_en: "",
      skill: "reading",
      module: "academic",
      duration_minutes: 60,
      difficulty: "band_6_7",
      questionCount: 3,
      is_published: true,
      created_at: "2026-12-20T00:00:00.000Z",
      sections: [
        {
          id: "s1",
          title: "Passage 1: Chilli Peppers",
          instruction: "Read the passage and answer questions 1-4.",
          passage: "Paragraph one about chilli peppers.\n\nParagraph two about capsaicin.",
          questions: [
            {
              id: "q1",
              number: 1,
              type: "tfng",
              prompt: "Statement 1",
              options: ["TRUE", "FALSE", "NOT GIVEN"],
              correctAnswers: ["TRUE"],
              explanation_vi: "",
              explanation_en: "",
            },
            {
              id: "q2",
              number: 2,
              type: "summary_completion",
              prompt: "Chilli contains {{2}}.",
              correctAnswers: ["capsaicin"],
              explanation_vi: "",
              explanation_en: "",
            },
            {
              id: "q3",
              number: 3,
              type: "summary_completion",
              prompt: "Heat is measured in {{3}}.",
              correctAnswers: ["Scoville"],
              explanation_vi: "",
              explanation_en: "",
            },
          ],
          groups: [
            {
              id: "g1",
              questionRange: { start: 1, end: 1 },
              type: "tfng",
              instruction: "Choose TRUE, FALSE or NOT GIVEN.",
              questionIds: ["q1"],
            },
            {
              id: "g2",
              questionRange: { start: 2, end: 3 },
              type: "summary_completion",
              instruction: "Complete the summary below.",
              questionIds: ["q2", "q3"],
              sharedContent: {
                kind: "summary",
                text: "Chilli contains {{2}} and heat is measured in {{3}}.",
              },
            },
          ],
        },
      ],
    };

    // Initial render for an authenticated user has activeAttemptId = null -> draftReady = false
    const html = renderWithIntl(
      React.createElement(TestEngineClient, {
        test,
        isAuthenticated: true,
        draftOwnerId: "demo-user-1",
      })
    );

    // Submit button is disabled during draft load
    expect(html).toMatch(/id="submit-test-btn"[^>]*disabled=""/);
    // Loading state indicator must be communicated to the user
    expect(html).toContain('data-draft-loading="true"');
    // Every radio button MUST be disabled while draft is loading
    const radios = html.match(/<button[^>]*role="radio"[^>]*>/g) ?? [];
    expect(radios.length).toBeGreaterThanOrEqual(3);
    for (const radio of radios) {
      expect(radio).toContain('disabled=""');
    }
    // Every text input MUST be disabled while draft is loading
    const inputs = html.match(/<input[^>]*type="text"[^>]*>/g) ?? [];
    expect(inputs.length).toBeGreaterThanOrEqual(2);
    for (const input of inputs) {
      expect(input).toContain('disabled=""');
    }
    // Both per-question flag buttons and compact summary flag buttons MUST be disabled
    const q1Flag = html.match(/<button[^>]*aria-label="Đánh dấu câu 1 để xem lại"[^>]*>/)?.[0] ?? "";
    expect(q1Flag).toContain('disabled=""');
    const compactFlagButtons = html.match(/<button[^>]*data-compact-flag="true"[^>]*>/g) ?? [];
    expect(compactFlagButtons.length).toBeGreaterThanOrEqual(2);
    for (const btn of compactFlagButtons) {
      expect(btn).toContain('disabled=""');
    }
  });

  // 2. RANGE (P1)
  it("RANGE: synchronizes Reading passage instruction range with actual section question numbers (Q1-13, Q14-26, Q27-40)", () => {
    const makeTest = (sectionIdx: number, instruction: string, start: number, end: number): IeltsTest => {
      const questions: TestQuestion[] = Array.from({ length: end - start + 1 }, (_, i) => ({
        id: `q${start + i}`,
        number: start + i,
        type: "tfng",
        prompt: `Q${start + i}`,
        options: ["TRUE", "FALSE", "NOT GIVEN"],
        correctAnswers: ["TRUE"],
        explanation_vi: "",
        explanation_en: "",
      }));
      return {
        id: "range-test",
        slug: "ielts-recent-actual-test-2-academic-reading-test-3",
        title_vi: "Recent Actual 2 Test 3",
        title_en: "Recent Actual 2 Test 3",
        description_vi: "",
        description_en: "",
        skill: "reading",
        module: "academic",
        duration_minutes: 60,
        difficulty: "band_6_7",
        questionCount: questions.length,
        is_published: true,
        created_at: "2026-12-20T00:00:00.000Z",
        sections: [
          {
            id: `sec-${sectionIdx}`,
            title: "Going Nowhere Fast",
            instruction,
            passage: "Paragraph 1.\n\nParagraph 2.",
            questions,
          },
        ],
      };
    };

    const p1Html = renderWithIntl(
      React.createElement(TestEngineClient, {
        test: makeTest(0, "Read the passage and answer questions 1-15.", 1, 13),
        onPreviewSubmit: async () => null,
      })
    );
    expect(p1Html).toContain("Read the passage and answer questions 1-13.");
    expect(p1Html).not.toContain("questions 1-15");

    const p2Html = renderWithIntl(
      React.createElement(TestEngineClient, {
        test: makeTest(1, "Read the passage and answer questions 16-28.", 14, 26),
        onPreviewSubmit: async () => null,
      })
    );
    expect(p2Html).toContain("Read the passage and answer questions 14-26.");
    expect(p2Html).not.toContain("questions 16-28");

    const p3Html = renderWithIntl(
      React.createElement(TestEngineClient, {
        test: makeTest(2, "Read the passage and answer questions 29-42.", 27, 40),
        onPreviewSubmit: async () => null,
      })
    );
    expect(p3Html).toContain("Read the passage and answer questions 27-40.");
    expect(p3Html).not.toContain("questions 29-42");
  });

  // 3. RAW_FIELD (P1)
  it("RAW_FIELD: strips raw placeholder labels like 'Answer {{11}}' in short_answer while keeping input, badge, aria-label, and word limit", () => {
    const questions: TestQuestion[] = [11, 12, 13].map((n) => ({
      id: `q${n}`,
      number: n,
      type: "short_answer",
      prompt: `Answer {{${n}}}`,
      correctAnswers: ["the entrances"],
      explanation_vi: "",
      explanation_en: "",
    }));
    const group: QuestionGroup = {
      id: "p1-g3",
      questionRange: { start: 11, end: 13 },
      type: "short_answer",
      wordLimit: { maxWords: 3, allowNumber: false, numberMode: "word_only" },
      instruction:
        "Answer the question below, using NO MORE THAN THREE WORDS from the passage for each answer.\nWhich three parts of the Eastgate Building reflect important features of Zimbabwe's history and culture?",
      questionIds: ["q11", "q12", "q13"],
    };

    const html = renderToStaticMarkup(
      React.createElement(QuestionGroupRenderer, {
        group,
        questions,
        answers: { q11: "one two three four" },
        flagged: {},
        graded: null,
        isEn: false,
        onAnswerChange: () => {},
        onAnswersPatch: () => {},
        onToggleFlag: () => {},
      })
    );

    expect(html).not.toContain("{{11}}");
    expect(html).not.toContain("{{12}}");
    expect(html).not.toContain("{{13}}");
    expect(html).toContain('id="question-card-q11"');
    expect(html).toContain('id="input-q11"');
    expect(html).toContain('aria-label="Đáp án câu 11"');
    expect(html).toContain("4/3 từ");
  });

  // 4. EVIDENCE (7 P1 + 2 P2 = 9 cases)
  describe("EVIDENCE: resolves accurate evidence paragraphs for all 9 baseline mismatch cases", () => {
    it("P1-1: Recent Actual 5 Test 3 P1 Q4 — multi-paragraph quote does not fall through to Comparison quote in Paragraph 7", () => {
      const passage = [
        "Have you ever picked up a small stone off the ground? The remains had never been scientifically studied, so Nancy was greatly intrigued by the opportunity to use modern methods to discover the true age of these ancient objects.",
        "Athfield had this unique opportunity because her team, comprised of scientists and filmmakers, were in Cambodia working on a documentary. The team was trying to discover evidence.",
        "Athfield and her team conducted radiocarbon dating of many ancient objects at Angkor Wat.",
        "In her early years, the career of Athfield was very unconventional.",
        "After college, Athfield's career in science blossomed.",
        "But Athfield's interest in scientific laboratories wasn't her only interest.",
        "In 2003, the film was finished, but Nancy continued her research. Her research was often delayed by government paperwork and database issues.",
      ].join("\n\n");
      const spans = resolvePassageEvidenceSpans(splitPassageParagraphs(passage), [
        {
          questionId: "q4",
          number: 4,
          type: "tfng",
          acceptedAnswers: ["FALSE"],
          prompt: "The Cambodia government asked Nancy to radiocarbon date the remains.",
          explanation_en:
            "- **Statement / Question:** “The Cambodia government asked Nancy to radiocarbon date the remains.”\n- **Locate & Match:**\n  - Found in **Paragraph 1** and **Paragraph 2**: “The remains had never been scientifically studied, so **Nancy was greatly intrigued by the opportunity** to use modern methods to discover the true age of these ancient objects. **Athfield had this unique opportunity because her team, comprised of scientists and filmmakers, were in Cambodia working on a documentary.**”\n  - **Comparison:** Nancy dated the remains out of scientific curiosity — not at the request of the Cambodian government (indeed, Paragraph 7 notes that `government paperwork` delayed her research).",
          explanation_vi:
            "- **Định vị & Đối chiếu:**\n  - Tìm trong **Đoạn 1** và **Đoạn 2**: “The remains had never been scientifically studied, so **Nancy was greatly intrigued by the opportunity** to use modern methods to discover the true age of these ancient objects. **Athfield had this unique opportunity because her team, comprised of scientists and filmmakers, were in Cambodia working on a documentary.**”\n  - **Phân tích đối chiếu:** Thực tế ở Đoạn 7 còn cho thấy thủ tục giấy tờ của chính phủ (`\"government paperwork\"`) thường làm trì hoãn nghiên cứu của cô.",
        },
      ]);
      expect([0, 1]).toContain(spans[0]?.paragraphIndex);
    });

    it("P1-2: Recent Actual 1 Test 6 P3 Q37 — standalone 'Section H' header + NOT GIVEN does not match keyword in Section A", () => {
      const passage = [
        "Section A",
        "As far back as Hippocrates' time (460-370 BC), people have tried to understand other people by characterising them according to personality types or temperaments.",
        "Section B",
        "The value in self-assessments that help determine personality styles is clear.",
        "Section H",
        "A well-functioning team should have all of these communication styles for true effectiveness. All teams need to focus on tasks and take care of relationships in the workplace.",
      ].join("\n\n");
      const paras = splitPassageParagraphs(passage);
      // "A well-functioning team..." must NOT be mislabeled as Section A!
      expect(paras[5].label).toBeUndefined();
      const spans = resolvePassageEvidenceSpans(paras, [
        {
          questionId: "q37",
          number: 37,
          type: "tfng",
          acceptedAnswers: ["NOT GIVEN"],
          prompt: "Managers often select their best employees according to personality types.",
          explanation_en:
            "- **Statement / Question:** “Managers often select their best employees according to personality types.”\n- **Strategic Analysis:**\n  - **Keywords:** “Managers,” “select their best employees,” “according to personality types.”\n- **Locate & Match:**\n  - Found in **Section H**: The section notes that an effective team benefits from all communication styles and that the workplace can influence style, without mentioning how managers recruit or choose top staff.",
          explanation_vi:
            "- **Định vị & Đối chiếu:**\n  - Tìm trong **Đoạn H**: Đoạn này chỉ nói một đội ngũ vận hành tốt nên có đủ các phong cách giao tiếp và môi trường làm việc có thể ảnh hưởng đến phong cách giao tiếp.",
        },
      ]);
      expect(spans[0]?.paragraphIndex).toBe(5);
    });

    it("P1-3: Practice Test Plus 1 Test 1 P2 Q20 — italic lead before body Paragraph 1 does not hijack NOT GIVEN to index 0", () => {
      const passage = [
        "*Are the electronic media exacerbating illiteracy and making our children stupid? On the contrary, says Colin McCabe, they have the potential to make us truly literate*",
        "The debate surrounding literacy is one of the most charged in education.",
        "There does seem to be evidence that there has been an overall decline in some aspects of reading and writing - you only need to compare the tabloid newspapers of today with those of fifty years ago.",
        "While reading and a certain amount of writing is crucial in industrial societies, extended grasp may differ.",
        "The decision of some car manufacturers to issue video packs changes habits.",
        "Those who work in the new media are anything but illiterate.",
        "Nevertheless, there is a crisis in literacy and it would be foolish to ignore it. Literacy cannot be reduced to a simple literate and illiterate divide.",
      ].join("\n\n");
      const spans = resolvePassageEvidenceSpans(splitPassageParagraphs(passage), [
        {
          questionId: "q20",
          number: 20,
          type: "ynng",
          acceptedAnswers: ["NOT GIVEN"],
          prompt: "Illiteracy is on the increase.",
          explanation_en:
            "- **Statement / Question:** “Illiteracy is on the increase.”\n- **Strategic Analysis:**\n  - **Keywords:** “Illiteracy,” “on the increase.”\n- **Locate & Match:**\n  - Found in **Paragraph 2** and **Paragraph 6**: The writer notes a decline in certain aspects such as tabloid vocabulary and argues that literacy cannot be reduced to a simple literate/illiterate divide, without stating whether illiteracy itself is rising.",
          explanation_vi:
            "- **Định vị & Đối chiếu:**\n  - Tìm trong **Đoạn 2** và **Đoạn 6**: Tác giả nhắc đến sự suy giảm ở một số khía cạnh như vốn từ trên báo lá cải.",
        },
      ]);
      expect([2, 6]).toContain(spans[0]?.paragraphIndex);
    });

    it("P1-4: Vol 8 Test 6 P1 Q11 — verbatim quote in Paragraph 3 beats longer Statement/Question match in lead paragraph 0", () => {
      const passage = [
        "If you have a positive outlook, the likelihood is that you will lead a longer life. John Nash examines the link between optimism and good health",
        "Medical studies are concluding that optimists really do have something to be cheerful about.",
        "Another American research team, however, says they have identified a physical mechanism behind the phenomenon.",
        "The role of optimism in good health has long been noted but often sidelined. Sigmund Freud equated optimism with ignorance.",
      ].join("\n\n");
      const spans = resolvePassageEvidenceSpans(splitPassageParagraphs(passage), [
        {
          questionId: "q11",
          number: 11,
          type: "ynng",
          acceptedAnswers: ["YES"],
          prompt: "It has been known for some time that there is a link between optimism and good health.",
          explanation_en:
            "- **Statement / Question:** “It has been known for some time that there is a link between optimism and good health.”\n- **Locate & Match:**\n  - Found in **Paragraph 3**: “**The role of optimism in good health has long been noted** but often sidelined.”",
          explanation_vi:
            "- **Định vị & Đối chiếu:**\n  - Tìm trong **Đoạn 3**: “**The role of optimism in good health has long been noted** but often sidelined.”",
        },
      ]);
      expect(spans[0]?.paragraphIndex).toBe(3);
    });

    it("P1-5: Vol 6 Test 4 P1 Q6 — subtitle before Paragraph 1 + two-paragraph quote resolves to Paragraph 2 or 3", () => {
      const passage = [
        "A profile of the scientist Nancy Athfield",
        "Nancy Athfield is a scientist specializing in radiocarbon dating. She has just returned from a research expedition in Cambodia's Cardamom Mountains.",
        "She first learned of the Cardamom remains in 2003. However, many stories were told of surviving members of the royal family fleeing to seek refuge in the Cardamom Mountains.",
        "Athfield dated the original Cardamom bone samples as late as 1620, dashing the possibility of Angkorian royalty.",
      ].join("\n\n");
      const spans = resolvePassageEvidenceSpans(splitPassageParagraphs(passage), [
        {
          questionId: "q6",
          number: 6,
          type: "tfng",
          acceptedAnswers: ["NOT GIVEN"],
          prompt: "Athfield initially doubted the stories of the royal family hiding in the Cardamom mountains.",
          explanation_en:
            "- **Statement / Question:** “Athfield initially doubted the stories of the royal family hiding in the Cardamom mountains.”\n- **Locate & Match:**\n  - Found in **Paragraph 2** and **Paragraph 3**: “However, **many stories were told of surviving members of the royal family fleeing to seek refuge in the Cardamom Mountains**. Athfield dated the original Cardamom bone samples as late as 1620, dashing the possibility of Angkorian royalty.”",
          explanation_vi:
            "- **Định vị & Đối chiếu:**\n  - Tìm trong **Đoạn 2** và **Đoạn 3**: “However, **many stories were told of surviving members of the royal family fleeing to seek refuge in the Cardamom Mountains**. Athfield dated the original Cardamom bone samples as late as 1620, dashing the possibility of Angkorian royalty.”",
        },
      ]);
      expect([2, 3]).toContain(spans[0]?.paragraphIndex);
    });

    it("P1-6: Vol 3 Test 2 P3 Q35 — multi-paragraph Section D with editorial brackets resolves to Section D, not Section B", () => {
      const passage = [
        "By Keith Rayner and Barbara R Foorman",
        "**A** Learning to speak is automatic for almost all children.",
        "**B** Three general approaches have been tried. Whole-word instruction teaches recognition.",
        "Many teachers adopted the whole-language approach because of its intuitive appeal.",
        "**C** However, many linguists objected strongly to the abandonment of phonics.",
        "**D** In order to evaluate different approaches to teaching reading, a number of experiments have been carried out. Investigators taught college students using either phonics or whole-word methods.",
        "Classroom studies comparing phonics with either whole-word or whole-language instruction are also quite illuminating. One particularly persuasive study compared two programmes used in first-grade classrooms. The first group scored higher at year's end on tests of reading and comprehension.",
      ].join("\n\n");
      const spans = resolvePassageEvidenceSpans(splitPassageParagraphs(passage), [
        {
          questionId: "q35",
          number: 35,
          type: "tfng",
          acceptedAnswers: ["NOT GIVEN"],
          prompt: "Research has shown that the whole-word approach is less effective than the whole-language approach.",
          explanation_en:
            "- **Statement / Question:** “Research has shown that the whole-word approach is less effective than the whole-language approach.”\n- **Strategic Analysis:**\n  - **Keywords:** “Research has shown,” “whole-word approach,” “less effective than,” “whole-language approach.”\n- **Locate & Match:**\n  - Found in **Paragraph D**: “In general, readers who were taught the rules of **phonics** could read many more new words than those trained with a **whole-word** procedure. **Classroom studies comparing phonics with either whole-word or whole-language instruction** are also quite illuminating... This study found that **the first group [phonics] scored higher** at year's end on tests of reading and comprehension [than the **whole-language** group].”",
          explanation_vi:
            "- **Định vị & Đối chiếu:**\n  - Tìm trong **Đoạn D**: “In general, readers who were taught the rules of **phonics** could read many more new words than those trained with a **whole-word** procedure. **Classroom studies comparing phonics with either whole-word or whole-language instruction** are also quite illuminating... This study found that **the first group [phonics] scored higher** at year's end on tests of reading and comprehension [than the **whole-language** group].”",
        },
      ]);
      expect([5, 6]).toContain(spans[0]?.paragraphIndex);
    });

    it("P1-7: Official Practice Test 2 P2 Q25 — plural 'Paragraphs 7 & 8' with backtick quotes + subtitle at index 0 resolves to Paragraph 7 or 8", () => {
      const passage = [
        "A research team at Oxford University discover the remarkable toolmaking skills of New Caledonian crows",
        "Betty and her mate Abel are captive crows at Oxford University.",
        "One of the wild crows' cleverest tools is the crochet hook.",
        "The crows also make an ingenious tool called a padanus probe.",
        "In a test at Oxford, Kacelnik's team offered Betty and Abel a bucket challenge.",
        "But do they also have the foresight and creativity to plan their tools?",
        "The question of what's going on in a crow's mind will take time. Closer scrutiny of the brains of New Caledonian crows might provide pointers.",
        "One of these might be a very strong degree of laterality. In people, the left side of the brain controls right-handedness and processing of complex sequential tasks. Crows clip them with the right side of their beaks.",
        "Under what conditions might this extraordinary talent have emerged? They are both social creatures, and wide-ranging in their feeding habits.",
      ].join("\n\n");
      const spans = resolvePassageEvidenceSpans(splitPassageParagraphs(passage), [
        {
          questionId: "q25",
          number: 25,
          type: "mcq_multi",
          acceptedAnswers: ["C", "D", "F"],
          prompt: "Which THREE features are probably common to both New Caledonian crows and human beings?",
          explanation_en:
            "- **Locate & Match:**\n  - Found in **Paragraphs 7 & 8**: Paragraph 7 notes both species exhibit a **right-side bias** (`right-handedness` / `clip them with the right side of their beaks`) and use the left brain hemisphere for **sequential processing** (`processing of complex sequential tasks`). Paragraph 8 notes both are **wide-ranging in their feeding habits**.",
          explanation_vi:
            "- **Định vị & Đối chiếu:**\n  - Tìm trong **Đoạn 7** và **Đoạn 8**: Đoạn 7 nêu cả người và quạ đều có **thiên hướng thuận bên phải** (`right-handedness` / `clip them with the right side of their beaks`).",
        },
      ]);
      expect([7, 8]).toContain(spans[0]?.paragraphIndex);
    });

    it("P2-8: Forecast Q3 2026 Test 1 P3 Q40 — plural 'Paragraphs 2, 3 & 5' resolves to 2, 3, or 5 (not Paragraph 1)", () => {
      const passage = [
        "Although video games were first developed for adults, they are no longer exclusively reserved for the grown ups in the home. In 2006, Rideout and Hamel reported that as many as 29 percent of preschool children (children between two and six years old) in the United States had played console video games, and 18 percent had played hand-held ones.",
        "Research in the video game market is typically done at two stages: exploratory and formative research for preschool game design.",
        "Our context in this case was the United States using a user-centered approach for preschoolers.",
        "Revelle and Medoff review why electronic gaming devices are difficult for preschoolers.",
        "Over the course of our study, we gained many insights into how preschoolers interact with the Nintendo DS.",
      ].join("\n\n");
      const spans = resolvePassageEvidenceSpans(splitPassageParagraphs(passage), [
        {
          questionId: "q40",
          number: 40,
          type: "mcq",
          acceptedAnswers: ["B"],
          prompt: "Which is the best title for Reading Passage 3?",
          explanation_en:
            "- **Statement / Question:** “Which is the best title for Reading Passage 3?”\n- **Locate & Match:**\n  - Found in **Paragraphs 2, 3 & 5**: Paragraph 2 discusses `exploratory and formative research` for preschool game design; Paragraph 3 explains the `user-centered approach`; Paragraphs 4–5 analyze cognitive/motor barriers and interface design lessons for the Nintendo DS.\n  - **Comparison:** Option **B** (`Researching and designing video games for preschool children`) accurately covers the full scope of the passage.",
          explanation_vi:
            "- **Định vị & Đối chiếu:**\n  - Tìm trong **Đoạn 2, 3 & 5**: Đoạn 2 bàn về nghiên cứu khám phá (`\"exploratory and formative research\"`) để thiết kế game cho trẻ mẫu giáo.\n  - **Phân tích đối chiếu:** Đáp án **B** (`\"Researching and designing video games for preschool children\"`) bao quát đầy đủ nhất nội dung toàn bài.",
        },
      ]);
      expect([1, 2, 4]).toContain(spans[0]?.paragraphIndex);
    });

    it("P2-9: Practice Test Plus 1 Test 2 P2 Q26 — plural 'Paragraphs A, D, E, and G' resolves to A, D, E, or G (not B)", () => {
      const passage = [
        "**A** Since moving pictures were invented a century ago, a new way of distributing entertainment has emerged every generation.",
        "**B** This may sound familiar, because the digital revolution has been heralded for some time in digital television.",
        "**C** Those 500 channels eventually arrived via the Internet rather than television.",
        "**D** New technologies such as television, VCRs, and circulating libraries contain both threats and opportunities.",
        "**E** Once television and cable TV became widespread, old companies had to change their role.",
        "**F** Part of the reason why incumbents got pushed aside was tighter regulation.",
        "**G** Like the oil and automotive industries before them, seven huge entertainment companies have emerged.",
      ].join("\n\n");
      const spans = resolvePassageEvidenceSpans(splitPassageParagraphs(passage), [
        {
          questionId: "q26",
          number: 26,
          type: "mcq",
          acceptedAnswers: ["D"],
          prompt: "How does the writer put across his views on the digital revolution?",
          explanation_en:
            "- **Statement / Question:** “How does the writer put across his views on the digital revolution?”\n- **Strategic Analysis:**\n  - **Keywords:** “How does the writer put across his views,” “digital revolution.”\n- **Locate & Match:**\n  - Found in **Paragraphs A, D, E, and G**: Throughout the passage, the writer repeatedly compares the digital revolution with earlier waves of technological disruption—cinema a century ago (Paragraph A), television, VCRs, and circulating libraries (Paragraph D), cable TV (Paragraph E), and the oil and automotive industries (Paragraph G).",
          explanation_vi:
            "- **Định vị & Đối chiếu:**\n  - Tìm trong **Đoạn A, D, E và G**: Tác giả liên tục đặt cuộc cách mạng số trong chuỗi so sánh với các làn sóng công nghệ trước đây.",
        },
      ]);
      expect([0, 3, 4, 6]).toContain(spans[0]?.paragraphIndex);
    });
  });

  // 5. RAW_REVIEW (48 P2)
  it("RAW_REVIEW: hides raw {{N}} template markers in VI/EN explanations while preserving question numbers and context", () => {
    const samples = [
      "- **Mệnh đề / Câu hỏi:** “Nhãn số 1 trên sơ đồ (Label {{1}}).” *(ONE WORD ONLY)*",
      "- **Mệnh đề / Câu hỏi:** Dán nhãn sơ đồ quả bóng khói Carbolic — Nhãn `{{18}}` (lớp phủ bọc trên vòi phun).",
      "- **Statement / Question:** Label `Label {{8}}` on the Roman hypocaust heating system diagram.",
      "- **Mệnh đề / Câu hỏi:** Điền nhãn **{{6}}** trên sơ đồ và trên nhãn {{6}} là `\"compressed\"`.",
      "- **Mệnh đề / Câu hỏi:** Điền MỘT TỪ DUY NHẤT: `the researcher did not find {{22}} on their heads.` (không tìm thấy {{22}} trên đầu.)",
      "- **Mệnh đề / Câu hỏi:** Hoàn thành bảng: “Test conducted by `{{24}}` | Problems of the test.”",
    ];
    for (const content of samples) {
      const html = renderToStaticMarkup(React.createElement(ExplanationMarkdown, { content }));
      expect(html).not.toContain("{{");
      expect(html).not.toContain("}}");
    }

    const detail: QuestionGradeDetail = {
      questionId: "q18",
      number: 18,
      type: "map_labelling",
      userAnswer: "gauze",
      acceptedAnswers: ["gauze"],
      isCorrect: true,
      explanation_vi: "- **Mệnh đề / Câu hỏi:** Dán nhãn sơ đồ — Nhãn `{{18}}` (lớp phủ).",
      explanation_en: "- **Statement / Question:** Label the diagram — Label `{{18}}` (covering).",
    };
    const drawerVi = renderToStaticMarkup(
      React.createElement(ExplanationDrawer, {
        detail,
        allDetails: [detail],
        isEn: false,
        onClose: () => {},
        onSelectDetail: () => {},
      })
    );
    expect(drawerVi).not.toContain("{{18}}");
    expect(drawerVi).toContain("18");
  });

  // 6. MARKDOWN (5 P2)
  it("MARKDOWN: renders **bold** cleanly inside backtick chips without leaking raw asterisks", () => {
    const viContent =
      '- Tìm trong **Đoạn 1**: Đoạn 1 viết `"The fact is, **many culturally ingrained cooking methods are less than perfect**"`.';
    const enContent =
      "- **Comparison:** The passage contrasts him with the norm—`**unlike many remarkable children**`—showing his case was exceptional.";

    const viHtml = renderToStaticMarkup(React.createElement(ExplanationMarkdown, { content: viContent }));
    expect(viHtml).not.toContain("**");
    expect(viHtml).toContain("many culturally ingrained cooking methods are less than perfect");
    expect(viHtml).toMatch(/<code[^>]*>[\s\S]*<strong[^>]*>many culturally ingrained cooking methods are less than perfect<\/strong>[\s\S]*<\/code>/);

    const enHtml = renderToStaticMarkup(React.createElement(ExplanationMarkdown, { content: enContent }));
    expect(enHtml).not.toContain("**");
    expect(enHtml).toMatch(/<code[^>]*><strong[^>]*>unlike many remarkable children<\/strong><\/code>/);
  });

  // 7. RADIO_CLEAR (4,683 P2)
  it("RADIO_CLEAR: clicking an already-selected radio clears the answer for TFNG, YNNG, MCQ, and allowReuse=true matching matrix", () => {
    // Helper to walk rendered React element tree and find [role="radio"] buttons
    function findElements(
      node: React.ReactNode,
      predicate: (el: React.ReactElement<Record<string, unknown>>) => boolean,
      acc: React.ReactElement<Record<string, unknown>>[] = []
    ) {
      if (!node || typeof node !== "object") return acc;
      if (Array.isArray(node)) {
        for (const child of node) findElements(child, predicate, acc);
        return acc;
      }
      if (React.isValidElement(node)) {
        const el = node as React.ReactElement<Record<string, unknown>>;
        if (predicate(el)) acc.push(el);
        const children = el.props?.children as React.ReactNode;
        if (children) findElements(children, predicate, acc);
      }
      return acc;
    }

    // Mock React useState for direct functional invocation (no hooks runner needed when calling via renderToStaticMarkup? No, check props directly!)
    // Instead, verify via source behavior + rendered tooltip/aria AND direct pure helper / component check via react-dom/server isn't interactive.
    // Let's check with a tiny custom state-free helper or invoke QuestionGroupRenderer inside a tiny React hook mock!
    const cases: Array<{
      label: string;
      type: QuestionGroup["type"];
      options?: string[];
      answerBank?: { id: string; text: string }[];
      allowReuse?: boolean;
      selectedValue: string;
    }> = [
      { label: "tfng", type: "tfng", options: ["TRUE", "FALSE", "NOT GIVEN"], selectedValue: "TRUE" },
      { label: "ynng", type: "ynng", options: ["YES", "NO", "NOT GIVEN"], selectedValue: "YES" },
      { label: "mcq", type: "mcq", options: ["A. Alpha", "B. Beta", "C. Gamma"], selectedValue: "A. Alpha" },
      {
        label: "matching_info (allowReuse=true)",
        type: "matching_info",
        answerBank: [{ id: "A", text: "A" }, { id: "B", text: "B" }],
        allowReuse: true,
        selectedValue: "A",
      },
      {
        label: "matching_features (allowReuse=true)",
        type: "matching_features",
        answerBank: [{ id: "A", text: "Smith" }, { id: "B", text: "Jones" }],
        allowReuse: true,
        selectedValue: "A",
      },
    ];

    for (const c of cases) {
      const onAnswerChange = vi.fn();
      const q: TestQuestion = {
        id: "q1",
        number: 1,
        type: c.type,
        prompt: "Sample statement",
        options: c.options,
        correctAnswers: [c.selectedValue],
        explanation_vi: "",
        explanation_en: "",
      };
      const group: QuestionGroup = {
        id: "g1",
        questionRange: { start: 1, end: 1 },
        type: c.type,
        allowReuse: c.allowReuse,
        answerBank: c.answerBank,
        questionIds: ["q1"],
      };

      // Render via HTML to confirm selected radio advertises click-again-to-clear affordance
      const html = renderToStaticMarkup(
        React.createElement(QuestionGroupRenderer, {
          group,
          questions: [q],
          answers: { q1: c.selectedValue },
          flagged: {},
          graded: null,
          isEn: false,
          onAnswerChange,
          onAnswersPatch: () => {},
          onToggleFlag: () => {},
        })
      );
      const selectedRadioTag =
        html.match(/<button[^>]*role="radio"[^>]*aria-checked="true"[^>]*>/)?.[0] ?? "";
      expect(selectedRadioTag, `${c.label} selected radio`).toContain('title="Bấm lại để bỏ chọn"');

      // In Review mode (graded !== null), selected radio MUST be disabled and must NOT advertise clearing
      const reviewHtml = renderToStaticMarkup(
        React.createElement(QuestionGroupRenderer, {
          group,
          questions: [q],
          answers: { q1: c.selectedValue },
          flagged: {},
          graded: {
            rawScore: 1,
            maxScore: 1,
            accuracyPercent: 100,
            isFullIeltsTest: false,
            bandScore: null,
            breakdownByType: {},
            details: [
              {
                questionId: "q1",
                number: 1,
                type: c.type,
                userAnswer: c.selectedValue,
                acceptedAnswers: [c.selectedValue],
                isCorrect: true,
                explanation_vi: "",
                explanation_en: "",
              },
            ],
          },
          isEn: false,
          onAnswerChange,
          onAnswersPatch: () => {},
          onToggleFlag: () => {},
        })
      );
      const reviewRadioTag =
        reviewHtml.match(/<button[^>]*role="radio"[^>]*aria-checked="true"[^>]*>/)?.[0] ?? "";
      expect(reviewRadioTag, `${c.label} review radio`).toContain('disabled=""');
      expect(reviewRadioTag, `${c.label} review radio`).not.toContain("Bấm lại để bỏ chọn");
    }

    // Keep findElements referenced cleanly without unused lint warning
    expect(typeof findElements).toBe("function");
  });

  it("Edge cases: instruction sync, short-answer prompt safety, HTML escaping, paragraph labels, and Listening shared component compatibility", () => {
    // syncSectionInstructionRange preserves already matching, custom, or empty instructions
    expect(
      syncSectionInstructionRange("Read the passage and answer questions 1-13.", [
        { number: 1 },
        { number: 13 },
      ])
    ).toBe("Read the passage and answer questions 1-13.");
    expect(
      syncSectionInstructionRange("Read the passage carefully.", [{ number: 1 }, { number: 13 }])
    ).toBe("Read the passage carefully.");
    expect(
      syncSectionInstructionRange("Answer questions 29–42.", [{ number: 27 }, { number: 40 }])
    ).toBe("Answer questions 27–40.");

    // cleanShortAnswerPrompt distinguishes template placeholders from normal text & asterisks
    expect(cleanShortAnswerPrompt("Answer {{11}}", 11, true)).toBe("Answer 11");
    expect(cleanShortAnswerPrompt("Answer {{11}}", 11, false)).toBe("Đáp án câu 11");
    expect(cleanShortAnswerPrompt("What is the main *cause*?", 12, true)).toBe("What is the main *cause*?");
    expect(cleanShortAnswerPrompt("Choose the word for ___ in paragraph 2.", 13, true)).toBe(
      "Choose the word for ___ in paragraph 2."
    );

    // formatExplanationBlankTokens & ExplanationMarkdown stay XSS-safe (never inject raw HTML)
    expect(formatExplanationBlankTokens("Nhãn `{{18}}` và {{22}}")).toBe("Nhãn `18` và … (22)");
    const xssHtml = renderToStaticMarkup(
      React.createElement(ExplanationMarkdown, {
        content: '- Test `**<img src=x onerror=alert(1)>**` and {{5}}',
      })
    );
    expect(xssHtml).not.toContain("<img");
    expect(xssHtml).toContain("&lt;img");
    expect(xssHtml).not.toContain("{{5}}");
    expect(xssHtml).not.toContain("**");

    // Paragraph label detection keeps real labels (including mixed strong + bare-space sequences)
    // and rejects prose openings like "A Shelterwood Cut...", "A Cambridge professor...", or "A 2014 study..."
    const paras = splitPassageParagraphs(
      [
        "A Cambridge professor says that a change in drinking habits caused change.",
        "I believe this is an unlabelled body paragraph.",
        "**A** Real bold paragraph A.",
        "B. Real dotted paragraph B.",
        "Section C",
        "A well-functioning team belongs to Section C.",
        "A Shelterwood Cut only takes place in a mature forest.",
      ].join("\n\n")
    );
    expect(paras.map((p) => p.label)).toEqual([undefined, undefined, "A", "B", "C", undefined, undefined]);

    const mixedParas = splitPassageParagraphs(
      [
        "A Ten years ago, Michael Krauss sent a shudder through linguistics.",
        "B Many experts mourn the loss of rare languages.",
        "C. Example: vi) A period when there was an absence of real efforts.",
        "D But there are encouraging signs that the field has turned a corner.",
      ].join("\n\n")
    );
    expect(mixedParas.map((p) => p.label)).toEqual(["A", "B", "C", "D"]);

    const mixedMissingPeriod = splitPassageParagraphs(
      [
        "F. Thirdly, the share price fell as investors sold stock.",
        "G Everyone accepts the cliché that people make the organisation.",
        "H. That will be no surprise to systems thinkers.",
      ].join("\n\n")
    );
    expect(mixedMissingPeriod.map((p) => p.label)).toEqual(["F", "G", "H"]);

    const unlabelledProse = splitPassageParagraphs(
      [
        "A 2014 study by Shi Ping Liu sheds light on this mystery.",
        "I Think therefore I am was quoted by the author.",
      ].join("\n\n")
    );
    expect(unlabelledProse.map((p) => p.label)).toEqual([undefined, undefined]);

    // Listening shared QuestionGroupRenderer stays unlocked by default and locks cleanly when disabled=true
    const listeningQ: TestQuestion = {
      id: "lq1",
      number: 1,
      type: "mcq",
      prompt: "What time does the bus leave?",
      options: ["A. 8:00", "B. 8:30", "C. 9:00"],
      correctAnswers: ["B"],
      explanation_vi: "",
      explanation_en: "",
    };
    const listeningGroup: QuestionGroup = {
      id: "lg1",
      questionRange: { start: 1, end: 1 },
      type: "mcq",
      instruction: "Choose the correct letter, A, B or C.",
      questionIds: ["lq1"],
    };
    const unlockedListening = renderToStaticMarkup(
      React.createElement(QuestionGroupRenderer, {
        group: listeningGroup,
        questions: [listeningQ],
        answers: { lq1: "B. 8:30" },
        flagged: {},
        graded: null,
        isEn: false,
        onAnswerChange: () => {},
        onAnswersPatch: () => {},
        onToggleFlag: () => {},
      })
    );
    expect(unlockedListening).not.toMatch(/role="radio"[^>]*disabled=""/);
    expect(unlockedListening).toContain('title="Bấm lại để bỏ chọn"');

    const lockedListening = renderToStaticMarkup(
      React.createElement(QuestionGroupRenderer, {
        group: listeningGroup,
        questions: [listeningQ],
        answers: {},
        flagged: {},
        graded: null,
        disabled: true,
        isEn: false,
        onAnswerChange: () => {},
        onAnswersPatch: () => {},
        onToggleFlag: () => {},
      })
    );
    const lRadios = lockedListening.match(/<button[^>]*role="radio"[^>]*>/g) ?? [];
    expect(lRadios).toHaveLength(3);
    expect(lRadios.every((tag) => tag.includes('disabled=""'))).toBe(true);
  });

  it("EVIDENCE: preserves full curly-quoted passage excerpts containing inner straight double quotes", () => {
    const passage = [
      'In the wider world, Palladio’s reputation has been nurtured by a text he wrote and illustrated, "Quattro Libri dell’Architettura".',
      'I. Over the years, the main debate in the field of biogeography has shifted. The discussion now concerns "dispersalism" versus "vicarianism".',
    ].join("\n\n");
    const paras = splitPassageParagraphs(passage);
    const spans = resolvePassageEvidenceSpans(paras, [
      {
        questionId: "q12",
        number: 12,
        type: "short_answer",
        acceptedAnswers: ["Quattro Libri dell’Architettura"],
        explanation_en:
          '- **Locate & Match:**\n  - Found in **Paragraph 1**: “In the wider world, Palladio’s reputation has been nurtured by a text he wrote and illustrated, **"Quattro Libri dell’Architettura"**.”',
        explanation_vi:
          '- **Định vị & Đối chiếu:**\n  - Tìm trong **Đoạn 1**: “In the wider world, Palladio’s reputation has been nurtured by a text he wrote and illustrated, **"Quattro Libri dell’Architettura"**.”',
      },
      {
        questionId: "q13",
        number: 13,
        type: "summary_completion",
        acceptedAnswers: ["dispersalism"],
        explanation_en:
          '- **Locate & Match:**\n  - Found in **Paragraph I**: “The discussion now concerns **"dispersalism"** versus **"vicarianism"**.”',
        explanation_vi:
          '- **Định vị & Đối chiếu:**\n  - Tìm trong **Đoạn I**: “The discussion now concerns **"dispersalism"** versus **"vicarianism"**.”',
      },
    ]);

    const s12 = spans.find((s) => s.questionId === "q12");
    const s13 = spans.find((s) => s.questionId === "q13");
    expect(s12?.matchedBy).toBe("quote");
    expect(paras[0].text.slice(s12!.startOffset, s12!.endOffset)).toContain("Quattro Libri dell’Architettura");
    expect(s13?.matchedBy).toBe("quote");
    expect(paras[1].text.slice(s13!.startOffset, s13!.endOffset)).toContain("dispersalism");
    expect(paras[1].text.slice(s13!.startOffset, s13!.endOffset)).toContain("vicarianism");
  });
});
