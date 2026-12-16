import { computeInlineTrackChanges, countWords } from "./writing-diff";
import type { RevisionMode } from "./writing.types";
import type { SpeechRevisionMode } from "./speaking.types";

export interface BandEvolutionStop {
  id: string;
  index: number;
  kind: "original" | RevisionMode;
  band: number;
  shortLabel: string;
  title: string;
  description: string;
  /** Target band sent to /api/writing/revise (undefined for original & polished). */
  requestTargetBand?: number;
}

export interface SpeechEvolutionStop {
  id: string;
  index: number;
  kind: "original" | "polished" | SpeechRevisionMode;
  band: number;
  shortLabel: string;
  title: string;
  description: string;
  /** Target band sent to /api/speaking/revise (undefined for original & polished). */
  requestTargetBand?: number;
}

export interface RevisionDeltaSummary {
  changedChunks: number;
  addedWords: number;
  removedWords: number;
  wordDelta: number;
}

export function roundIeltsBand(band: number): number {
  const clamped = Math.max(0, Math.min(9, band));
  return Math.round(clamped * 2) / 2;
}

export function getRevisionCacheKey(
  partNumber: 1 | 2,
  mode: RevisionMode,
  targetBand?: number
): string {
  if (mode === "polished") {
    return `${partNumber}:polished`;
  }
  const normalized =
    typeof targetBand === "number" ? roundIeltsBand(targetBand) : undefined;
  return `${partNumber}:${mode}:${normalized ?? "default"}`;
}

export function getSpeechRevisionCacheKey(
  questionNumber: number,
  mode: SpeechRevisionMode,
  targetBand?: number
): string {
  const normalized =
    typeof targetBand === "number" ? roundIeltsBand(targetBand) : undefined;
  return `${questionNumber}:${mode}:${normalized ?? "default"}`;
}

/**
 * Builds progressive Speaking Band Evolution stops:
 * - Stop 0: learner's actual spoken transcript (instant, free)
 * - Stop 1: polishedTranscript returned during grading (instant, free — when available)
 * - Stop 2: naturalness (+1.0 band, on-demand AI, cached)
 * - Stop 3: enhanced (8.0–8.5 / 9.0, on-demand AI, cached)
 */
export function buildSpeechEvolutionStops(
  currentBand: number,
  hasPolishedTranscript = true
): SpeechEvolutionStop[] {
  const current = roundIeltsBand(currentBand);
  const stops: SpeechEvolutionStop[] = [
    {
      id: "original",
      index: 0,
      kind: "original",
      band: current,
      shortLabel: "Bài nói gốc",
      title: `Bài bạn vừa nói (Band ${current.toFixed(1)})`,
      description: "Bản gỡ băng câu trả lời thực tế của bạn trong phòng thi.",
    },
  ];

  if (current >= 8.0) {
    if (hasPolishedTranscript) {
      stops.push({
        id: "polished",
        index: stops.length,
        kind: "polished",
        band: Math.min(9.0, roundIeltsBand(current + 0.5)),
        shortLabel: "Mượt lỗi",
        title: `Diễn đạt mượt hơn (~Band ${Math.min(9.0, roundIeltsBand(current + 0.5)).toFixed(1)})`,
        description: "Bản làm mượt sẵn có ngay sau khi chấm — không tốn thêm lượt AI.",
      });
    }
    const topTarget = current >= 9.0 ? 9.0 : Math.min(9.0, roundIeltsBand(current + 0.5));
    stops.push({
      id: `enhanced:${topTarget.toFixed(1)}`,
      index: stops.length,
      kind: "enhanced",
      band: topTarget,
      shortLabel: "C1–C2",
      title:
        current >= 9.0
          ? "Tinh chỉnh sắc thái Band 9.0"
          : `Nâng cấp C1–C2 (Band ${topTarget.toFixed(1)})`,
      description: "Tinh chỉnh sắc thái cụm nói tự nhiên & cấu trúc câu chuẩn Band 8.5–9.0.",
      requestTargetBand: topTarget,
    });
    return stops;
  }

  const polishedBand = Math.min(9.0, Math.max(5.0, roundIeltsBand(current + 0.5)));
  const naturalBand =
    current <= 5.0
      ? Math.min(9.0, roundIeltsBand(polishedBand + 1.0))
      : Math.min(
          9.0,
          Math.max(roundIeltsBand(polishedBand + 0.5), roundIeltsBand(current + 1.0))
        );
  const enhancedBand =
    current <= 5.0
      ? Math.min(9.0, roundIeltsBand(naturalBand + 1.0))
      : current <= 5.5
      ? 7.5
      : current <= 6.5
      ? 8.0
      : current <= 7.0
      ? 8.5
      : 9.0;

  if (hasPolishedTranscript) {
    stops.push({
      id: "polished",
      index: stops.length,
      kind: "polished",
      band: polishedBand,
      shortLabel: "Mượt lỗi",
      title: `Diễn đạt mượt hơn (~Band ${polishedBand.toFixed(1)})`,
      description: "Sửa lỗi ngữ pháp & nối câu tự nhiên sẵn có ngay sau khi chấm (miễn phí).",
    });
  }

  stops.push({
    id: `naturalness:${naturalBand.toFixed(1)}`,
    index: stops.length,
    kind: "naturalness",
    band: naturalBand,
    shortLabel: "Tự nhiên",
    title: `Nói tự nhiên như bản xứ (Band ${naturalBand.toFixed(1)})`,
    description: "Giữ nguyên câu chuyện của bạn, thay cụm từ nói tự nhiên & trôi chảy hơn.",
    requestTargetBand: naturalBand,
  });

  stops.push({
    id: `enhanced:${enhancedBand.toFixed(1)}`,
    index: stops.length,
    kind: "enhanced",
    band: enhancedBand,
    shortLabel: "Nâng cấp",
    title: `Nâng cấp Band cao (Band ${enhancedBand.toFixed(1)})`,
    description: "Thêm idiom, collocation nói học thuật & ngữ pháp linh hoạt chuẩn Band cao.",
    requestTargetBand: enhancedBand,
  });

  return stops;
}

/**
 * Builds 4 progressive Band Evolution stops calibrated to the learner's current Writing band
 * (or 2 focused C1-C2 stops when already at Band 8.0+).
 */
export function buildBandEvolutionStops(currentBand: number): BandEvolutionStop[] {
  const current = roundIeltsBand(currentBand);

  if (current >= 8.0) {
    const topTarget = current >= 9.0 ? 9.0 : Math.min(9.0, roundIeltsBand(current + 0.5));
    return [
      {
        id: "original",
        index: 0,
        kind: "original",
        band: current,
        shortLabel: "Bài gốc",
        title: `Bài gốc của bạn (Band ${current.toFixed(1)})`,
        description: "Bài viết ban đầu kèm các vùng tô lỗi ngữ pháp & diễn đạt.",
      },
      {
        id: `enhanced:${topTarget.toFixed(1)}`,
        index: 1,
        kind: "enhanced",
        band: topTarget,
        shortLabel: "C1–C2",
        title:
          current >= 9.0
            ? "Tinh chỉnh sắc thái C2 (Band 9.0)"
            : `Tinh chỉnh C1–C2 (Band ${topTarget.toFixed(1)})`,
        description: "Tinh chỉnh sắc thái từ vựng học thuật & collocation chuẩn giám khảo.",
        requestTargetBand: topTarget,
      },
    ];
  }

  const polishedBand = Math.min(9.0, Math.max(5.0, roundIeltsBand(current + 0.5)));
  const naturalBand =
    current <= 5.0
      ? Math.min(9.0, roundIeltsBand(polishedBand + 1.0))
      : Math.min(
          9.0,
          Math.max(roundIeltsBand(polishedBand + 0.5), roundIeltsBand(current + 1.0))
        );
  const enhancedBand =
    current <= 5.0
      ? Math.min(9.0, roundIeltsBand(naturalBand + 1.0))
      : current <= 5.5
      ? 7.5
      : current <= 6.5
      ? 8.0
      : current <= 7.0
      ? 8.5
      : 9.0;

  return [
    {
      id: "original",
      index: 0,
      kind: "original",
      band: current,
      shortLabel: "Bài gốc",
      title: `Bài gốc của bạn (Band ${current.toFixed(1)})`,
      description: "Bài bạn vừa nộp kèm đánh dấu lỗi phát hiện.",
    },
    {
      id: "polished",
      index: 1,
      kind: "polished",
      band: polishedBand,
      shortLabel: "Sạch lỗi",
      title: `Sạch lỗi ngữ pháp (~Band ${polishedBand.toFixed(1)})`,
      description: "Giữ nguyên ý & văn phong gốc, chỉ sửa sạch lỗi ngữ pháp, chính tả và diễn đạt.",
    },
    {
      id: `naturalness:${naturalBand.toFixed(1)}`,
      index: 2,
      kind: "naturalness",
      band: naturalBand,
      shortLabel: "Tự nhiên",
      title: `Tự nhiên & Mượt mà (Band ${naturalBand.toFixed(1)})`,
      description: "Thêm collocation tự nhiên và mạch nối mượt mà theo văn phong bản xứ.",
      requestTargetBand: naturalBand,
    },
    {
      id: `enhanced:${enhancedBand.toFixed(1)}`,
      index: 3,
      kind: "enhanced",
      band: enhancedBand,
      shortLabel: "Học thuật",
      title: `Nâng cấp Học thuật (Band ${enhancedBand.toFixed(1)})`,
      description: "Nâng cấp từ vựng học thuật & cấu trúc câu phức C1–C2 trong khi giữ nguyên luận điểm.",
      requestTargetBand: enhancedBand,
    },
  ];
}

export function summarizeRevisionDelta(
  originalText: string,
  revisedText: string,
  options?: { ignoreCaseAndPunctuation?: boolean }
): RevisionDeltaSummary {
  const segments = computeInlineTrackChanges(originalText, revisedText, options);
  let changedChunks = 0;
  let addedWords = 0;
  let removedWords = 0;

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (seg.type === "removed") {
      removedWords += countWords(seg.text);
      changedChunks += 1;
      if (segments[i + 1]?.type === "added") {
        addedWords += countWords(segments[i + 1].text);
        i++;
      }
    } else if (seg.type === "added") {
      addedWords += countWords(seg.text);
      changedChunks += 1;
    }
  }

  const wordDelta = countWords(revisedText) - countWords(originalText);

  return {
    changedChunks,
    addedWords,
    removedWords,
    wordDelta,
  };
}
