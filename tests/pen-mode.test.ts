import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { QuestionGroupRenderer } from "@/components/exam/question-group-renderer";
import type { QuestionGroup, TestQuestion } from "@/lib/types";
import {
  buildCharAnchorKey,
  buildHighlighterPath,
  buildPenRibbonPath,
  buildPenStorageKey,
  buildStrokeRenderRuns,
  DEFAULT_HIGHLIGHTER_SIZE,
  DEFAULT_PEN_SIZE,
  HIGHLIGHTER_COLORS,
  isHorizontalUnderlineStroke,
  loadPenStrokes,
  normalizePoint,
  PEN_COLORS,
  resolveStrokeBox,
  resolveStrokeFontScale,
  savePenStrokes,
  shouldAppendPoint,
  strokeIntersectsEraser,
  type AnchorBox,
  type CharAnchorPoint,
  type PenStroke,
} from "@/lib/pen-strokes";

describe("Pen / Apple Pencil Mode — Geometry, Eraser, Persistence & Exam UI Contracts", () => {
  const root = process.cwd();

  describe("1. Normalized coordinates & smooth SVG path generation", () => {
    it("normalizes and clamps pointer coordinates relative to passage container dimensions", () => {
      const rect = { left: 100, top: 200, width: 500, height: 1000 };
      expect(normalizePoint(350, 700, rect, 0.72)).toEqual({
        x: 0.5,
        y: 0.5,
        p: 0.72,
      });
      // Clamps out-of-bounds coordinates safely inside [0..1]
      expect(normalizePoint(50, 1400, rect, 0)).toEqual({
        x: 0,
        y: 1,
      });
      expect(normalizePoint(300, 400, { left: 0, top: 0, width: 0, height: 500 })).toBeNull();
    });

    it("filters micro-jitter points using pixel-space distance threshold", () => {
      const p0 = { x: 0.5, y: 0.5 };
      const tiny = { x: 0.5005, y: 0.5002 }; // 0.5px on 1000px container
      const moved = { x: 0.505, y: 0.505 }; // ~7px on 1000px container
      expect(shouldAppendPoint(p0, tiny, 1000, 1000, 1.5)).toBe(false);
      expect(shouldAppendPoint(p0, moved, 1000, 1000, 1.5)).toBe(true);
    });

    it("builds pressure-aware closed SVG ribbon paths for pen taps and curves", () => {
      const singleDot = buildPenRibbonPath([{ x: 0.25, y: 0.4, p: 0.6 }], 600, 1200, DEFAULT_PEN_SIZE);
      expect(singleDot).toContain("M ");
      expect(singleDot).toContain("A ");
      expect(singleDot.endsWith("Z")).toBe(true);

      const curve = buildPenRibbonPath(
        [
          { x: 0.1, y: 0.2, p: 0.2 },
          { x: 0.2, y: 0.22, p: 0.5 },
          { x: 0.35, y: 0.25, p: 0.9 },
          { x: 0.5, y: 0.21, p: 0.4 },
        ],
        600,
        1200,
        DEFAULT_PEN_SIZE
      );
      expect(curve).toContain("Q ");
      expect(curve).toContain("A ");
      expect(curve.endsWith("Z")).toBe(true);
    });

    it("builds smooth quadratic Bézier SVG paths for highlighter strokes", () => {
      const dab = buildHighlighterPath([{ x: 0.2, y: 0.3 }], 500, 800);
      expect(dab).toMatch(/^M 100 240 L 100\.1 240$/);

      const smooth = buildHighlighterPath(
        [
          { x: 0.1, y: 0.2 },
          { x: 0.3, y: 0.2 },
          { x: 0.5, y: 0.21 },
        ],
        500,
        800
      );
      expect(smooth).toContain("M ");
      expect(smooth).toContain("Q ");
      expect(smooth).toContain("L ");
    });
  });

  describe("2. Eraser hit-testing", () => {
    const horizontalStroke: PenStroke = {
      id: "pen-1",
      tool: "pen",
      color: "red",
      size: DEFAULT_PEN_SIZE,
      points: [
        { x: 0.1, y: 0.5 },
        { x: 0.5, y: 0.5 },
      ],
    };

    it("detects crossing eraser drags and ignores distant drags", () => {
      // Stroke spans (50, 500) -> (250, 500) on 500x1000 surface
      expect(
        strokeIntersectsEraser(
          horizontalStroke,
          { x: 150, y: 480 },
          { x: 150, y: 520 },
          500,
          1000
        )
      ).toBe(true);

      // Far above the stroke -> miss
      expect(
        strokeIntersectsEraser(
          horizontalStroke,
          { x: 150, y: 300 },
          { x: 200, y: 310 },
          500,
          1000
        )
      ).toBe(false);
    });

    it("accounts for wider highlighter stroke thickness when erasing", () => {
      const highlightStroke: PenStroke = {
        id: "hl-1",
        tool: "highlighter",
        color: "yellow",
        size: DEFAULT_HIGHLIGHTER_SIZE,
        points: [
          { x: 0.2, y: 0.2 },
          { x: 0.6, y: 0.2 },
        ],
      };
      // 18px above stroke center: hits because eraserRadius(12) + size/2(9) = 21px
      expect(
        strokeIntersectsEraser(
          highlightStroke,
          { x: 200, y: 182 },
          { x: 210, y: 182 },
          500,
          1000
        )
      ).toBe(true);
    });
  });

  describe("3. Per-testId & per-passageIndex localStorage persistence", () => {
    it("isolates storage keys per testId and passageIndex and handles corrupt data gracefully", () => {
      const backing = new Map<string, string>();
      const memoryStorage: Pick<Storage, "getItem" | "setItem" | "removeItem"> = {
        getItem: (k) => backing.get(k) ?? null,
        setItem: (k, v) => {
          backing.set(k, v);
        },
        removeItem: (k) => {
          backing.delete(k);
        },
      };

      const keyP0 = buildPenStorageKey("cambridge-20-t1", 0);
      const keyP1 = buildPenStorageKey("cambridge-20-t1", 1);
      expect(keyP0).not.toBe(keyP1);

      const sample: PenStroke[] = [
        {
          id: "s1",
          tool: "pen",
          color: "blue",
          size: DEFAULT_PEN_SIZE,
          points: [
            { x: 0.1, y: 0.2, p: 0.5 },
            { x: 0.4, y: 0.2, p: 0.7 },
          ],
        },
      ];

      expect(savePenStrokes(keyP0, sample, memoryStorage)).toBe(true);
      expect(loadPenStrokes(keyP0, memoryStorage)).toEqual(sample);
      expect(loadPenStrokes(keyP1, memoryStorage)).toEqual([]);

      // Clearing empties key cleanly
      expect(savePenStrokes(keyP0, [], memoryStorage)).toBe(true);
      expect(backing.has(keyP0)).toBe(false);

      // Corrupted JSON never throws
      backing.set(keyP1, "{bad-json");
      expect(loadPenStrokes(keyP1, memoryStorage)).toEqual([]);
    });

    it("keeps anchored strokes locked to their paragraph/question block when submit shifts layout", () => {
      const stroke: PenStroke = {
        id: "anchored-1",
        tool: "highlighter",
        color: "yellow",
        size: DEFAULT_HIGHLIGHTER_SIZE,
        anchorId: "q:q2:body",
        anchorW: 480,
        anchorH: 120,
        points: [
          { x: 0.1, y: 0.5 },
          { x: 0.6, y: 0.5 },
        ],
      };

      // Before submit: Q2 sits at top=150 inside a 1000px questions column
      const beforeBoxes: Record<string, AnchorBox> = {
        "q:q2:body": { left: 16, top: 150, width: 480, height: 120 },
      };
      const beforeBox = resolveStrokeBox(stroke, { width: 512, height: 1000 }, beforeBoxes);
      expect(beforeBox).toEqual({ left: 16, top: 150, width: 480, height: 120 });

      // After submit: Q1 explanation pushes Q2 down by +140px (top=290) and total column grows to 2400px,
      // and even if an inline badge wraps Q2's bottom line (+24px height) at the same width,
      // the stroke moves exact +140px with Q2 and does NOT stretch vertically!
      const afterBoxes: Record<string, AnchorBox> = {
        "q:q2:body": { left: 16, top: 290, width: 480, height: 144 },
      };
      const afterBox = resolveStrokeBox(stroke, { width: 512, height: 2400 }, afterBoxes);
      expect(afterBox).toEqual({ left: 16, top: 290, width: 480, height: 120 });

      const afterPath = buildHighlighterPath(
        stroke.points,
        afterBox.width,
        afterBox.height,
        afterBox.left,
        afterBox.top
      );
      // 16 + 0.1*480 = 64, 290 + 0.5*120 = 350 (exact +140px shift from 150 + 60 = 210)
      expect(afterPath).toBe("M 64 350 L 304 350");

      // Eraser hit-testing works accurately with anchor offsets
      expect(
        strokeIntersectsEraser(
          stroke,
          { x: 180, y: 340 },
          { x: 180, y: 360 },
          afterBox.width,
          afterBox.height,
          12,
          afterBox.left,
          afterBox.top
        )
      ).toBe(true);

      // When container width changes (split-pane resize), height scales proportionally
      const resizedBoxes: Record<string, AnchorBox> = {
        "q:q2:body": { left: 16, top: 290, width: 360, height: 160 },
      };
      expect(resolveStrokeBox(stroke, { width: 400, height: 2600 }, resizedBoxes)).toEqual({
        left: 16,
        top: 290,
        width: 360,
        height: 160,
      });
    });

    it("tracks exact character-anchored strokes through inline reflow (e.g. post-submit Answer/Evidence badges)", () => {
      const stroke: PenStroke = {
        id: "char-1",
        tool: "pen",
        color: "red",
        size: DEFAULT_PEN_SIZE,
        anchorId: "para:1",
        anchorCharOffset: 120,
        points: [
          { x: -18, y: 0 },
          { x: 18, y: 0 },
        ],
      };

      const key = buildCharAnchorKey("para:1", 120);
      const beforeChars: Record<string, CharAnchorPoint> = {
        [key]: { x: 240, y: 180 },
      };
      // After submit, inline [1] badge pushes that word right by +95px and down onto next line (+28px)
      const afterChars: Record<string, CharAnchorPoint> = {
        [key]: { x: 335, y: 208 },
      };

      const beforeBox = resolveStrokeBox(stroke, { width: 600, height: 1200 }, {}, beforeChars);
      const afterBox = resolveStrokeBox(stroke, { width: 600, height: 1350 }, {}, afterChars);
      expect(beforeBox).toEqual({ left: 240, top: 180, width: 1, height: 1 });
      expect(afterBox).toEqual({ left: 335, top: 208, width: 1, height: 1 });

      const afterHighlightPath = buildHighlighterPath(
        stroke.points,
        afterBox.width,
        afterBox.height,
        afterBox.left,
        afterBox.top
      );
      expect(afterHighlightPath).toBe("M 317 208 L 353 208");
      expect(
        strokeIntersectsEraser(
          stroke,
          { x: 335, y: 200 },
          { x: 335, y: 216 },
          afterBox.width,
          afterBox.height,
          12,
          afterBox.left,
          afterBox.top
        )
      ).toBe(true);
    });

    it("provides 3 pen colors and 3 highlighter colors", () => {
      expect(PEN_COLORS.map((c) => c.id)).toEqual(["red", "blue", "black"]);
      expect(HIGHLIGHTER_COLORS.map((c) => c.id)).toEqual(["yellow", "green", "pink"]);
    });
  });

  describe("4. iPadOS Safari, Dark/Light mode & TestEngineClient integration contracts", () => {
    it("implements iPadOS Safari stylus handling, palm rejection, multiply blending, and passage-only scope", () => {
      const surfaceSrc = fs.readFileSync(
        path.join(root, "src/components/exam/pen-drawing-surface.tsx"),
        "utf8"
      );
      const engineSrc = fs.readFileSync(
        path.join(root, "src/components/test-engine-client.tsx"),
        "utf8"
      );
      const cssSrc = fs.readFileSync(
        path.join(root, "src/app/globals.css"),
        "utf8"
      );

      const passageSrc = fs.readFileSync(
        path.join(root, "src/components/exam/annotatable-passage.tsx"),
        "utf8"
      );
      const rendererSrc = fs.readFileSync(
        path.join(root, "src/components/exam/question-group-renderer.tsx"),
        "utf8"
      );

      // Anchor markers exist on Passage paragraphs and Question bodies (separate from post-submit review)
      expect(passageSrc).toContain('data-pen-anchor={`para:${para.index}`}');
      expect(rendererSrc).toContain('data-pen-anchor={`q:${q.id}:body`}');
      expect(rendererSrc).toContain('data-pen-anchor={`grp:${group.id}:notes-${sIdx}-h`}');
      expect(rendererSrc).toContain('data-pen-ignore-text="true"');
      expect(surfaceSrc).toContain("caretRangeFromPoint");
      expect(surfaceSrc).toContain("anchorCharOffset");

      // iPadOS Safari user-select & callout suppression (while keeping form inputs typeable)
      expect(cssSrc).toContain(".pen-mode-surface");
      expect(cssSrc).toContain("-webkit-user-select: none");
      expect(cssSrc).toContain("-webkit-touch-callout: none");
      expect(cssSrc).toContain(":not(input):not(textarea)");

      // Non-passive touchstart / touchmove with touchType === 'stylus' & pan-y touch-action
      expect(surfaceSrc).toContain('touchAction: palmRejection ? "pan-y" : "none"');
      expect(surfaceSrc).toContain('touch?.touchType === "stylus"');
      expect(surfaceSrc).toContain('addEventListener("touchstart", handleTouchStart, { passive: false })');
      expect(surfaceSrc).toContain('addEventListener("touchmove", handleTouchMove, { passive: false })');

      // Highlighter multiply blend in light mode & ~0.35 opacity in dark mode
      expect(surfaceSrc).toContain("mix-blend-multiply");
      expect(surfaceSrc).toContain("dark:opacity-35");

      // Smart stylus toast, Palm Rejection toggle, and interactive answer control passthrough
      expect(surfaceSrc).toContain('e.pointerType !== "pen"');
      expect(surfaceSrc).toContain("Phát hiện bút cảm ứng");
      expect(surfaceSrc).toContain("Chỉ nhận bút");
      expect(surfaceSrc).toContain("allowInteractiveControls");

      // Absolute overlay inside both Passage & Questions panes with shared controller & toolbar
      expect(surfaceSrc).toContain("absolute inset-0 z-20");
      // Regression guard: storage reload & registration effects must depend on stable callbacks, never the whole controller object
      expect(surfaceSrc).not.toContain("[storageKey, persist, controller, resolvedSurfaceId]");
      expect(surfaceSrc).not.toContain("[controller, resolvedSurfaceId, handleUndo, handleClear]");
      expect(surfaceSrc).toContain("[storageKey, persist, notifySurfaceMutation, resolvedSurfaceId]");
      expect(surfaceSrc).toContain("[registerSurface, resolvedSurfaceId, handleUndo, handleClear]");
      expect(engineSrc).toContain("usePenModeController");
      expect(engineSrc).toContain("PenModeToolbar");
      expect(engineSrc).toContain('surfaceId="passage"');
      expect(engineSrc).toContain('surfaceId="questions"');
      expect(engineSrc).toContain("allowInteractiveControls");
      expect(engineSrc).toContain("Chế độ bút");
      expect(engineSrc).toContain("const [penMode, setPenMode] = useState(false)");
    });
  });

  describe("5. iPadOS Scribble-immune gap-filling pills, stylus/finger separation & reliable dismiss", () => {
    const noop = () => {};
    const summaryGroup: QuestionGroup = {
      id: "grp-summary",
      type: "summary_completion",
      questionRange: { start: 1, end: 2 },
      questionIds: ["q1", "q2"],
      instruction: "Complete the summary below.",
      sharedContent: {
        kind: "summary",
        text: "The temple was built in {{1}} using local {{2}}.",
      },
    };
    const summaryQuestions: TestQuestion[] = [
      {
        id: "q1",
        number: 1,
        type: "summary_completion",
        prompt: "Built in {{1}}",
        correctAnswers: ["1890"],
        explanation_vi: "",
        explanation_en: "",
      },
      {
        id: "q2",
        number: 2,
        type: "summary_completion",
        prompt: "Using local {{2}}",
        correctAnswers: ["stone"],
        explanation_vi: "",
        explanation_en: "",
      },
    ];

    const shortAnswerGroup: QuestionGroup = {
      id: "grp-short",
      type: "short_answer",
      questionRange: { start: 3, end: 3 },
      questionIds: ["q3"],
      instruction: "Answer the question below.",
    };
    const shortAnswerQuestions: TestQuestion[] = [
      {
        id: "q3",
        number: 3,
        type: "short_answer",
        prompt: "What material was used?",
        correctAnswers: ["limestone"],
        explanation_vi: "",
        explanation_en: "",
      },
    ];

    const diagramGroup: QuestionGroup = {
      id: "grp-diagram",
      type: "map_labelling",
      questionRange: { start: 4, end: 4 },
      questionIds: ["q4"],
      instruction: "Label the diagram below.",
      diagram: {
        imageUrl: "/diagrams/sample.png",
        alt: "Sample diagram",
        hotspots: [{ questionId: "q4", questionNumber: 4, xPercent: 40, yPercent: 50 }],
      },
    };
    const diagramQuestions: TestQuestion[] = [
      {
        id: "q4",
        number: 4,
        type: "map_labelling",
        prompt: "Top chamber",
        correctAnswers: ["valve"],
        explanation_vi: "",
        explanation_en: "",
      },
    ];

    it("keeps normal <input> controls when Pen Mode is OFF", () => {
      const html = renderToStaticMarkup(
        createElement(QuestionGroupRenderer, {
          group: summaryGroup,
          questions: summaryQuestions,
          answers: { q1: "1890", q2: "" },
          flagged: {},
          graded: null,
          isEn: false,
          penMode: false,
          onAnswerChange: noop,
          onAnswersPatch: noop,
          onToggleFlag: noop,
        })
      );
      expect(html).toContain("<input");
      expect(html).not.toContain('data-pen-gap-trigger="true"');
    });

    it("renders ZERO live <input> elements across inline gap-fill, short answer & diagram hotspots while Pen Mode is ON and idle", () => {
      const summaryHtml = renderToStaticMarkup(
        createElement(QuestionGroupRenderer, {
          group: summaryGroup,
          questions: summaryQuestions,
          answers: { q1: "1890", q2: "" },
          flagged: {},
          graded: null,
          isEn: false,
          penMode: true,
          penEditingSlotKey: null,
          onAnswerChange: noop,
          onAnswersPatch: noop,
          onToggleFlag: noop,
        })
      );
      expect(summaryHtml).not.toContain("<input");
      expect(summaryHtml).toContain('data-pen-gap-trigger="true"');
      expect(summaryHtml).toContain('data-pen-gap-slot="q1"');
      expect(summaryHtml).toContain('data-pen-gap-slot="q2"');
      expect(summaryHtml).toContain("1890");
      expect(summaryHtml).toContain("Nhập đáp án");

      const shortHtml = renderToStaticMarkup(
        createElement(QuestionGroupRenderer, {
          group: shortAnswerGroup,
          questions: shortAnswerQuestions,
          answers: { q3: "limestone" },
          flagged: {},
          graded: null,
          isEn: true,
          penMode: true,
          penEditingSlotKey: null,
          onAnswerChange: noop,
          onAnswersPatch: noop,
          onToggleFlag: noop,
        })
      );
      expect(shortHtml).not.toContain("<input");
      expect(shortHtml).toContain('data-pen-gap-trigger="true"');
      expect(shortHtml).toContain("limestone");
      // Short answer prompt must not use <label htmlFor> in Pen Mode so stylus taps never trigger a synthetic click
      expect(shortHtml).not.toContain('for="input-q3"');

      const diagramHtml = renderToStaticMarkup(
        createElement(QuestionGroupRenderer, {
          group: diagramGroup,
          questions: diagramQuestions,
          answers: { q4: "valve" },
          flagged: {},
          graded: null,
          isEn: true,
          penMode: true,
          penEditingSlotKey: null,
          onAnswerChange: noop,
          onAnswersPatch: noop,
          onToggleFlag: noop,
        })
      );
      expect(diagramHtml).not.toContain("<input");
      expect(diagramHtml).toContain('data-pen-gap-slot="hotspot:q4"');
      expect(diagramHtml).toContain('data-pen-gap-slot="q4"');
    });

    it("mounts ONLY the single active <input> with enterKeyHint=done & Done button while keeping sibling blanks as Scribble-immune pills", () => {
      const html = renderToStaticMarkup(
        createElement(QuestionGroupRenderer, {
          group: summaryGroup,
          questions: summaryQuestions,
          answers: { q1: "1890", q2: "" },
          flagged: {},
          graded: null,
          isEn: false,
          penMode: true,
          penEditingSlotKey: "q1",
          onAnswerChange: noop,
          onAnswersPatch: noop,
          onToggleFlag: noop,
        })
      );
      // q1 is mounted as a live <input> inside data-pen-gap-editor with Done button
      expect(html).toContain('data-pen-gap-editor="true"');
      expect(html).toContain('data-pen-gap-input="q1"');
      expect(html.toLowerCase()).toContain('enterkeyhint="done"');
      expect(html).toContain('aria-label="Xong"');
      // Only 1 <input> exists in the whole group; q2 remains a Scribble-immune display pill
      expect(html.match(/<input\b/g)?.length).toBe(1);
      expect(html).toContain('data-pen-gap-slot="q2"');
      expect(html).not.toContain('data-pen-gap-slot="q1"');
    });

    it("enforces synchronous flushSync focus, stylus-only blocking on gap controls, and outside-tap blur/dismiss contracts", () => {
      const surfaceSrc = fs.readFileSync(
        path.join(root, "src/components/exam/pen-drawing-surface.tsx"),
        "utf8"
      );
      const engineSrc = fs.readFileSync(
        path.join(root, "src/components/test-engine-client.tsx"),
        "utf8"
      );
      const rendererSrc = fs.readFileSync(
        path.join(root, "src/components/exam/question-group-renderer.tsx"),
        "utf8"
      );
      const navSrc = fs.readFileSync(
        path.join(root, "src/lib/exam-navigation.ts"),
        "utf8"
      );

      // PenDrawingSurface blurs active form controls & intercepts stylus on gap triggers/editors before drawing
      expect(surfaceSrc).toContain("function blurActiveFormControl");
      expect(surfaceSrc).toContain('GAP_TRIGGER_SELECTOR = \'[data-pen-gap-trigger="true"]\'');
      expect(surfaceSrc).toContain('GAP_EDITOR_SELECTOR = \'[data-pen-gap-editor="true"]\'');
      expect(surfaceSrc).toContain("onDismissActiveInput?: () => void");
      expect(surfaceSrc).toContain("dismissActiveTextInput()");

      // QuestionGroupRenderer ignores pen pointerType clicks on display pills
      expect(rendererSrc).toContain('triggerEl?.dataset.lastPointerType === "pen"');

      // TestEngineClient uses flushSync for synchronous iPadOS keyboard focus & auto-dismisses on stylus/outside tap
      expect(engineSrc).toContain('import { flushSync } from "react-dom"');
      expect(engineSrc).toContain("handleOpenPenGapEdit");
      expect(engineSrc).toContain("dismissPenGapEditSync");
      expect(engineSrc).toContain("onDismissActiveInput={dismissPenGapEditSync}");
      expect(engineSrc).toContain('document.addEventListener("pointerdown", handleOutsidePointerDown, true)');
      expect(engineSrc).toContain("penEditingSlotKey={penEditingSlotKey}");

      // Question navigator jump supports Pen Mode gap-fill display pills
      expect(navSrc).toContain('button[data-pen-gap-trigger="true"]:not([disabled])');
    });
  });

  describe("6. Font-size scaling (A- / A / A+) & multi-word line-wrap reflow on iPadOS Safari", () => {
    it("scales single-word circles proportionally when switching A+ (17.5px) to A- (14px)", () => {
      const circleStroke: PenStroke = {
        id: "circle-1550",
        tool: "pen",
        color: "red",
        size: DEFAULT_PEN_SIZE,
        anchorId: "para:1",
        anchorCharOffset: 220,
        anchorFontSize: 17.5,
        points: [
          { x: -20, y: 0 },
          { x: 0, y: -15 },
          { x: 20, y: 0 },
          { x: 0, y: 15 },
        ],
      };

      const key = buildCharAnchorKey("para:1", 220);
      const scaleAtSmall = resolveStrokeFontScale(circleStroke, { "para:1": 14 });
      expect(scaleAtSmall).toBe(0.8);

      const boxAtSmall = resolveStrokeBox(
        circleStroke,
        { width: 600, height: 1000 },
        {},
        { [key]: { x: 180, y: 260 } },
        { "para:1": 14 }
      );
      expect(boxAtSmall).toEqual({ left: 180, top: 260, width: 0.8, height: 0.8 });

      const runs = buildStrokeRenderRuns(
        circleStroke,
        { width: 600, height: 1000 },
        {},
        { [key]: { x: 180, y: 260 } },
        { "para:1": 14 }
      );
      expect(runs).toHaveLength(1);
      expect(runs[0].box).toEqual({ left: 180, top: 260, width: 0.8, height: 0.8 });
      expect(runs[0].size).toBe(2.1); // 2.6 * 0.8 = 2.08 -> 2.1
    });

    it("splits multi-word underlines across line breaks when switching A+ -> A- and stitches them back at A+", () => {
      const underlineStroke: PenStroke = {
        id: "underline-moore",
        tool: "pen",
        color: "red",
        size: DEFAULT_PEN_SIZE,
        anchorId: "para:0",
        anchorCharOffset: 10,
        anchorFontSize: 17.5,
        points: [
          { x: -10, y: 10 },
          { x: 10, y: 10 },
        ],
        segments: [
          {
            charOffset: 10, // "first"
            points: [
              { x: -15, y: 10 },
              { x: 15, y: 10 },
            ],
          },
          {
            charOffset: 20, // "introduced"
            points: [
              { x: -30, y: 10 },
              { x: 30, y: 10 },
            ],
          },
          {
            charOffset: 35, // "Maryland"
            points: [
              { x: -25, y: 10 },
              { x: 25, y: 10 },
            ],
          },
        ],
      };

      // At A+ (17.5px): all 3 words sit on the same line (y = 200) -> 1 seamless stitched run
      const sameLineAnchors: Record<string, CharAnchorPoint> = {
        [buildCharAnchorKey("para:0", 10)]: { x: 60, y: 200 },
        [buildCharAnchorKey("para:0", 20)]: { x: 120, y: 200 },
        [buildCharAnchorKey("para:0", 35)]: { x: 190, y: 200 },
      };
      const runsAtLg = buildStrokeRenderRuns(
        underlineStroke,
        { width: 600, height: 1000 },
        {},
        sameLineAnchors,
        { "para:0": 17.5 }
      );
      expect(runsAtLg).toHaveLength(1);
      expect(runsAtLg[0].points).toHaveLength(6);

      // At A- (14px): "first" wraps to end of Line 4 (x=510, y=140), while "introduced" & "Maryland" sit on Line 5 (y=164)
      const wrappedAnchors: Record<string, CharAnchorPoint> = {
        [buildCharAnchorKey("para:0", 10)]: { x: 510, y: 140 },
        [buildCharAnchorKey("para:0", 20)]: { x: 55, y: 164 },
        [buildCharAnchorKey("para:0", 35)]: { x: 112, y: 164 },
      };
      const runsAtSm = buildStrokeRenderRuns(
        underlineStroke,
        { width: 600, height: 1000 },
        {},
        wrappedAnchors,
        { "para:0": 14 }
      );
      expect(runsAtSm).toHaveLength(2);
      // Run 1 ("first" on Line 4): y = 140 + 10*0.8 = 148, x = [498, 522]
      expect(runsAtSm[0].points).toEqual([
        { x: 498, y: 148 },
        { x: 522, y: 148 },
      ]);
      // Run 2 ("introduced" + "Maryland" stitched on Line 5): y = 164 + 10*0.8 = 172
      expect(runsAtSm[1].points).toHaveLength(4);
      expect(runsAtSm[1].points[0]).toEqual({ x: 31, y: 172 });
      expect(runsAtSm[1].points[3]).toEqual({ x: 132, y: 172 });
    });

    it("persists anchorFontSize & segments safely and uses Range word indexing immune to WebKit user-select:none", () => {
      const backing = new Map<string, string>();
      const memoryStorage: Pick<Storage, "getItem" | "setItem" | "removeItem"> = {
        getItem: (k) => backing.get(k) ?? null,
        setItem: (k, v) => {
          backing.set(k, v);
        },
        removeItem: (k) => {
          backing.delete(k);
        },
      };
      const key = buildPenStorageKey("vol10-t10", 0);
      const saved: PenStroke[] = [
        {
          id: "seg-1",
          tool: "pen",
          color: "red",
          size: DEFAULT_PEN_SIZE,
          anchorId: "para:0",
          anchorCharOffset: 10,
          anchorFontSize: 17.5,
          points: [{ x: 0, y: 8 }],
          segments: [{ charOffset: 10, points: [{ x: -5, y: 8 }, { x: 5, y: 8 }] }],
        },
      ];
      expect(savePenStrokes(key, saved, memoryStorage)).toBe(true);
      expect(loadPenStrokes(key, memoryStorage)).toEqual(saved);

      const surfaceSrc = fs.readFileSync(
        path.join(root, "src/components/exam/pen-drawing-surface.tsx"),
        "utf8"
      );
      expect(surfaceSrc).toContain("function indexWordsInAnchor");
      expect(surfaceSrc).toContain("function findNearestWordForPoint");
      expect(surfaceSrc).toContain("function readAnchorFontSize");
      expect(surfaceSrc).toContain("buildStrokeRenderRuns");
      expect(surfaceSrc).toContain('root.classList.remove("pen-mode-surface")');
      expect(surfaceSrc).toContain("data-exam-font-size");
      expect(surfaceSrc).toContain("isHorizontalUnderlineStroke");
    });

    it("never classifies circles, wide ovals, or loops as multi-word underlines and keeps fast same-line underlines unbroken", () => {
      // Wide oval circling "Thomas Moore" (spanX=130, spanY=30 -> ratio 4.3, yet closed loop)
      const wideOval = [
        { x: 100, y: 100 },
        { x: 165, y: 86 },
        { x: 230, y: 100 },
        { x: 165, y: 116 },
        { x: 104, y: 102 },
      ];
      expect(isHorizontalUnderlineStroke(wideOval, 17.5)).toBe(false);

      // Small circle around "1550"
      const smallCircle = [
        { x: 100, y: 100 },
        { x: 124, y: 88 },
        { x: 148, y: 100 },
        { x: 124, y: 114 },
        { x: 102, y: 101 },
      ];
      expect(isHorizontalUnderlineStroke(smallCircle, 17.5)).toBe(false);

      // True horizontal underline across "first introduced by Thomas Moore"
      const longUnderline = [
        { x: 40, y: 120 },
        { x: 160, y: 122 },
        { x: 290, y: 121 },
        { x: 420, y: 123 },
      ];
      expect(isHorizontalUnderlineStroke(longUnderline, 17.5)).toBe(true);

      // Short 2-word underline under "In 1550"
      const shortUnderline = [
        { x: 100, y: 120 },
        { x: 118, y: 121 },
        { x: 136, y: 120 },
        { x: 154, y: 121 },
      ];
      expect(isHorizontalUnderlineStroke(shortUnderline, 17.5)).toBe(true);

      // Fast same-line underline with a 90px gap between consecutive sampled points must NOT split on the same line
      const fastStroke: PenStroke = {
        id: "fast-underline",
        tool: "pen",
        color: "red",
        size: DEFAULT_PEN_SIZE,
        anchorId: "para:0",
        anchorCharOffset: 5,
        anchorFontSize: 14,
        points: [{ x: 0, y: 8 }],
        segments: [
          { charOffset: 5, points: [{ x: -10, y: 8 }, { x: 10, y: 8 }] },
          { charOffset: 25, points: [{ x: -10, y: 8 }, { x: 10, y: 8 }] },
        ],
      };
      const runs = buildStrokeRenderRuns(
        fastStroke,
        { width: 600, height: 1000 },
        {},
        {
          [buildCharAnchorKey("para:0", 5)]: { x: 50, y: 150 },
          [buildCharAnchorKey("para:0", 25)]: { x: 160, y: 150 },
        },
        { "para:0": 14 }
      );
      expect(runs).toHaveLength(1);
      expect(runs[0].points).toHaveLength(4);
    });
  });
});
