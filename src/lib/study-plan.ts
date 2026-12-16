import type { IeltsSkill } from "./types";

export type StudyPlanPhase = "foundation" | "acceleration" | "sprint" | "steady";

export interface DailyPlanTask {
  id: string;
  titleVi: string;
  titleEn: string;
  subtitleVi: string;
  subtitleEn: string;
  skill: IeltsSkill | "flashcards" | "dictation" | "mistakes" | "daily";
  estimatedMinutes: number;
  href: string;
  done: boolean;
  priority: "high" | "normal";
}

export interface WeeklyRhythmDay {
  dayIndex: number; // 0 = Mon .. 6 = Sun
  labelVi: string;
  labelEn: string;
  focusVi: string;
  focusEn: string;
  minutes: number;
  isToday: boolean;
}

export interface DailyStudyPlanPayload {
  onboarded: boolean;
  currentBand: number | null;
  targetBand: number;
  targetExamDate: string | null;
  daysUntilExam: number | null;
  dailyStudyMinutes: number;
  phase: StudyPlanPhase;
  phaseLabelVi: string;
  phaseLabelEn: string;
  headlineVi: string;
  headlineEn: string;
  weakestSkill: IeltsSkill | null;
  todayTasks: DailyPlanTask[];
  completedTasksCount: number;
  weeklyRhythm: WeeklyRhythmDay[];
}

export interface BuildDailyStudyPlanInput {
  onboarded: boolean;
  currentBand: number | null;
  targetBand: number;
  targetExamDate: string | null;
  dailyStudyMinutes: number;
  vnToday: string; // YYYY-MM-DD
  estimatedBands: {
    reading: number | null;
    listening: number | null;
    writing: number | null;
    speaking: number | null;
  };
  weakestQuestionType?: {
    labelVi: string;
    labelEn: string;
    practiceHref: string;
  } | null;
  dueFlashcardsCount: number;
  unmasteredMistakesCount: number;
  todayActivity: {
    skillsCompleted: Set<IeltsSkill>;
    dailyExamCompleted: boolean;
    flashcardsReviewed: boolean;
    dictationPracticed: boolean;
    mistakesDrilled: boolean;
  };
}

function parseYmdUtcMs(ymd: string | null | undefined): number | null {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}/.test(ymd)) return null;
  const [y, m, d] = ymd.slice(0, 10).split("-").map((n) => Number.parseInt(n, 10));
  if (!y || !m || !d) return null;
  return Date.UTC(y, m - 1, d);
}

/**
 * Returns 0 for Monday .. 6 for Sunday from a YYYY-MM-DD string.
 */
export function getIsoWeekdayIndex(ymd: string): number {
  const ms = parseYmdUtcMs(ymd);
  if (ms === null) return 0;
  const jsDay = new Date(ms).getUTCDay(); // 0=Sun..6=Sat
  return (jsDay + 6) % 7;
}

export function computeDaysUntilExam(
  targetExamDate: string | null | undefined,
  vnToday: string
): number | null {
  const targetMs = parseYmdUtcMs(targetExamDate);
  const todayMs = parseYmdUtcMs(vnToday);
  if (targetMs === null || todayMs === null) return null;
  return Math.max(0, Math.round((targetMs - todayMs) / 86_400_000));
}

function resolveWeakestSkill(
  bands: BuildDailyStudyPlanInput["estimatedBands"]
): IeltsSkill | null {
  const entries = (
    [
      ["reading", bands.reading],
      ["listening", bands.listening],
      ["writing", bands.writing],
      ["speaking", bands.speaking],
    ] as Array<[IeltsSkill, number | null]>
  ).filter((entry): entry is [IeltsSkill, number] => typeof entry[1] === "number");

  if (entries.length === 0) return null;
  entries.sort((a, b) => a[1] - b[1]);
  return entries[0][0];
}

const SKILL_META: Record<
  IeltsSkill,
  {
    href: string;
    nameVi: string;
    nameEn: string;
    taskTitleVi: string;
    taskTitleEn: string;
  }
> = {
  reading: {
    href: "/tests/reading",
    nameVi: "Reading",
    nameEn: "Reading",
    taskTitleVi: "Luyện 1 Passage Reading bấm giờ",
    taskTitleEn: "Complete 1 timed Reading Passage",
  },
  listening: {
    href: "/tests/listening",
    nameVi: "Listening",
    nameEn: "Listening",
    taskTitleVi: "Luyện 1–2 Part Listening & kiểm tra bẫy",
    taskTitleEn: "Practice 1–2 Listening Parts & review traps",
  },
  writing: {
    href: "/writing",
    nameVi: "Writing",
    nameEn: "Writing",
    taskTitleVi: "Viết 1 bài Writing & chấm 4 tiêu chí cùng Onie",
    taskTitleEn: "Write 1 Writing task & get Onie rubric feedback",
  },
  speaking: {
    href: "/speaking",
    nameVi: "Speaking",
    nameEn: "Speaking",
    taskTitleVi: "Luyện nói Speaking Part 1–3 cùng Onie",
    taskTitleEn: "Practice Speaking Parts 1–3 with Onie",
  },
};

const COMPLEMENTARY_SKILL: Record<IeltsSkill, IeltsSkill> = {
  reading: "writing",
  listening: "speaking",
  writing: "reading",
  speaking: "listening",
};

/**
 * Generates a deterministic, personalized daily IELTS study plan + 7-day weekly rhythm
 * grounded in the learner's real bands, weakest skill, mistake queue, due flashcards,
 * daily time budget, and exam date countdown.
 */
export function buildDailyStudyPlan(
  input: BuildDailyStudyPlanInput
): DailyStudyPlanPayload {
  const dailyStudyMinutes = Math.max(
    15,
    Math.min(240, Math.round(input.dailyStudyMinutes || 45))
  );
  const daysUntilExam = computeDaysUntilExam(input.targetExamDate, input.vnToday);
  const todayIdx = getIsoWeekdayIndex(input.vnToday);
  const weakestSkill = resolveWeakestSkill(input.estimatedBands);

  let phase: StudyPlanPhase = "steady";
  let phaseLabelVi = "Luyện đều mỗi ngày";
  let phaseLabelEn = "Steady Daily Habit";
  let headlineVi = `Lộ trình ${dailyStudyMinutes} phút/ngày hướng tới Band ${input.targetBand.toFixed(1)}`;
  let headlineEn = `${dailyStudyMinutes}-min daily roadmap toward Band ${input.targetBand.toFixed(1)}`;

  if (daysUntilExam !== null) {
    if (daysUntilExam <= 21) {
      phase = "sprint";
      phaseLabelVi = "Giai đoạn Nước rút";
      phaseLabelEn = "Final Sprint";
      headlineVi = `Còn ${daysUntilExam} ngày · Tập trung đề bấm giờ & vá lỗ hổng`;
      headlineEn = `${daysUntilExam} days left · Focus on timed mock drills & weak spots`;
    } else if (daysUntilExam <= 60) {
      phase = "acceleration";
      phaseLabelVi = "Giai đoạn Tăng tốc";
      phaseLabelEn = "Acceleration Phase";
      headlineVi = `Còn ${daysUntilExam} ngày · Đẩy kỹ năng yếu lên Band ${input.targetBand.toFixed(1)}`;
      headlineEn = `${daysUntilExam} days left · Push your weakest skill to Band ${input.targetBand.toFixed(1)}`;
    } else {
      phase = "foundation";
      phaseLabelVi = "Giai đoạn Xây nền";
      phaseLabelEn = "Foundation Phase";
      headlineVi = `Còn ${daysUntilExam} ngày · Xây chắc từ vựng, nghe chép & chiến thuật`;
      headlineEn = `${daysUntilExam} days left · Build strong vocabulary, listening & test strategy`;
    }
  }

  // Rotate default focus skill by weekday when user hasn't taken any scored test yet
  const fallbackSkills: IeltsSkill[] = [
    "reading",
    "listening",
    "writing",
    "speaking",
    "reading",
    "listening",
    "writing",
  ];
  const primarySkill: IeltsSkill = weakestSkill ?? fallbackSkills[todayIdx];
  const primaryMeta = SKILL_META[primarySkill];
  const coreMinutes =
    dailyStudyMinutes >= 90 ? 40 : dailyStudyMinutes >= 60 ? 30 : dailyStudyMinutes >= 45 ? 25 : 15;

  const tasks: DailyPlanTask[] = [];

  // 1. Primary Skill Task
  const weakBand = input.estimatedBands[primarySkill];
  const useWeakTypeHref =
    (primarySkill === "reading" || primarySkill === "listening") &&
    input.weakestQuestionType?.practiceHref;

  tasks.push({
    id: `core-${primarySkill}`,
    titleVi: useWeakTypeHref
      ? `Luyện dạng yếu nhất: ${input.weakestQuestionType!.labelVi}`
      : primaryMeta.taskTitleVi,
    titleEn: useWeakTypeHref
      ? `Drill weakest type: ${input.weakestQuestionType!.labelEn}`
      : primaryMeta.taskTitleEn,
    subtitleVi:
      weakBand !== null
        ? `${primaryMeta.nameVi} hiện tại Band ${weakBand.toFixed(1)} · Mục tiêu ${input.targetBand.toFixed(1)}`
        : `Ưu tiên kỹ năng ${primaryMeta.nameVi} hôm nay để giữ nhịp 4 kỹ năng`,
    subtitleEn:
      weakBand !== null
        ? `Current ${primaryMeta.nameEn}: Band ${weakBand.toFixed(1)} · Target ${input.targetBand.toFixed(1)}`
        : `Today's priority skill to stay balanced across all 4 bands`,
    skill: primarySkill,
    estimatedMinutes: coreMinutes,
    href: useWeakTypeHref ? input.weakestQuestionType!.practiceHref : primaryMeta.href,
    done: input.todayActivity.skillsCompleted.has(primarySkill),
    priority: "high",
  });

  // 2. Mistake Notebook Drill OR Daily Exam
  if (input.unmasteredMistakesCount > 0) {
    const drillBatch = Math.min(10, input.unmasteredMistakesCount);
    tasks.push({
      id: "mistakes-drill",
      titleVi: `Ôn lại ${drillBatch} câu từng làm sai trong Sổ tay`,
      titleEn: `Re-drill ${drillBatch} missed questions in Mistake Notebook`,
      subtitleVi: `Đang có ${input.unmasteredMistakesCount} câu chưa thuộc — làm đúng 2 lần liên tiếp để vượt bẫy`,
      subtitleEn: `${input.unmasteredMistakesCount} active mistakes — answer right twice in a row to master`,
      skill: "mistakes",
      estimatedMinutes: 10,
      href: "/mistakes",
      done: input.todayActivity.mistakesDrilled,
      priority: "high",
    });
  } else {
    tasks.push({
      id: "daily-exam",
      titleVi: "Hoàn thành Đề thi mỗi ngày (Daily Exam)",
      titleEn: "Complete today's Daily Exam sprint",
      subtitleVi: "Đề ngắn bấm giờ giúp giữ chuỗi Streak & so tốc độ trên Bảng xếp hạng",
      subtitleEn: "Quick timed sprint to protect your streak and climb the leaderboard",
      skill: "daily",
      estimatedMinutes: 10,
      href: "/daily-exam",
      done: input.todayActivity.dailyExamCompleted,
      priority: "normal",
    });
  }

  // 3. Flashcard SRS Review OR Video Dictation
  if (input.dueFlashcardsCount > 0) {
    const reviewBatch = Math.min(15, input.dueFlashcardsCount);
    tasks.push({
      id: "flashcards-srs",
      titleVi: `Ôn ${reviewBatch} thẻ Flashcard đến hạn (SRS)`,
      titleEn: `Review ${reviewBatch} due SRS Flashcards`,
      subtitleVi: "Nhắc từ vựng học thuật đúng thời điểm vàng để nhớ lâu",
      subtitleEn: "Spaced repetition review before words fade from memory",
      skill: "flashcards",
      estimatedMinutes: 8,
      href: "/flashcards",
      done: input.todayActivity.flashcardsReviewed,
      priority: "normal",
    });
  } else {
    tasks.push({
      id: "dictation-warmup",
      titleVi: "Nghe chép chính tả 1 video ngắn",
      titleEn: "Practice 1 short Video Dictation clip",
      subtitleVi: "Rèn phản xạ nối âm, số đếm và chính tả — cực hữu ích cho Listening",
      subtitleEn: "Sharpen connected speech, numbers, and spelling for Listening",
      skill: "dictation",
      estimatedMinutes: 10,
      href: "/luyen-nghe",
      done: input.todayActivity.dictationPracticed,
      priority: "normal",
    });
  }

  // 4. Complementary second skill when learner studies >= 60 min/day
  if (dailyStudyMinutes >= 60) {
    const secondarySkill = COMPLEMENTARY_SKILL[primarySkill];
    const secondaryMeta = SKILL_META[secondarySkill];
    const extraMinutes = dailyStudyMinutes >= 90 ? 30 : 20;
    tasks.push({
      id: `secondary-${secondarySkill}`,
      titleVi: secondaryMeta.taskTitleVi,
      titleEn: secondaryMeta.taskTitleEn,
      subtitleVi: `Bổ trợ ${secondaryMeta.nameVi} để cân bằng điểm Overall 4 kỹ năng`,
      subtitleEn: `Complementary ${secondaryMeta.nameEn} practice for a balanced Overall Band`,
      skill: secondarySkill,
      estimatedMinutes: extraMinutes,
      href: secondaryMeta.href,
      done: input.todayActivity.skillsCompleted.has(secondarySkill),
      priority: "normal",
    });
  }

  // 7-day Weekly Study Rhythm
  const rhythmTemplate: Array<{
    labelVi: string;
    labelEn: string;
    focusVi: string;
    focusEn: string;
  }> = [
    {
      labelVi: "T2",
      labelEn: "Mon",
      focusVi: "Reading + Sổ tay lỗi sai",
      focusEn: "Reading + Mistake Drill",
    },
    {
      labelVi: "T3",
      labelEn: "Tue",
      focusVi: "Listening + Chép chính tả",
      focusEn: "Listening + Dictation",
    },
    {
      labelVi: "T4",
      labelEn: "Wed",
      focusVi: "Writing Task 1/2 + Onie chấm",
      focusEn: "Writing Task 1/2 + Onie Rubric",
    },
    {
      labelVi: "T5",
      labelEn: "Thu",
      focusVi: "Speaking 3 Parts + Flashcards",
      focusEn: "Speaking 3 Parts + Flashcards",
    },
    {
      labelVi: "T6",
      labelEn: "Fri",
      focusVi: "Luyện kỹ năng yếu nhất",
      focusEn: "Weakest Skill Deep Dive",
    },
    {
      labelVi: "T7",
      labelEn: "Sat",
      focusVi:
        phase === "sprint"
          ? "Thi thử bấm giờ Full Test"
          : "Full Test Reading / Listening",
      focusEn:
        phase === "sprint"
          ? "Timed Full Mock Test"
          : "Full Reading / Listening Test",
    },
    {
      labelVi: "CN",
      labelEn: "Sun",
      focusVi: "Chữa lỗi tuần + Ôn Flashcard",
      focusEn: "Weekly Mistake Review + SRS",
    },
  ];

  const weeklyRhythm: WeeklyRhythmDay[] = rhythmTemplate.map((day, idx) => ({
    dayIndex: idx,
    labelVi: day.labelVi,
    labelEn: day.labelEn,
    focusVi: day.focusVi,
    focusEn: day.focusEn,
    minutes: idx === 5 ? Math.min(120, Math.round(dailyStudyMinutes * 1.3)) : dailyStudyMinutes,
    isToday: idx === todayIdx,
  }));

  const completedTasksCount = tasks.filter((t) => t.done).length;

  return {
    onboarded: input.onboarded,
    currentBand: input.currentBand,
    targetBand: input.targetBand,
    targetExamDate: input.targetExamDate,
    daysUntilExam,
    dailyStudyMinutes,
    phase,
    phaseLabelVi,
    phaseLabelEn,
    headlineVi,
    headlineEn,
    weakestSkill,
    todayTasks: tasks,
    completedTasksCount,
    weeklyRhythm,
  };
}
