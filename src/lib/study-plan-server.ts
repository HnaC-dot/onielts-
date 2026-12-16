import "server-only";
import { createSupabaseAdminClient, isSupabaseConfigured } from "./supabase/server";
import { readStore } from "./store";
import { isValidUuid } from "./db";
import { getVietnamDateString } from "./utils";
import type { IeltsSkill, SessionUser } from "./types";
import type { ProgressSummaryPayload } from "./progress-shared";
import {
  buildDailyStudyPlan,
  type DailyStudyPlanPayload,
} from "./study-plan";

/**
 * Loads the learner's personalized Daily Study Plan using today's Vietnam-date activity,
 * due SRS flashcards, unmastered mistake count, and estimated bands.
 */
export async function getUserStudyPlan(
  user: SessionUser,
  progressSummary?: ProgressSummaryPayload | null
): Promise<DailyStudyPlanPayload> {
  const vnToday = getVietnamDateString();
  const dayStartUtc = new Date(`${vnToday}T00:00:00+07:00`).toISOString();

  const estimatedBands = progressSummary?.estimatedBands ?? {
    reading: null,
    listening: null,
    writing: null,
    speaking: null,
  };
  const weakestType = progressSummary?.questionTypeStats?.[0]
    ? {
        labelVi: progressSummary.questionTypeStats[0].labelVi,
        labelEn: progressSummary.questionTypeStats[0].labelEn,
        practiceHref: progressSummary.questionTypeStats[0].practiceHref,
      }
    : null;

  const skillsCompleted = new Set<IeltsSkill>();
  let dailyExamCompleted = false;
  let flashcardsReviewed = false;
  let dictationPracticed = false;
  let mistakesDrilled = false;
  let dueFlashcardsCount = 0;
  let unmasteredMistakesCount = 0;

  if (!isSupabaseConfigured()) {
    const store = readStore();
    const nowIso = new Date().toISOString();

    for (const a of store.test_attempts) {
      if (a.user_id === user.id && a.completed_at >= dayStartUtc) {
        skillsCompleted.add(a.skill);
      }
    }
    for (const w of store.writing_submissions) {
      if (w.user_id === user.id && w.created_at >= dayStartUtc) {
        skillsCompleted.add("writing");
      }
    }
    for (const s of store.speaking_submissions) {
      if (s.user_id === user.id && s.created_at >= dayStartUtc) {
        skillsCompleted.add("speaking");
      }
    }
    dailyExamCompleted = store.daily_exam_attempts.some(
      (d) => d.user_id === user.id && d.exam_date === vnToday && d.is_completed
    );

    const userCards = store.flashcards.filter((c) => c.user_id === user.id);
    dueFlashcardsCount = userCards.filter(
      (c) => !c.next_review_at || c.next_review_at <= nowIso
    ).length;
    flashcardsReviewed = userCards.some(
      (c) => c.repetitions > 0 && c.next_review_at > nowIso
    );

    // Count unmastered mistakes from test_attempt_answers & user_mistake_mastery
    const masteryMap = new Map(
      (store.user_mistake_mastery ?? [])
        .filter((m) => m.user_id === user.id)
        .map((m) => [`${m.test_id}:${m.question_id}`, m])
    );
    mistakesDrilled = (store.user_mistake_mastery ?? []).some(
      (m) => m.user_id === user.id && m.last_practiced_at >= dayStartUtc
    );
    const wrongKeys = new Set<string>();
    for (const ans of store.test_attempt_answers) {
      if (
        ans.user_id === user.id &&
        !ans.is_correct &&
        (ans.skill === "reading" || ans.skill === "listening")
      ) {
        const key = `${ans.test_id}:${ans.question_id}`;
        const m = masteryMap.get(key);
        if (!m?.mastered_at) wrongKeys.add(key);
      }
    }
    unmasteredMistakesCount = wrongKeys.size;
  } else if (isValidUuid(user.id)) {
    const sb = createSupabaseAdminClient();
    if (sb) {
      const nowIso = new Date().toISOString();
      const [
        todayAttemptsRes,
        todayWritingRes,
        todaySpeakingRes,
        todayDailyRes,
        dueCardsRes,
        reviewedTodayRes,
        dictationTodayRes,
        wrongAnswersRes,
        masteryRes,
      ] = await Promise.all([
        sb
          .from("test_attempts")
          .select("skill")
          .eq("user_id", user.id)
          .gte("completed_at", dayStartUtc)
          .limit(30),
        sb
          .from("writing_submissions")
          .select("id")
          .eq("user_id", user.id)
          .gte("created_at", dayStartUtc)
          .limit(1),
        sb
          .from("speaking_submissions")
          .select("id")
          .eq("user_id", user.id)
          .gte("created_at", dayStartUtc)
          .limit(1),
        sb
          .from("daily_exam_attempts")
          .select("id, daily_exams!inner(exam_date)")
          .eq("user_id", user.id)
          .eq("is_completed", true)
          .eq("daily_exams.exam_date", vnToday)
          .limit(1),
        sb
          .from("flashcards")
          .select("id", { count: "exact", head: true })
          .eq("user_id", user.id)
          .lte("next_review_at", nowIso),
        sb
          .from("flashcards")
          .select("id")
          .eq("user_id", user.id)
          .gt("repetitions", 0)
          .gt("next_review_at", nowIso)
          .limit(1),
        sb
          .from("youtube_dictation_progress")
          .select("id")
          .eq("user_id", user.id)
          .gte("updated_at", dayStartUtc)
          .limit(1),
        sb
          .from("test_attempt_answers")
          .select("test_id, question_id")
          .eq("user_id", user.id)
          .eq("is_correct", false)
          .in("skill", ["reading", "listening"])
          .order("created_at", { ascending: false })
          .limit(300),
        sb
          .from("user_mistake_mastery")
          .select("test_id, question_id, mastered_at, last_practiced_at")
          .eq("user_id", user.id)
          .limit(500),
      ]);

      for (const row of todayAttemptsRes.data ?? []) {
        const sk = row.skill as IeltsSkill;
        if (sk) skillsCompleted.add(sk);
      }
      if ((todayWritingRes.data?.length ?? 0) > 0) skillsCompleted.add("writing");
      if ((todaySpeakingRes.data?.length ?? 0) > 0) skillsCompleted.add("speaking");
      dailyExamCompleted = (todayDailyRes.data?.length ?? 0) > 0;
      dueFlashcardsCount = dueCardsRes.count ?? 0;
      flashcardsReviewed = (reviewedTodayRes.data?.length ?? 0) > 0;
      if (!dictationTodayRes.error) {
        dictationPracticed = (dictationTodayRes.data?.length ?? 0) > 0;
      }

      const masteryMap = new Map<string, { mastered_at: string | null; last_practiced_at: string }>();
      if (!masteryRes.error) {
        for (const m of masteryRes.data ?? []) {
          const key = `${m.test_id}:${m.question_id}`;
          masteryMap.set(key, {
            mastered_at: m.mastered_at ? String(m.mastered_at) : null,
            last_practiced_at: String(m.last_practiced_at ?? ""),
          });
          if (String(m.last_practiced_at ?? "") >= dayStartUtc) {
            mistakesDrilled = true;
          }
        }
      }

      const activeWrongKeys = new Set<string>();
      if (!wrongAnswersRes.error) {
        for (const row of wrongAnswersRes.data ?? []) {
          const key = `${row.test_id}:${row.question_id}`;
          const m = masteryMap.get(key);
          if (!m?.mastered_at) {
            activeWrongKeys.add(key);
          }
        }
      }
      unmasteredMistakesCount = activeWrongKeys.size;
    }
  }

  return buildDailyStudyPlan({
    onboarded: Boolean(user.study_plan_onboarded_at),
    currentBand: user.current_band ?? null,
    targetBand: Number(user.target_band || 6.5),
    targetExamDate: user.target_exam_date ? String(user.target_exam_date).slice(0, 10) : null,
    dailyStudyMinutes: Number(user.daily_study_minutes || 45),
    vnToday,
    estimatedBands,
    weakestQuestionType: weakestType,
    dueFlashcardsCount,
    unmasteredMistakesCount,
    todayActivity: {
      skillsCompleted,
      dailyExamCompleted,
      flashcardsReviewed,
      dictationPracticed,
      mistakesDrilled,
    },
  });
}
