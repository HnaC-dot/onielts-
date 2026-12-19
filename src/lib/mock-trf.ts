import { calculateOverallBand, roundIeltsBand } from "./band-calculator";
import type { CompletedTestBadgeInfo } from "./progress-shared";
import type { IeltsSkill, IeltsTest } from "./types";

export interface CefrDescriptor {
  level: "C2" | "C1" | "B2" | "B1" | "A2" | "N/A";
  labelVi: string;
  labelEn: string;
  summaryVi: string;
  summaryEn: string;
}

export interface PredictedIeltsTrf {
  learnerName: string;
  issuedDate: string;
  targetBand: number;
  bands: {
    listening: number | null;
    reading: number | null;
    writing: number | null;
    speaking: number | null;
  };
  completedSkillsCount: number;
  isOfficialFourSkill: boolean;
  overallBand: number | null;
  cefr: CefrDescriptor;
  targetGap: number | null;
  shareTextVi: string;
  shareTextEn: string;
}

export interface MockBundleSkillSlot {
  skill: IeltsSkill;
  slug: string;
  titleVi: string;
  titleEn: string;
  durationMinutes: number;
  href: string;
  completed: boolean;
  bandScore: number | null;
}

export interface FullMockBundle {
  id: string;
  bookNumber: number;
  testNumber: number;
  titleVi: string;
  titleEn: string;
  totalMinutes: number;
  slots: Partial<Record<IeltsSkill, MockBundleSkillSlot>>;
  availableSkillsCount: number;
  completedSkillsCount: number;
  predictedOverall: number | null;
  nextSkillHref: string;
  nextSkillLabelVi: string;
  nextSkillLabelEn: string;
}

function isScoredBand(band: number | null | undefined): band is number {
  return typeof band === "number" && Number.isFinite(band) && band >= 0 && band <= 9;
}

export function mapBandToCefr(band: number | null): CefrDescriptor {
  if (!isScoredBand(band)) {
    return {
      level: "N/A",
      labelVi: "Chưa đủ dữ liệu",
      labelEn: "Pending scores",
      summaryVi: "Hoàn thành ít nhất 1 đề thi đầy đủ để ước tính khung năng lực CEFR.",
      summaryEn: "Complete at least one full test to estimate your CEFR level.",
    };
  }
  if (band >= 8.5) {
    return {
      level: "C2",
      labelVi: "C2 · Thành thạo (Expert)",
      labelEn: "C2 · Proficient User",
      summaryVi: "Sử dụng tiếng Anh học thuật linh hoạt, chính xác và tự nhiên ở mọi ngữ cảnh phức tạp.",
      summaryEn: "Operational command of academic English with precision, fluency, and nuance.",
    };
  }
  if (band >= 7.0) {
    return {
      level: "C1",
      labelVi: "C1 · Cao cấp (Good User)",
      labelEn: "C1 · Advanced User",
      summaryVi: "Xử lý tốt lập luận học thuật phức tạp, đủ chuẩn đầu vào đại học quốc tế và định cư.",
      summaryEn: "Handles complex academic arguments well; meets top university entry standards.",
    };
  }
  if (band >= 5.5) {
    return {
      level: "B2",
      labelVi: "B2 · Trung cao cấp (Competent)",
      labelEn: "B2 · Upper-Intermediate",
      summaryVi: "Giao tiếp và đọc hiểu hiệu quả các chủ đề quen thuộc, cần nâng chiều sâu từ vựng & độ chính xác.",
      summaryEn: "Effective command in familiar contexts; improve lexical depth and grammatical precision.",
    };
  }
  if (band >= 4.0) {
    return {
      level: "B1",
      labelVi: "B1 · Trung cấp (Modest)",
      labelEn: "B1 · Intermediate",
      summaryVi: "Nắm ý chính trong các tình huống cơ bản, cần củng cố nền tảng ngữ pháp và paraphrase.",
      summaryEn: "Understands main points in familiar contexts; strengthen core grammar and paraphrasing.",
    };
  }
  return {
    level: "A2",
    labelVi: "A2 · Sơ cấp (Elementary)",
    labelEn: "A2 · Elementary",
    summaryVi: "Đang xây nền tảng tiếng Anh cơ bản, nên ưu tiên từ vựng cốt lõi và luyện nghe chép.",
    summaryEn: "Building foundational English; focus on core vocabulary and dictation practice.",
  };
}

export function buildPredictedTrf(input: {
  learnerName: string;
  issuedDate: string;
  targetBand: number;
  bands: {
    listening: number | null;
    reading: number | null;
    writing: number | null;
    speaking: number | null;
  };
}): PredictedIeltsTrf {
  const { listening, reading, writing, speaking } = input.bands;
  const validBands = [listening, reading, writing, speaking].filter(isScoredBand);
  const completedSkillsCount = validBands.length;
  const isOfficialFourSkill = completedSkillsCount === 4;

  let overallBand: number | null = null;
  if (isOfficialFourSkill) {
    overallBand = calculateOverallBand({
      listening: listening!,
      reading: reading!,
      writing: writing!,
      speaking: speaking!,
    }).overall;
  } else if (validBands.length > 0) {
    overallBand = roundIeltsBand(
      validBands.reduce((sum, b) => sum + b, 0) / validBands.length
    );
  }

  const cefr = mapBandToCefr(overallBand);
  const targetGap =
    overallBand !== null
      ? Math.round((input.targetBand - overallBand) * 10) / 10
      : null;

  const fmt = (b: number | null) => (b !== null ? b.toFixed(1) : "—");
  const shareTextVi = [
    `🎓 Phiếu điểm dự kiến IELTS (Ôn IELTS · Onie)`,
    `Thí sinh: ${input.learnerName} · Ngày ${input.issuedDate}`,
    `Listening ${fmt(listening)} | Reading ${fmt(reading)} | Writing ${fmt(writing)} | Speaking ${fmt(speaking)}`,
    `Overall dự kiến: ${fmt(overallBand)} (${cefr.level}) · Mục tiêu: ${input.targetBand.toFixed(1)}`,
    `Luyện thi thử 4 kỹ năng miễn phí tại: https://onielts.vn/mock-test`,
  ].join("\n");

  const shareTextEn = [
    `🎓 Predicted IELTS Test Report Form (Ôn IELTS · Onie)`,
    `Candidate: ${input.learnerName} · Date ${input.issuedDate}`,
    `Listening ${fmt(listening)} | Reading ${fmt(reading)} | Writing ${fmt(writing)} | Speaking ${fmt(speaking)}`,
    `Predicted Overall: ${fmt(overallBand)} (${cefr.level}) · Target: ${input.targetBand.toFixed(1)}`,
    `Take a free 4-skill IELTS mock test at: https://onielts.vn/mock-test`,
  ].join("\n");

  return {
    learnerName: input.learnerName,
    issuedDate: input.issuedDate,
    targetBand: input.targetBand,
    bands: input.bands,
    completedSkillsCount,
    isOfficialFourSkill,
    overallBand,
    cefr,
    targetGap,
    shareTextVi,
    shareTextEn,
  };
}

const CAMBRIDGE_KEY_REGEX =
  /cambridge(?:[\s_-]*(?:ielts)?)?[\s_-]*(\d{1,2})[\s\S]{0,40}?test[\s_-]*(\d)/i;

function resolveTestHref(test: Pick<IeltsTest, "slug" | "skill" | "writingExam" | "writingSource" | "speakingExam" | "speakingSource">): string {
  if (test.skill === "writing" && (test.writingExam || test.writingSource)) {
    return `/writing/${test.slug}`;
  }
  if (test.skill === "speaking" && (test.speakingExam || test.speakingSource)) {
    return `/speaking/${test.slug}`;
  }
  return `/tests/${test.slug}`;
}

const SKILL_ORDER: IeltsSkill[] = ["listening", "reading", "writing", "speaking"];
const SKILL_DEFAULT_MINUTES: Record<IeltsSkill, number> = {
  listening: 30,
  reading: 60,
  writing: 60,
  speaking: 14,
};

/**
 * Groups published Cambridge tests into cohesive 4-skill Full Mock Exam bundles
 * (`Listening → Reading → Writing → Speaking`) with live completion & band tracking.
 */
export function buildFullMockBundles(
  tests: ReadonlyArray<
    Pick<
      IeltsTest,
      | "slug"
      | "skill"
      | "title_vi"
      | "title_en"
      | "duration_minutes"
      | "is_published"
      | "module"
      | "writingExam"
      | "writingSource"
      | "speakingExam"
      | "speakingSource"
    >
  >,
  completedBySlug: Record<string, CompletedTestBadgeInfo> = {}
): FullMockBundle[] {
  const map = new Map<
    string,
    {
      bookNumber: number;
      testNumber: number;
      slots: Partial<Record<IeltsSkill, MockBundleSkillSlot>>;
    }
  >();

  for (const test of tests) {
    if (!test.is_published || test.module === "general") continue;
    const match =
      `${test.title_en} ${test.title_vi} ${test.slug}`.match(CAMBRIDGE_KEY_REGEX);
    if (!match) continue;
    const bookNumber = Number.parseInt(match[1], 10);
    const testNumber = Number.parseInt(match[2], 10);
    if (!Number.isFinite(bookNumber) || !Number.isFinite(testNumber)) continue;

    const id = `cam-${bookNumber}-test-${testNumber}`;
    const existing = map.get(id) ?? {
      bookNumber,
      testNumber,
      slots: {},
    };

    if (!existing.slots[test.skill]) {
      const doneInfo = completedBySlug[test.slug];
      existing.slots[test.skill] = {
        skill: test.skill,
        slug: test.slug,
        titleVi: test.title_vi,
        titleEn: test.title_en || test.title_vi,
        durationMinutes:
          test.duration_minutes > 0
            ? test.duration_minutes
            : SKILL_DEFAULT_MINUTES[test.skill],
        href: resolveTestHref(test),
        completed: Boolean(doneInfo),
        bandScore: doneInfo?.bandScore ?? null,
      };
    }

    map.set(id, existing);
  }

  const bundles: FullMockBundle[] = [];
  for (const [id, entry] of map.entries()) {
    const presentSlots = SKILL_ORDER.map((sk) => entry.slots[sk]).filter(
      (s): s is MockBundleSkillSlot => Boolean(s)
    );
    if (presentSlots.length < 2) continue;

    const totalMinutes = presentSlots.reduce((sum, s) => sum + s.durationMinutes, 0);
    const completedSlots = presentSlots.filter((s) => s.completed);
    const validBands = completedSlots
      .map((s) => s.bandScore)
      .filter(isScoredBand);

    let predictedOverall: number | null = null;
    if (
      isScoredBand(entry.slots.listening?.bandScore) &&
      isScoredBand(entry.slots.reading?.bandScore) &&
      isScoredBand(entry.slots.writing?.bandScore) &&
      isScoredBand(entry.slots.speaking?.bandScore)
    ) {
      predictedOverall = calculateOverallBand({
        listening: entry.slots.listening!.bandScore!,
        reading: entry.slots.reading!.bandScore!,
        writing: entry.slots.writing!.bandScore!,
        speaking: entry.slots.speaking!.bandScore!,
      }).overall;
    } else if (validBands.length > 0) {
      predictedOverall = roundIeltsBand(
        validBands.reduce((sum, b) => sum + b, 0) / validBands.length
      );
    }

    const nextSlot = presentSlots.find((s) => !s.completed) ?? presentSlots[0];
    const skillNameMap: Record<IeltsSkill, string> = {
      listening: "Listening",
      reading: "Reading",
      writing: "Writing",
      speaking: "Speaking",
    };

    bundles.push({
      id,
      bookNumber: entry.bookNumber,
      testNumber: entry.testNumber,
      titleVi: `Cambridge IELTS ${entry.bookNumber} · Mock Test ${entry.testNumber}`,
      titleEn: `Cambridge IELTS ${entry.bookNumber} · Mock Test ${entry.testNumber}`,
      totalMinutes,
      slots: entry.slots,
      availableSkillsCount: presentSlots.length,
      completedSkillsCount: completedSlots.length,
      predictedOverall,
      nextSkillHref: nextSlot.href,
      nextSkillLabelVi:
        completedSlots.length === 0
          ? `Bắt đầu ${skillNameMap[nextSlot.skill]}`
          : completedSlots.length < presentSlots.length
          ? `Tiếp tục ${skillNameMap[nextSlot.skill]}`
          : `Làm lại ${skillNameMap[nextSlot.skill]}`,
      nextSkillLabelEn:
        completedSlots.length === 0
          ? `Start ${skillNameMap[nextSlot.skill]}`
          : completedSlots.length < presentSlots.length
          ? `Continue ${skillNameMap[nextSlot.skill]}`
          : `Retake ${skillNameMap[nextSlot.skill]}`,
    });
  }

  // Sort: 4-skill complete bundles first, then newest Cambridge book & Test 1..4
  return bundles.sort((a, b) => {
    if (b.availableSkillsCount !== a.availableSkillsCount) {
      return b.availableSkillsCount - a.availableSkillsCount;
    }
    if (b.bookNumber !== a.bookNumber) return b.bookNumber - a.bookNumber;
    return a.testNumber - b.testNumber;
  });
}
