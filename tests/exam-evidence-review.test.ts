import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AnnotatablePassage } from "@/components/exam/annotatable-passage";
import { ListeningReviewTranscript } from "@/components/exam/listening-review-transcript";
import { QuestionGroupRenderer } from "@/components/exam/question-group-renderer";
import {
  condenseReviewExplanation,
  parseStructuredExplanation,
  resolvePassageEvidenceSpans,
  stripPassageInlineMarkdown,
} from "@/lib/exam-evidence";
import { splitPassageParagraphs } from "@/lib/test-groups";
import type { GradedTestResult } from "@/lib/test-grader";
import type { QuestionGroup, TestQuestion } from "@/lib/types";

const CARNEGIE_PASSAGE = [
  "The Scottish-born American industrialist and philanthropist Andrew Carnegie was born in 1835 in Scotland.",
  "With the invention of weaving machines, William Carnegie’s job disappeared, and eventually the family was forced into poverty. In 1848 the family left Scotland and settled in Pittsburgh, Pennsylvania, in the USA. William found a job in a cotton factory, but he soon quit to return to his home handloom, making linens and trying to sell them door-to-door. Andrew Carnegie also worked in the cotton factory, but after his father died in 1855, his strong desire to help take care of the family pushed him to educate himself. He became an avid reader, a theatergoer, and a lover of music.",
  "Paragraph C\nThomas A. Scott, superintendent of the western division of the Pennsylvania Railroad, made the eighteen-year-old his secretary. Carnegie was soon earning enough to buy a house for his mother.",
].join("\n\n");

describe("Sentence-level Reading evidence & focused inline review UI", () => {
  it("resolves exact character spans for verbatim quotes, paragraph-ref sentence scoring, and markdown passages", () => {
    const paragraphs = splitPassageParagraphs(CARNEGIE_PASSAGE);
    const spans = resolvePassageEvidenceSpans(paragraphs, [
      {
        questionId: "q1",
        number: 1,
        type: "note_completion",
        acceptedAnswers: ["father"],
        explanation_en:
          "In paragraph 2, the passage says “William found a job in a cotton factory, but he soon quit to return to his home handloom, making linens and trying to sell them door-to-door. Andrew Carnegie also worked in the cotton factory, but after his father died in 1855”. The detail needed for “found employment in the same workplace as his …” is father. The limit is “ONE WORD ONLY”.",
        explanation_vi:
          "Ở đoạn văn 2, bài viết nêu “William found a job in a cotton factory, but he soon quit to return to his home handloom, making linens and trying to sell them door-to-door. Andrew Carnegie also worked in the cotton factory, but after his father died in 1855”. Câu “found employment in the same workplace as his …” cần chi tiết father. Giới hạn của đề là “ONE WORD ONLY”.",
      },
      {
        questionId: "q2",
        number: 2,
        type: "note_completion",
        acceptedAnswers: ["music"],
        explanation_en:
          "In paragraph 2, the passage says “He became an avid reader, a theatergoer, and a lover of music”. The detail needed is music.",
      },
      {
        questionId: "q3",
        number: 3,
        type: "tfng",
        acceptedAnswers: ["TRUE"],
        prompt: "Carnegie earned enough money to purchase a home for his mother.",
        explanation_en:
          "Paragraph C notes that Carnegie earned enough income to buy a house for his mother, confirming TRUE.",
      },
    ]);

    expect(spans).toHaveLength(3);

    const p2Plain = stripPassageInlineMarkdown(paragraphs[1].text);
    expect(spans[0].matchedBy).toBe("quote");
    expect(spans[0].paragraphIndex).toBe(1);
    expect(p2Plain.slice(spans[0].startOffset, spans[0].endOffset)).toBe(
      "William found a job in a cotton factory, but he soon quit to return to his home handloom, making linens and trying to sell them door-to-door. Andrew Carnegie also worked in the cotton factory, but after his father died in 1855"
    );

    expect(spans[1].matchedBy).toBe("quote");
    expect(spans[1].paragraphIndex).toBe(1);
    expect(p2Plain.slice(spans[1].startOffset, spans[1].endOffset)).toBe(
      "He became an avid reader, a theatergoer, and a lover of music"
    );

    const p3Plain = stripPassageInlineMarkdown(paragraphs[2].text);
    expect(spans[2].matchedBy).toBe("sentence_score");
    expect(spans[2].paragraphIndex).toBe(2);
    expect(p3Plain.slice(spans[2].startOffset, spans[2].endOffset)).toBe(
      "Carnegie was soon earning enough to buy a house for his mother."
    );
  });

  it("preserves passage evidence quotes in review explanations so anaphoric sentences never dangle", () => {
    const verboseVi =
      "Ở đoạn văn 2, bài viết nêu “He became an avid reader, a theatergoer, and a lover of music”. Câu “educated himself through books, theatrical performances and …” cần chi tiết music. Giới hạn của đề là “ONE WORD ONLY”.";
    const cleanedVi = condenseReviewExplanation(verboseVi, true);
    expect(cleanedVi).toBe(
      "Ở đoạn văn 2, bài viết nêu “He became an avid reader, a theatergoer, and a lover of music”. Câu “educated himself through books, theatrical performances and …” cần chi tiết music."
    );
    expect(cleanedVi).not.toContain("Giới hạn của đề");

    // TFNG FALSE / NOT GIVEN must keep the exact quote so "Chi tiết trên / Chi tiết này" is always grounded
    const falseVi =
      "Ở đoạn văn 8, bài viết nêu “He refused to enter into any agreements with other companies”. Chi tiết trên trái với nhận định “In the 1890s Carnegie negotiated with his competitors.”, nên chọn FALSE.";
    expect(condenseReviewExplanation(falseVi, true)).toBe(falseVi);
    const parsedFalse = parseStructuredExplanation(condenseReviewExplanation(falseVi, true));
    expect(parsedFalse.paragraphLabel).toBe("Đoạn văn 8");
    expect(parsedFalse.quote).toBe("He refused to enter into any agreements with other companies");
    expect(parsedFalse.reasoning).toContain("Chi tiết trên trái với nhận định");

    // Empty prompt placeholder normalization
    const emptyPlaceholderVi =
      "Ở đoạn B, bài viết nêu “The gel-forming substance called agar which can be extracted from this species”. Câu “…” cần chi tiết agar. Giới hạn của đề là “NO MORE THAN THREE WORDS”.";
    expect(condenseReviewExplanation(emptyPlaceholderVi, true)).toBe(
      "Ở đoạn B, bài viết nêu “The gel-forming substance called agar which can be extracted from this species”. Đáp án cần điền là “agar”."
    );

    expect(condenseReviewExplanation("Thông tin nằm ở đầu đoạn B.", false)).toBe(
      "Thông tin nằm ở đầu đoạn B."
    );
  });

  it("auto-renders inline evidence sentences, [1]/[2] badges with data-annotation-ui, and preserves user highlights without extra evidence switches", () => {
    const paragraphs = splitPassageParagraphs(CARNEGIE_PASSAGE);
    const spans = resolvePassageEvidenceSpans(paragraphs, [
      {
        questionId: "q1",
        number: 1,
        type: "note_completion",
        acceptedAnswers: ["father"],
        explanation_en:
          "In paragraph 2, the passage says “Andrew Carnegie also worked in the cotton factory, but after his father died in 1855”.",
      },
      {
        questionId: "q2",
        number: 2,
        type: "note_completion",
        acceptedAnswers: ["music"],
        explanation_en:
          "In paragraph 2, the passage says “He became an avid reader, a theatergoer, and a lover of music”.",
      },
    ]);

    const visibleMarkup = renderToStaticMarkup(
      createElement(AnnotatablePassage, {
        sectionId: "p1",
        paragraphs,
        annotations: [
          {
            id: "user-ann-1",
            sectionId: "p1",
            paragraphIndex: 1,
            startOffset: 522,
            endOffset: 547,
            text: "He became an avid reader,",
            color: "amber",
          },
        ],
        textSizeClass: "text-sm",
        isEn: false,
        evidenceSpans: spans,
        activeEvidenceQuestion: 1,
        onClickEvidenceBadge: () => {},
        onAddAnnotations: () => {},
        onUpdateAnnotation: () => {},
        onDeleteAnnotation: () => {},
      })
    );

    expect(visibleMarkup).not.toContain('role="switch"');
    expect(visibleMarkup).toContain('data-evidence-span="true"');
    expect(visibleMarkup).toContain('data-annotation-ui="true" data-evidence-badge="1"');
    expect(visibleMarkup).toContain('data-annotation-ui="true" data-evidence-badge="2"');
    // Overlapping user highlight mark is preserved cleanly
    expect(visibleMarkup).toContain('data-annotation-id="user-ann-1"');
    expect(visibleMarkup).toContain("He became an avid reader,");

    const hiddenMarkup = renderToStaticMarkup(
      createElement(AnnotatablePassage, {
        sectionId: "p1",
        paragraphs,
        annotations: [],
        textSizeClass: "text-sm",
        isEn: false,
        evidenceSpans: spans,
        showEvidenceHighlights: false,
        onAddAnnotations: () => {},
        onUpdateAnnotation: () => {},
        onDeleteAnnotation: () => {},
      })
    );

    expect(hiddenMarkup).not.toContain('data-evidence-badge="1"');
  });

  it("renders focused inline review without bottom Answer Key drawer or trap button", () => {
    const questions: TestQuestion[] = [
      {
        id: "q1",
        number: 1,
        type: "note_completion",
        prompt: "found employment in the same workplace as his {{1}}",
        correctAnswers: ["father"],
        explanation_vi:
          "Ở đoạn văn 2, bài viết nêu “Andrew Carnegie also worked in the cotton factory, but after his father died in 1855”. Câu này cần từ father.",
        explanation_en: "In paragraph 2, the passage says “Andrew Carnegie also worked in the cotton factory, but after his father died in 1855”. The answer is father.",
      },
      {
        id: "q2",
        number: 2,
        type: "note_completion",
        prompt: "educated himself through books, theatrical performances and {{2}}",
        correctAnswers: ["music"],
        explanation_vi: "Bài viết nêu rõ music.",
        explanation_en: "The passage mentions music.",
      },
    ];

    const group: QuestionGroup = {
      id: "p1-g1",
      questionRange: { start: 1, end: 2 },
      type: "note_completion",
      questionIds: ["q1", "q2"],
      sharedContent: {
        kind: "notes",
        notes: {
          title: "Carnegie's Life",
          sections: [
            {
              heading: "1835–1855",
              bullets: [
                "found employment in the same workplace as his {{1}}",
                "educated himself through books, theatrical performances and {{2}}",
              ],
            },
          ],
        },
      },
    };

    const graded: GradedTestResult = {
      rawScore: 1,
      maxScore: 2,
      accuracyPercent: 50,
      isFullIeltsTest: false,
      bandScore: null,
      breakdownByType: { note_completion: { correct: 1, total: 2 } },
      details: [
        {
          questionId: "q1",
          number: 1,
          type: "note_completion",
          userAnswer: "",
          acceptedAnswers: ["father"],
          isCorrect: false,
          explanation_vi: questions[0].explanation_vi,
          explanation_en: questions[0].explanation_en,
        },
        {
          questionId: "q2",
          number: 2,
          type: "note_completion",
          userAnswer: "music",
          acceptedAnswers: ["music"],
          isCorrect: true,
          explanation_vi: questions[1].explanation_vi,
          explanation_en: questions[1].explanation_en,
        },
      ],
    };

    const markup = renderToStaticMarkup(
      createElement(QuestionGroupRenderer, {
        group,
        questions,
        answers: { q1: "", q2: "music" },
        flagged: {},
        graded,
        isEn: true,
        onAnswerChange: () => {},
        onAnswersPatch: () => {},
        onToggleFlag: () => {},
        onLocateEvidence: () => {},
        canLocateEvidence: true,
        matchedEvidenceQuestionIds: new Set(["q1"]),
      })
    );

    // Clickable colored number buttons jumping directly to evidence
    expect(markup).toMatch(/<button type="button"[^>]*aria-label="View evidence in passage · Question 1"[^>]*bg-red-800[^>]*>1<\/button>/);
    expect(markup).toMatch(/<button type="button"[^>]*aria-label="View evidence in passage · Question 2"[^>]*bg-emerald-600[^>]*>2<\/button>/);
    // Inline Answer + collapsible Explain more (closed by default, no trap button)
    expect(markup).toContain("Answer:");
    expect(markup).toContain("father");
    expect(markup).toContain("Explain more");
    expect(markup).toContain("<details");
    expect(markup).not.toMatch(/<details[^>]*\sopen(?:\s|=|>)/);
    expect(markup).not.toContain("What&#x27;s the trap");
    // Bottom drawer is completely removed
    expect(markup).not.toContain("Answer Key &amp; Explanations");
    expect(markup).not.toContain("Đáp án &amp; Giải thích chi tiết");
    // Review explanation keeps BOTH the verbatim passage evidence quote AND reasoning
    expect(markup).toContain("The answer is father.");
    expect(markup).toContain("Andrew Carnegie also worked in the cotton factory");
    expect(markup).toContain("Evidence (Paragraph 2):");
    expect(markup).toContain("Locate in passage");
  });

  it("auto-highlights Reading evidence cleanly without ring-2 boxes on user highlights, with Correct/Wrong/NG badges", () => {
    const paragraphs = splitPassageParagraphs(CARNEGIE_PASSAGE);
    const spans = resolvePassageEvidenceSpans(paragraphs, [
      {
        questionId: "q1",
        number: 1,
        type: "note_completion",
        acceptedAnswers: ["father"],
        isCorrect: false,
        explanation_en:
          "In paragraph 2, the passage says “Andrew Carnegie also worked in the cotton factory, but after his father died in 1855”.",
      },
      {
        questionId: "q2",
        number: 2,
        type: "tfng",
        acceptedAnswers: ["NOT GIVEN"],
        isCorrect: true,
        explanation_en:
          "In paragraph 2, the passage says “He became an avid reader, a theatergoer, and a lover of music”.",
      },
    ]);

    const markup = renderToStaticMarkup(
      createElement(AnnotatablePassage, {
        sectionId: "p1",
        paragraphs,
        annotations: [
          {
            id: "ann-overlap",
            sectionId: "p1",
            paragraphIndex: 1,
            startOffset: 379,
            endOffset: 396,
            text: "Andrew Carnegie a",
            color: "sky",
          },
        ],
        textSizeClass: "text-sm",
        isEn: false,
        evidenceSpans: spans,
        activeEvidenceQuestion: 1,
        onClickEvidenceBadge: () => {},
        onAddAnnotations: () => {},
        onUpdateAnnotation: () => {},
        onDeleteAnnotation: () => {},
      })
    );

    // No redundant evidence mode switch; user highlight toggle still available when user has highlights
    expect(markup).not.toContain("Câu đang xem");
    expect(markup).toContain("Highlight của tôi (1)");
    // Overlapping user highlight MUST NOT get a green ring-2 box
    expect(markup).toContain('data-annotation-id="ann-overlap"');
    expect(markup).not.toContain("ring-2 ring-emerald-500");
    // Correct/Wrong & NG badges distinguish question states clearly
    expect(markup).toContain('data-evidence-badge="1" data-evidence-status="wrong"');
    expect(markup).toContain('data-evidence-badge="2" data-evidence-status="correct" data-evidence-ng="true"');
    expect(markup).toContain("2 · NG");
  });

  it("auto-highlights Listening review transcript with clickable Correct/Wrong badges", () => {
    const html = renderToStaticMarkup(
      createElement(ListeningReviewTranscript, {
        cues: [
          { id: "c1", speaker: "Woman", text: "The library opens at nine.", startTime: 0, endTime: 4 },
          { id: "c2", speaker: "Man", text: "The annual fee is twenty pounds.", startTime: 5, endTime: 9 },
        ],
        details: [
          {
            questionId: "lq1",
            number: 1,
            type: "note_completion",
            userAnswer: "9",
            acceptedAnswers: ["9"],
            isCorrect: true,
            explanation_vi: "",
            explanation_en: "",
            evidence: [{ transcriptId: "c1", text: "", startTime: 0, endTime: 4 }],
          },
          {
            questionId: "lq2",
            number: 2,
            type: "note_completion",
            userAnswer: "15",
            acceptedAnswers: ["20"],
            isCorrect: false,
            explanation_vi: "",
            explanation_en: "",
            evidence: [{ transcriptId: "c2", text: "", startTime: 5, endTime: 9 }],
          },
        ],
        playerRef: { current: null },
        isEn: false,
        focusMode: false,
        activeQuestionNumber: 2,
        onSelectQuestion: () => {},
        onListen: () => {},
      })
    );

    expect(html).not.toContain("Tô dẫn chứng");
    expect(html).toContain('<button type="button" data-evidence-badge="1" data-evidence-status="correct"');
    expect(html).toContain('<button type="button" data-evidence-badge="2" data-evidence-status="wrong"');
  });

  it("renders inline-prefixed Listening dialogue (AGENT:/CLIENT:) as separate speaker turns without duplicate prefixes", () => {
    const html = renderToStaticMarkup(
      createElement(ListeningReviewTranscript, {
        cues: [
          { id: "d1", speaker: "SPEAKER", text: "AGENT: Hello, thank you for calling Iris Rentals.", startTime: 0, endTime: 4 },
          { id: "d2", speaker: "SPEAKER", text: "How can I help you?", startTime: 4, endTime: 6 },
          { id: "d3", speaker: "SPEAKER", text: "CLIENT: Yes, hello there.", startTime: 6.5, endTime: 9 },
          { id: "d4", speaker: "SPEAKER", text: "AGENT: Oh yes.", startTime: 9.5, endTime: 11 },
        ],
        details: [
          {
            questionId: "dq1",
            number: 1,
            type: "note_completion",
            userAnswer: "Iris",
            acceptedAnswers: ["Iris"],
            isCorrect: true,
            explanation_vi: "",
            explanation_en: "",
            evidence: [{ transcriptId: "d1", text: "", startTime: 0, endTime: 4 }],
          },
        ],
        playerRef: { current: null },
        isEn: false,
        focusMode: false,
        onListen: () => {},
      })
    );

    expect(html).not.toContain("data-transcript-paragraph");
    expect(html).toContain('data-transcript-turn="true" data-speaker="AGENT"');
    expect(html).toContain('data-transcript-turn="true" data-speaker="CLIENT"');
    expect(html).not.toContain("AGENT: Hello");
    expect(html).not.toContain("CLIENT: Yes");
    expect(html).toContain("Hello, thank you for calling Iris Rentals.");
    expect(html).toContain("How can I help you?");
    expect(html).toContain('data-review-cue="d1"');
    expect(html).toContain('data-review-cue="d2"');
    expect(html).toContain('data-evidence-badge="1"');
  });
});
