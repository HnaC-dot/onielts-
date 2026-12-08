import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildCharAnchorKey,
  buildHighlighterPath,
  buildPenRibbonPath,
  buildPenStorageKey,
  DEFAULT_HIGHLIGHTER_SIZE,
  DEFAULT_PEN_SIZE,
  HIGHLIGHTER_COLORS,
  loadPenStrokes,
  normalizePoint,
  PEN_COLORS,
  resolveStrokeBox,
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
});
