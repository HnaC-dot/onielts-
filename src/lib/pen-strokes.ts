export type PenTool = "pen" | "highlighter" | "eraser";

export type PenColorId = "red" | "blue" | "black";
export type HighlighterColorId = "yellow" | "green" | "pink";
export type StrokeColorId = PenColorId | HighlighterColorId;

export interface NormalizedPenPoint {
  /** Relative horizontal coordinate [0..1] within the passage container */
  x: number;
  /** Relative vertical coordinate [0..1] within the passage container */
  y: number;
  /** Optional stylus pressure [0..1] */
  p?: number;
}

export interface AnchorBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface CharAnchorPoint {
  x: number;
  y: number;
}

export interface PenStrokeSegment {
  /** Plain-text character offset inside `stroke.anchorId` */
  charOffset: number;
  /** CSS pixel offsets `(dx, dy)` relative to that character's center at draw time */
  points: NormalizedPenPoint[];
}

export interface StrokeRenderRun {
  points: NormalizedPenPoint[];
  box: AnchorBox;
  size: number;
}

export interface PenStroke {
  id: string;
  tool: "pen" | "highlighter";
  color: StrokeColorId;
  /** Base stroke width in CSS pixels */
  size: number;
  /**
   * Coordinates for each point:
   * - When `anchorCharOffset` is set: CSS pixel offsets `(dx, dy)` relative to that character's center.
   * - Otherwise: relative `[0..1]` coordinates inside the block anchor (or full surface).
   */
  points: NormalizedPenPoint[];
  /** Optional DOM anchor ID (`data-pen-anchor`) so strokes follow their paragraph/question on submit */
  anchorId?: string;
  /** Optional plain-text character offset inside `anchorId` (tracks exact word even through inline reflow) */
  anchorCharOffset?: number;
  /** Computed CSS font-size (px) of `anchorId` at draw time so strokes scale cleanly across A- / A / A+ */
  anchorFontSize?: number;
  /** Optional per-word character segments so multi-word underlines/highlights follow line wraps on reflow */
  segments?: PenStrokeSegment[];
  /** Anchor width in CSS pixels at draw time */
  anchorW?: number;
  /** Anchor height in CSS pixels at draw time */
  anchorH?: number;
}

export interface PenColorOption<T extends StrokeColorId> {
  id: T;
  labelVi: string;
  labelEn: string;
  lightHex: string;
  darkHex: string;
  swatchClass: string;
}

export const PEN_COLORS: ReadonlyArray<PenColorOption<PenColorId>> = [
  {
    id: "red",
    labelVi: "Đỏ",
    labelEn: "Red",
    lightHex: "#dc2626",
    darkHex: "#f87171",
    swatchClass: "bg-red-600 dark:bg-red-400",
  },
  {
    id: "blue",
    labelVi: "Xanh dương",
    labelEn: "Blue",
    lightHex: "#2563eb",
    darkHex: "#60a5fa",
    swatchClass: "bg-blue-600 dark:bg-blue-400",
  },
  {
    id: "black",
    labelVi: "Đen",
    labelEn: "Black",
    lightHex: "#0f172a",
    darkHex: "#f8fafc",
    swatchClass: "bg-slate-900 dark:bg-slate-100",
  },
];

export const HIGHLIGHTER_COLORS: ReadonlyArray<PenColorOption<HighlighterColorId>> = [
  {
    id: "yellow",
    labelVi: "Vàng",
    labelEn: "Yellow",
    lightHex: "#fde047",
    darkHex: "#facc15",
    swatchClass: "bg-yellow-300 dark:bg-yellow-400",
  },
  {
    id: "green",
    labelVi: "Xanh lá",
    labelEn: "Green",
    lightHex: "#86efac",
    darkHex: "#4ade80",
    swatchClass: "bg-emerald-300 dark:bg-emerald-400",
  },
  {
    id: "pink",
    labelVi: "Hồng",
    labelEn: "Pink",
    lightHex: "#f9a8d4",
    darkHex: "#f472b6",
    swatchClass: "bg-pink-300 dark:bg-pink-400",
  },
];

export const DEFAULT_PEN_SIZE = 2.6;
export const DEFAULT_HIGHLIGHTER_SIZE = 18;
export const MAX_PEN_UNDO_HISTORY = 40;
export const MAX_STORED_STROKES = 500;

const VALID_PEN_COLORS = new Set<string>(PEN_COLORS.map((c) => c.id));
const VALID_HIGHLIGHTER_COLORS = new Set<string>(HIGHLIGHTER_COLORS.map((c) => c.id));

export function createPenStrokeId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `pen-${Date.now().toString(36)}-${rand}`;
}

export function resolveStrokeColorClass(
  tool: "pen" | "highlighter",
  color: StrokeColorId
): string {
  if (tool === "highlighter") {
    switch (color) {
      case "green":
        return "stroke-[#86efac] dark:stroke-[#4ade80]";
      case "pink":
        return "stroke-[#f9a8d4] dark:stroke-[#f472b6]";
      case "yellow":
      default:
        return "stroke-[#fde047] dark:stroke-[#facc15]";
    }
  }
  switch (color) {
    case "blue":
      return "fill-[#2563eb] dark:fill-[#60a5fa]";
    case "black":
      return "fill-[#0f172a] dark:fill-[#f8fafc]";
    case "red":
    default:
      return "fill-[#dc2626] dark:fill-[#f87171]";
  }
}

export function buildPenStorageKey(
  testId: string,
  passageIndex: number | string,
  ownerId?: string
): string {
  const safeOwner = ownerId?.trim() || "guest";
  return `onielts_pen_strokes_v2:${safeOwner}:${testId}:p${passageIndex}`;
}

function isValidPoint(pt: unknown): pt is NormalizedPenPoint {
  if (!pt || typeof pt !== "object") return false;
  const p = pt as Partial<NormalizedPenPoint>;
  return (
    typeof p.x === "number" &&
    Number.isFinite(p.x) &&
    typeof p.y === "number" &&
    Number.isFinite(p.y) &&
    (p.p === undefined || (typeof p.p === "number" && Number.isFinite(p.p)))
  );
}

function isValidStroke(raw: unknown): raw is PenStroke {
  if (!raw || typeof raw !== "object") return false;
  const s = raw as Partial<PenStroke>;
  if (typeof s.id !== "string" || !s.id) return false;
  if (s.tool !== "pen" && s.tool !== "highlighter") return false;
  if (typeof s.color !== "string") return false;
  if (s.tool === "pen" && !VALID_PEN_COLORS.has(s.color)) return false;
  if (s.tool === "highlighter" && !VALID_HIGHLIGHTER_COLORS.has(s.color)) return false;
  if (typeof s.size !== "number" || !Number.isFinite(s.size) || s.size <= 0) return false;
  if (!Array.isArray(s.points) || s.points.length === 0) return false;
  if (s.anchorId !== undefined && typeof s.anchorId !== "string") return false;
  if (
    s.anchorCharOffset !== undefined &&
    (typeof s.anchorCharOffset !== "number" ||
      !Number.isInteger(s.anchorCharOffset) ||
      s.anchorCharOffset < 0)
  ) {
    return false;
  }
  if (
    s.anchorFontSize !== undefined &&
    (typeof s.anchorFontSize !== "number" ||
      !Number.isFinite(s.anchorFontSize) ||
      s.anchorFontSize <= 0)
  ) {
    return false;
  }
  if (s.segments !== undefined) {
    if (
      !Array.isArray(s.segments) ||
      !s.segments.every(
        (seg) =>
          seg &&
          typeof seg === "object" &&
          typeof seg.charOffset === "number" &&
          Number.isInteger(seg.charOffset) &&
          seg.charOffset >= 0 &&
          Array.isArray(seg.points) &&
          seg.points.length > 0 &&
          seg.points.every(isValidPoint)
      )
    ) {
      return false;
    }
  }
  if (s.anchorW !== undefined && (typeof s.anchorW !== "number" || !Number.isFinite(s.anchorW) || s.anchorW <= 0)) {
    return false;
  }
  if (s.anchorH !== undefined && (typeof s.anchorH !== "number" || !Number.isFinite(s.anchorH) || s.anchorH <= 0)) {
    return false;
  }
  return s.points.every(isValidPoint);
}

export function loadPenStrokes(
  storageKey: string,
  storage?: Pick<Storage, "getItem">
): PenStroke[] {
  try {
    const store = storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
    if (!store) return [];
    const raw = store.getItem(storageKey);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidStroke).slice(-MAX_STORED_STROKES);
  } catch {
    return [];
  }
}

export function savePenStrokes(
  storageKey: string,
  strokes: PenStroke[],
  storage?: Pick<Storage, "setItem" | "removeItem">
): boolean {
  try {
    const store = storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
    if (!store) return false;
    if (strokes.length === 0) {
      store.removeItem(storageKey);
      return true;
    }
    store.setItem(storageKey, JSON.stringify(strokes.slice(-MAX_STORED_STROKES)));
    return true;
  } catch {
    return false;
  }
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function normalizePoint(
  clientX: number,
  clientY: number,
  rect: Pick<DOMRectReadOnly, "left" | "top" | "width" | "height">,
  pressure?: number,
  clampToUnit = true
): NormalizedPenPoint | null {
  if (rect.width <= 0 || rect.height <= 0) return null;
  const rawX = (clientX - rect.left) / rect.width;
  const rawY = (clientY - rect.top) / rect.height;
  const x = clampToUnit
    ? Math.min(1, Math.max(0, rawX))
    : Math.min(5, Math.max(-5, rawX));
  const y = clampToUnit
    ? Math.min(1, Math.max(0, rawY))
    : Math.min(5, Math.max(-5, rawY));
  const pt: NormalizedPenPoint = { x: round4(x), y: round4(y) };
  if (typeof pressure === "number" && Number.isFinite(pressure) && pressure > 0) {
    pt.p = round2(Math.min(1, Math.max(0.05, pressure)));
  }
  return pt;
}

export function buildCharAnchorKey(anchorId: string, charOffset: number): string {
  return `${anchorId}#${charOffset}`;
}

export function resolveStrokeFontScale(
  stroke: Pick<PenStroke, "anchorId" | "anchorFontSize">,
  anchorFontSizes?: Record<string, number>
): number {
  if (!stroke.anchorId || typeof stroke.anchorFontSize !== "number" || stroke.anchorFontSize <= 0) {
    return 1;
  }
  const current = anchorFontSizes?.[stroke.anchorId];
  if (typeof current !== "number" || !Number.isFinite(current) || current <= 0) {
    return 1;
  }
  const ratio = current / stroke.anchorFontSize;
  if (Math.abs(ratio - 1) < 0.005) return 1;
  return Math.min(2.5, Math.max(0.5, Math.round(ratio * 1000) / 1000));
}

/**
 * Resolves the pixel-space projection box for a stroke:
 * 1. If the stroke is anchored to an exact text character (`anchorId` + `anchorCharOffset`) and that
 *    character's current position is known, returns `{ left: x, top: y, width: scale, height: scale }`
 *    so `(dx, dy)` pixel offsets stay 100% locked to that exact word AND scale proportionally across A- / A / A+!
 * 2. Otherwise, if anchored to a `[data-pen-anchor]` block, projects relative to that block.
 * 3. Falls back to the full surface box for legacy unanchored strokes.
 */
export function resolveStrokeBox(
  stroke: Pick<PenStroke, "anchorId" | "anchorCharOffset" | "anchorFontSize" | "anchorW" | "anchorH">,
  surfaceSize: { width: number; height: number },
  anchorBoxes: Record<string, AnchorBox>,
  charAnchors?: Record<string, CharAnchorPoint>,
  anchorFontSizes?: Record<string, number>
): AnchorBox {
  const scale = resolveStrokeFontScale(stroke, anchorFontSizes);
  if (stroke.anchorId && typeof stroke.anchorCharOffset === "number") {
    const pt = charAnchors?.[buildCharAnchorKey(stroke.anchorId, stroke.anchorCharOffset)];
    if (pt) {
      return { left: pt.x, top: pt.y, width: scale, height: scale };
    }
  }
  if (stroke.anchorId) {
    const box = anchorBoxes[stroke.anchorId];
    if (box && box.width > 0 && box.height > 0) {
      const sameFontSize = Math.abs(scale - 1) < 0.005;
      const sameWidth =
        sameFontSize &&
        typeof stroke.anchorW === "number" &&
        typeof stroke.anchorH === "number" &&
        stroke.anchorH > 0 &&
        Math.abs(box.width - stroke.anchorW) <= 4;
      return {
        left: box.left,
        top: box.top,
        width: box.width,
        height: sameWidth ? stroke.anchorH! : box.height,
      };
    }
  }
  return { left: 0, top: 0, width: surfaceSize.width, height: surfaceSize.height };
}

export function isHorizontalUnderlineStroke(
  rawPxPoints: ReadonlyArray<{ x: number; y: number }>,
  fontSize = 16
): boolean {
  if (rawPxPoints.length < 4) return false;
  let minX = rawPxPoints[0].x;
  let maxX = rawPxPoints[0].x;
  let minY = rawPxPoints[0].y;
  let maxY = rawPxPoints[0].y;
  let pathLength = 0;

  for (let i = 0; i < rawPxPoints.length; i++) {
    const pt = rawPxPoints[i];
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
    if (i > 0) {
      const prev = rawPxPoints[i - 1];
      pathLength += Math.hypot(pt.x - prev.x, pt.y - prev.y);
    }
  }

  const spanX = maxX - minX;
  const spanY = maxY - minY;
  if (spanX <= 36) return false;
  if (spanY > Math.max(18, fontSize)) return false;
  if (spanX < spanY * 2.5) return false;

  const first = rawPxPoints[0];
  const last = rawPxPoints[rawPxPoints.length - 1];
  const endToEndDist = Math.hypot(last.x - first.x, last.y - first.y);
  if (endToEndDist < spanX * 0.65) return false;
  if (pathLength > spanX * 1.35) return false;

  return true;
}

/**
 * Resolves a stroke into one or more pixel-space render runs.
 * - Multi-word underlines/highlights with `segments` reproject each word segment against its current
 *   character anchor + font scale, stitching adjacent same-line segments into one seamless path and
 *   cleanly splitting across line breaks when A- / A / A+ or pane resize reflows text.
 * - Single-anchor / legacy strokes return a single run using `resolveStrokeBox`.
 */
export function buildStrokeRenderRuns(
  stroke: PenStroke,
  surfaceSize: { width: number; height: number },
  anchorBoxes: Record<string, AnchorBox>,
  charAnchors?: Record<string, CharAnchorPoint>,
  anchorFontSizes?: Record<string, number>
): StrokeRenderRun[] {
  const scale = resolveStrokeFontScale(stroke, anchorFontSizes);
  const scaledSize =
    scale === 1
      ? stroke.size
      : stroke.tool === "highlighter"
      ? Math.round(stroke.size * scale * 10) / 10
      : Math.max(1.5, Math.round(stroke.size * scale * 10) / 10);

  if (stroke.anchorId && stroke.segments && stroke.segments.length > 0 && charAnchors) {
    const curFontSize =
      anchorFontSizes?.[stroke.anchorId] ?? stroke.anchorFontSize ?? 16;
    const lineThreshold = Math.max(12, curFontSize * 0.75);
    const unitBox: AnchorBox = { left: 0, top: 0, width: 1, height: 1 };

    const runs: StrokeRenderRun[] = [];
    let currentPoints: NormalizedPenPoint[] = [];
    let prevAnchor: CharAnchorPoint | null = null;

    for (const seg of stroke.segments) {
      const anchor = charAnchors[buildCharAnchorKey(stroke.anchorId, seg.charOffset)];
      if (!anchor) continue;

      const projected: NormalizedPenPoint[] = seg.points.map((pt) => ({
        x: Math.round((anchor.x + pt.x * scale) * 10) / 10,
        y: Math.round((anchor.y + pt.y * scale) * 10) / 10,
        ...(pt.p !== undefined ? { p: pt.p } : {}),
      }));
      if (projected.length === 0) continue;

      const sameLine =
        prevAnchor !== null &&
        Math.abs(anchor.y - prevAnchor.y) < lineThreshold;

      if (sameLine) {
        currentPoints.push(...projected);
      } else {
        if (currentPoints.length > 0) {
          runs.push({ points: currentPoints, box: unitBox, size: scaledSize });
        }
        currentPoints = [...projected];
      }

      prevAnchor = anchor;
    }

    if (currentPoints.length > 0) {
      runs.push({ points: currentPoints, box: unitBox, size: scaledSize });
    }
    if (runs.length > 0) {
      return runs;
    }
  }

  const box = resolveStrokeBox(
    stroke,
    surfaceSize,
    anchorBoxes,
    charAnchors,
    anchorFontSizes
  );
  return [{ points: stroke.points, box, size: scaledSize }];
}

export function shouldAppendPoint(
  prev: NormalizedPenPoint,
  next: NormalizedPenPoint,
  width: number,
  height: number,
  minDistancePx = 1.6
): boolean {
  const dx = (next.x - prev.x) * width;
  const dy = (next.y - prev.y) * height;
  return dx * dx + dy * dy >= minDistancePx * minDistancePx;
}

function fmt(n: number): string {
  return (Math.round(n * 10) / 10).toString();
}

/**
 * Generates a smooth quadratic Bézier polyline SVG path (used for uniform-width Highlighter strokes).
 */
export function buildHighlighterPath(
  points: NormalizedPenPoint[],
  width: number,
  height: number,
  offsetX = 0,
  offsetY = 0
): string {
  if (points.length === 0 || width <= 0 || height <= 0) return "";
  const firstX = offsetX + points[0].x * width;
  const firstY = offsetY + points[0].y * height;
  if (points.length === 1) {
    // Tiny zero-length line with stroke-linecap="round" paints a crisp round dab
    return `M ${fmt(firstX)} ${fmt(firstY)} L ${fmt(firstX + 0.1)} ${fmt(firstY)}`;
  }
  if (points.length === 2) {
    const x1 = offsetX + points[1].x * width;
    const y1 = offsetY + points[1].y * height;
    return `M ${fmt(firstX)} ${fmt(firstY)} L ${fmt(x1)} ${fmt(y1)}`;
  }

  let d = `M ${fmt(firstX)} ${fmt(firstY)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const cx = offsetX + points[i].x * width;
    const cy = offsetY + points[i].y * height;
    const nx = offsetX + points[i + 1].x * width;
    const ny = offsetY + points[i + 1].y * height;
    const mx = (cx + nx) / 2;
    const my = (cy + ny) / 2;
    d += ` Q ${fmt(cx)} ${fmt(cy)} ${fmt(mx)} ${fmt(my)}`;
  }
  const last = points[points.length - 1];
  d += ` L ${fmt(offsetX + last.x * width)} ${fmt(offsetY + last.y * height)}`;
  return d;
}

/**
 * Generates a smooth, pressure-aware variable-width filled ribbon SVG path for Pen strokes
 * (silky Apple Pencil feel with natural pressure modulation and crisp mouse consistency).
 */
export function buildPenRibbonPath(
  points: NormalizedPenPoint[],
  width: number,
  height: number,
  baseSize = DEFAULT_PEN_SIZE,
  offsetX = 0,
  offsetY = 0
): string {
  if (points.length === 0 || width <= 0 || height <= 0) return "";

  const pxPoints = points.map((pt) => ({
    x: offsetX + pt.x * width,
    y: offsetY + pt.y * height,
    p: pt.p ?? 0.5,
  }));

  // Single dot / tap -> clean filled circle
  const first = pxPoints[0];
  const last = pxPoints[pxPoints.length - 1];
  const totalSpanSq =
    (last.x - first.x) * (last.x - first.x) + (last.y - first.y) * (last.y - first.y);
  if (pxPoints.length === 1 || (pxPoints.length === 2 && totalSpanSq < 0.25)) {
    const r = Math.max(0.9, (baseSize * (0.65 + 0.7 * first.p)) / 2);
    return (
      `M ${fmt(first.x - r)} ${fmt(first.y)} ` +
      `A ${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(first.x + r)} ${fmt(first.y)} ` +
      `A ${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(first.x - r)} ${fmt(first.y)} Z`
    );
  }

  // Smooth input points slightly with a 3-point weighted average to eliminate stylus micro-jitter
  const smoothed = pxPoints.map((pt, i) => {
    if (i === 0 || i === pxPoints.length - 1) return pt;
    const prev = pxPoints[i - 1];
    const next = pxPoints[i + 1];
    return {
      x: prev.x * 0.2 + pt.x * 0.6 + next.x * 0.2,
      y: prev.y * 0.2 + pt.y * 0.6 + next.y * 0.2,
      p: prev.p * 0.25 + pt.p * 0.5 + next.p * 0.25,
    };
  });

  const leftPts: Array<{ x: number; y: number }> = [];
  const rightPts: Array<{ x: number; y: number }> = [];
  let prevDirX = 1;
  let prevDirY = 0;

  for (let i = 0; i < smoothed.length; i++) {
    const curr = smoothed[i];
    const prev = smoothed[Math.max(0, i - 1)];
    const next = smoothed[Math.min(smoothed.length - 1, i + 1)];
    let dx = next.x - prev.x;
    let dy = next.y - prev.y;
    const len = Math.hypot(dx, dy);
    if (len > 0.001) {
      dx /= len;
      dy /= len;
      prevDirX = dx;
      prevDirY = dy;
    } else {
      dx = prevDirX;
      dy = prevDirY;
    }

    // Normal vector perpendicular to tangent
    const nx = -dy;
    const ny = dx;

    // Gentle taper on the very last point for natural pen lift
    const endTaper = i === smoothed.length - 1 && smoothed.length > 4 ? 0.78 : 1;
    const radius = Math.max(0.7, (baseSize * (0.62 + 0.76 * curr.p) * endTaper) / 2);

    leftPts.push({ x: curr.x + nx * radius, y: curr.y + ny * radius });
    rightPts.push({ x: curr.x - nx * radius, y: curr.y - ny * radius });
  }

  const startRadius = Math.max(0.7, (baseSize * (0.62 + 0.76 * smoothed[0].p)) / 2);
  const endRadius = Math.max(
    0.7,
    (baseSize * (0.62 + 0.76 * smoothed[smoothed.length - 1].p) * (smoothed.length > 4 ? 0.78 : 1)) / 2
  );

  // Build smooth closed contour: left edge forward -> round end cap -> right edge backward -> round start cap
  const parts: string[] = [];
  parts.push(`M ${fmt(leftPts[0].x)} ${fmt(leftPts[0].y)}`);

  for (let i = 1; i < leftPts.length; i++) {
    const prev = leftPts[i - 1];
    const curr = leftPts[i];
    const mx = (prev.x + curr.x) / 2;
    const my = (prev.y + curr.y) / 2;
    parts.push(`Q ${fmt(prev.x)} ${fmt(prev.y)} ${fmt(mx)} ${fmt(my)}`);
  }
  const lastLeft = leftPts[leftPts.length - 1];
  const lastRight = rightPts[rightPts.length - 1];
  parts.push(`L ${fmt(lastLeft.x)} ${fmt(lastLeft.y)}`);
  parts.push(`A ${fmt(endRadius)} ${fmt(endRadius)} 0 0 1 ${fmt(lastRight.x)} ${fmt(lastRight.y)}`);

  for (let i = rightPts.length - 2; i >= 0; i--) {
    const prev = rightPts[i + 1];
    const curr = rightPts[i];
    const mx = (prev.x + curr.x) / 2;
    const my = (prev.y + curr.y) / 2;
    parts.push(`Q ${fmt(prev.x)} ${fmt(prev.y)} ${fmt(mx)} ${fmt(my)}`);
  }
  parts.push(`L ${fmt(rightPts[0].x)} ${fmt(rightPts[0].y)}`);
  parts.push(`A ${fmt(startRadius)} ${fmt(startRadius)} 0 0 1 ${fmt(leftPts[0].x)} ${fmt(leftPts[0].y)} Z`);

  return parts.join(" ");
}

function pointToSegmentDistSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const abLenSq = abx * abx + aby * aby;
  if (abLenSq <= 1e-6) {
    const dx = px - ax;
    const dy = py - ay;
    return dx * dx + dy * dy;
  }
  const t = Math.min(1, Math.max(0, ((px - ax) * abx + (py - ay) * aby) / abLenSq));
  const projX = ax + t * abx;
  const projY = ay + t * aby;
  const dx = px - projX;
  const dy = py - projY;
  return dx * dx + dy * dy;
}

function segmentsIntersect(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): boolean {
  const cross = (ux: number, uy: number, vx: number, vy: number) => ux * vy - uy * vx;
  const d1 = cross(dx - cx, dy - cy, ax - cx, ay - cy);
  const d2 = cross(dx - cx, dy - cy, bx - cx, by - cy);
  const d3 = cross(bx - ax, by - ay, cx - ax, cy - ay);
  const d4 = cross(bx - ax, by - ay, dx - ax, dy - ay);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

function segmentToSegmentDistSq(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): number {
  if (segmentsIntersect(ax, ay, bx, by, cx, cy, dx, dy)) return 0;
  return Math.min(
    pointToSegmentDistSq(ax, ay, cx, cy, dx, dy),
    pointToSegmentDistSq(bx, by, cx, cy, dx, dy),
    pointToSegmentDistSq(cx, cy, ax, ay, bx, by),
    pointToSegmentDistSq(dx, dy, ax, ay, bx, by)
  );
}

/**
 * Checks whether an eraser drag segment (in CSS pixels) hits a saved stroke.
 */
export function strokeIntersectsEraser(
  stroke: PenStroke,
  eraserStartPx: { x: number; y: number },
  eraserEndPx: { x: number; y: number },
  width: number,
  height: number,
  eraserRadiusPx = 12,
  offsetX = 0,
  offsetY = 0
): boolean {
  if (stroke.points.length === 0 || width <= 0 || height <= 0) return false;
  const hitRadius = eraserRadiusPx + stroke.size / 2;
  const hitRadiusSq = hitRadius * hitRadius;

  if (stroke.points.length === 1) {
    const px = offsetX + stroke.points[0].x * width;
    const py = offsetY + stroke.points[0].y * height;
    return (
      pointToSegmentDistSq(
        px,
        py,
        eraserStartPx.x,
        eraserStartPx.y,
        eraserEndPx.x,
        eraserEndPx.y
      ) <= hitRadiusSq
    );
  }

  for (let i = 1; i < stroke.points.length; i++) {
    const ax = offsetX + stroke.points[i - 1].x * width;
    const ay = offsetY + stroke.points[i - 1].y * height;
    const bx = offsetX + stroke.points[i].x * width;
    const by = offsetY + stroke.points[i].y * height;
    if (
      segmentToSegmentDistSq(
        ax,
        ay,
        bx,
        by,
        eraserStartPx.x,
        eraserStartPx.y,
        eraserEndPx.x,
        eraserEndPx.y
      ) <= hitRadiusSq
    ) {
      return true;
    }
  }
  return false;
}
