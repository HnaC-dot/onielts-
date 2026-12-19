import "server-only";
import crypto from "node:crypto";
import { createSupabaseAdminClient, isSupabaseConfigured } from "./supabase/server";
import { isValidUuid } from "./db";
import { logError } from "./logger";
import { readStore, updateStore } from "./store";
import { isAnswerCorrect } from "./test-grader";
import { normalizeSectionToGroups } from "./test-groups";
import type { IeltsTest, QuestionType, TestQuestion, TestSection } from "./types";
import {
  computeNextMistakeMastery,
  extractPassageContextSnippet,
  resolveDrillOptions,
  type MistakeNotebookItem,
  type MistakeNotebookPayload,
} from "./mistake-notebook";

interface RawWrongAnswerRow {
  test_id: string;
  skill: "reading" | "listening";
  question_id: string;
  question_number: number;
  question_type: string;
  user_answer: string;
  created_at: string;
}

interface RawMasteryRow {
  test_id: string;
  question_id: string;
  consecutive_correct: number;
  wrong_count: number;
  last_user_answer: string;
  last_practiced_at: string;
  mastered_at: string | null;
}

function findQuestionInTest(
  test: Pick<IeltsTest, "sections">,
  questionId: string,
  questionNumber?: number
): {
  section: TestSection;
  question: TestQuestion;
  groupInstruction?: string;
  groupOptions?: string[];
} | null {
  for (const section of test.sections ?? []) {
    const groups = normalizeSectionToGroups(section);
    const groupByQid = new Map<string, { instruction?: string; options?: string[] }>();
    for (const grp of groups) {
      const opts = (grp.answerBank ?? []).map((o) =>
        o.text && o.id && o.text !== o.id ? `${o.id}. ${o.text}` : o.text || o.id
      );
      for (const qId of grp.questionIds) {
        groupByQid.set(qId, { instruction: grp.instruction, options: opts });
      }
    }
    const found =
      section.questions.find((q) => q.id === questionId) ??
      (questionNumber != null
        ? section.questions.find((q) => q.number === questionNumber)
        : undefined);
    if (found) {
      const meta = groupByQid.get(found.id);
      return {
        section,
        question: found,
        groupInstruction: meta?.instruction || section.instruction,
        groupOptions: meta?.options,
      };
    }
  }
  return null;
}

export class MistakeNotebookUnavailableError extends Error {
  constructor(message = "Không thể tải Sổ tay lỗi sai lúc này. Vui lòng thử lại sau.") {
    super(message);
    this.name = "MistakeNotebookUnavailableError";
  }
}

export async function getUserMistakeNotebook(
  userId: string
): Promise<MistakeNotebookPayload> {
  const wrongRows: RawWrongAnswerRow[] = [];
  const masteryMap = new Map<string, RawMasteryRow>();
  const testMap = new Map<
    string,
    Pick<IeltsTest, "id" | "slug" | "title_vi" | "title_en" | "skill" | "sections">
  >();

  if (!isSupabaseConfigured()) {
    const store = readStore();
    for (const ans of store.test_attempt_answers) {
      if (
        ans.user_id === userId &&
        !ans.is_correct &&
        (ans.skill === "reading" || ans.skill === "listening")
      ) {
        wrongRows.push({
          test_id: ans.test_id,
          skill: ans.skill,
          question_id: ans.question_id,
          question_number: ans.question_number,
          question_type: ans.question_type,
          user_answer: ans.user_answer,
          created_at: ans.created_at,
        });
      }
    }
    for (const m of store.user_mistake_mastery ?? []) {
      if (m.user_id === userId) {
        masteryMap.set(`${m.test_id}:${m.question_id}`, {
          test_id: m.test_id,
          question_id: m.question_id,
          consecutive_correct: m.consecutive_correct,
          wrong_count: m.wrong_count,
          last_user_answer: m.last_user_answer,
          last_practiced_at: m.last_practiced_at,
          mastered_at: m.mastered_at,
        });
      }
    }
    for (const t of store.ielts_tests) {
      testMap.set(t.id, t);
    }
  } else if (isValidUuid(userId)) {
    const sb = createSupabaseAdminClient();
    if (!sb) {
      logError("mistakes.notebook_missing_admin_client", new Error("Supabase admin client unavailable"));
      throw new MistakeNotebookUnavailableError();
    }

    const [answersRes, masteryRes] = await Promise.all([
      sb
        .from("test_attempt_answers")
        .select(
          "test_id, skill, question_id, question_number, question_type, user_answer, created_at"
        )
        .eq("user_id", userId)
        .eq("is_correct", false)
        .in("skill", ["reading", "listening"])
        .order("created_at", { ascending: false })
        .limit(400),
      sb
        .from("user_mistake_mastery")
        .select(
          "test_id, question_id, consecutive_correct, wrong_count, last_user_answer, last_practiced_at, mastered_at"
        )
        .eq("user_id", userId)
        .limit(500),
    ]);

    if (answersRes.error) {
      logError("mistakes.notebook_answers_query_failed", new Error(answersRes.error.message), {
        code: answersRes.error.code ?? null,
      });
      throw new MistakeNotebookUnavailableError();
    }

    for (const row of answersRes.data ?? []) {
      const skill = row.skill === "listening" ? "listening" : "reading";
      wrongRows.push({
        test_id: String(row.test_id),
        skill,
        question_id: String(row.question_id),
        question_number: Number(row.question_number ?? 0),
        question_type: String(row.question_type ?? "mcq"),
        user_answer: String(row.user_answer ?? ""),
        created_at: String(row.created_at ?? ""),
      });
    }

    if (masteryRes.error) {
      if (masteryRes.error.code !== "42P01") {
        logError("mistakes.notebook_mastery_query_failed", new Error(masteryRes.error.message), {
          code: masteryRes.error.code ?? null,
        });
      }
    } else {
      for (const m of masteryRes.data ?? []) {
        const key = `${m.test_id}:${m.question_id}`;
        masteryMap.set(key, {
          test_id: String(m.test_id),
          question_id: String(m.question_id),
          consecutive_correct: Number(m.consecutive_correct ?? 0),
          wrong_count: Number(m.wrong_count ?? 1),
          last_user_answer: String(m.last_user_answer ?? ""),
          last_practiced_at: String(m.last_practiced_at ?? ""),
          mastered_at: m.mastered_at ? String(m.mastered_at) : null,
        });
      }
    }

    const uniqueTestIds = [...new Set(wrongRows.map((r) => r.test_id))].slice(0, 40);
    if (uniqueTestIds.length > 0) {
      const { data: testsData, error: testsError } = await sb
        .from("ielts_tests")
        .select("id, slug, title_vi, title_en, skill, sections:test_data->sections")
        .in("id", uniqueTestIds);
      if (testsError) {
        logError("mistakes.notebook_tests_query_failed", new Error(testsError.message), {
          code: testsError.code ?? null,
        });
        throw new MistakeNotebookUnavailableError();
      }
      for (const row of testsData ?? []) {
        testMap.set(String(row.id), {
          id: String(row.id),
          slug: String(row.slug),
          title_vi: String(row.title_vi ?? ""),
          title_en: String(row.title_en ?? row.title_vi ?? ""),
          skill: row.skill as IeltsTest["skill"],
          sections: Array.isArray(row.sections) ? (row.sections as unknown as TestSection[]) : [],
        });
      }
    }
  }

  // Deduplicate wrong answers per (test_id, question_id)
  const grouped = new Map<
    string,
    { latest: RawWrongAnswerRow; occurrences: number }
  >();
  for (const row of wrongRows) {
    const key = `${row.test_id}:${row.question_id}`;
    const existing = grouped.get(key);
    if (!existing) {
      grouped.set(key, { latest: row, occurrences: 1 });
    } else {
      existing.occurrences += 1;
      if (row.created_at > existing.latest.created_at) {
        existing.latest = row;
      }
    }
  }

  const items: MistakeNotebookItem[] = [];
  const typeCounts = new Map<string, { activeCount: number; masteredCount: number }>();

  for (const [key, entry] of grouped.entries()) {
    const test = testMap.get(entry.latest.test_id);
    if (!test) continue;

    const located = findQuestionInTest(
      test,
      entry.latest.question_id,
      entry.latest.question_number
    );
    if (!located) continue;

    const mastery = masteryMap.get(key);
    // If learner got it wrong again in a real test AFTER mastering it, reactivate it
    const wrongAfterMastered = Boolean(
      mastery?.mastered_at && entry.latest.created_at > mastery.mastered_at
    );
    const isMastered = Boolean(mastery?.mastered_at) && !wrongAfterMastered;
    const consecutiveCorrect = wrongAfterMastered
      ? 0
      : mastery?.consecutive_correct ?? 0;
    const wrongCount = Math.max(entry.occurrences, mastery?.wrong_count ?? 1);
    const lastUserAnswer =
      mastery && mastery.last_practiced_at > entry.latest.created_at
        ? mastery.last_user_answer
        : entry.latest.user_answer;

    const options = resolveDrillOptions(
      located.question.type,
      located.question.options?.length ? located.question.options : located.groupOptions
    );

    const item: MistakeNotebookItem = {
      key,
      testId: test.id,
      testSlug: test.slug,
      testTitleVi: test.title_vi,
      testTitleEn: test.title_en || test.title_vi,
      skill: entry.latest.skill,
      sectionTitle: located.section.title,
      sectionInstruction: located.groupInstruction,
      passageSnippet:
        entry.latest.skill === "reading"
          ? extractPassageContextSnippet(
              located.section.passage,
              located.question.sectionRef
            )
          : undefined,
      audioUrl:
        entry.latest.skill === "listening" ? located.section.audioUrl : undefined,
      questionId: located.question.id,
      questionNumber: located.question.number,
      questionType: located.question.type,
      prompt: located.question.prompt,
      options,
      lastUserAnswer,
      wrongCount,
      consecutiveCorrect,
      isMastered,
      masteredAt: isMastered ? mastery?.mastered_at ?? null : null,
      lastWrongAt: entry.latest.created_at,
      acceptedAnswers: located.question.correctAnswers ?? [],
      explanationVi: located.question.explanation_vi ?? "",
      explanationEn: located.question.explanation_en ?? "",
      sectionRef: located.question.sectionRef,
    };

    items.push(item);

    const tc = typeCounts.get(String(located.question.type)) ?? {
      activeCount: 0,
      masteredCount: 0,
    };
    if (isMastered) tc.masteredCount += 1;
    else tc.activeCount += 1;
    typeCounts.set(String(located.question.type), tc);
  }

  // Active mistakes first (most recent / most repeated), then mastered
  items.sort((a, b) => {
    if (a.isMastered !== b.isMastered) return a.isMastered ? 1 : -1;
    if (b.wrongCount !== a.wrongCount) return b.wrongCount - a.wrongCount;
    return b.lastWrongAt.localeCompare(a.lastWrongAt);
  });

  const activeCount = items.filter((i) => !i.isMastered).length;
  const masteredCount = items.length - activeCount;

  const typeBreakdown = [...typeCounts.entries()]
    .map(([type, counts]) => ({ type, ...counts }))
    .sort((a, b) => b.activeCount - a.activeCount || b.masteredCount - a.masteredCount);

  return {
    items,
    activeCount,
    masteredCount,
    totalCount: items.length,
    typeBreakdown,
  };
}

export async function recordMistakeDrillAttempt(
  userId: string,
  input: { testId: string; questionId: string; userAnswer: string }
): Promise<
  | {
      ok: true;
      isCorrect: boolean;
      acceptedAnswers: string[];
      explanationVi: string;
      explanationEn: string;
      sectionRef?: string;
      consecutiveCorrect: number;
      wrongCount: number;
      isMastered: boolean;
      masteredAt: string | null;
      tablePending?: boolean;
    }
  | { ok: false; status: number; error: string }
> {
  let test: Pick<IeltsTest, "id" | "skill" | "sections"> | null = null;
  let existingMastery = { consecutiveCorrect: 0, wrongCount: 1 };

  if (!isSupabaseConfigured()) {
    const store = readStore();
    const found = store.ielts_tests.find((t) => t.id === input.testId);
    if (found) {
      test = { id: found.id, skill: found.skill, sections: found.sections };
    }
    const prev = (store.user_mistake_mastery ?? []).find(
      (m) =>
        m.user_id === userId &&
        m.test_id === input.testId &&
        m.question_id === input.questionId
    );
    if (prev) {
      existingMastery = {
        consecutiveCorrect: prev.consecutive_correct,
        wrongCount: prev.wrong_count,
      };
    }
  } else {
    if (!isValidUuid(userId) || !isValidUuid(input.testId)) {
      return { ok: false, status: 400, error: "Mã đề thi hoặc tài khoản không hợp lệ." };
    }
    const sb = createSupabaseAdminClient();
    if (!sb) {
      return { ok: false, status: 503, error: "Dịch vụ cơ sở dữ liệu tạm thời gián đoạn." };
    }
    const [testRes, prevRes] = await Promise.all([
      sb
        .from("ielts_tests")
        .select("id, skill, sections:test_data->sections")
        .eq("id", input.testId)
        .maybeSingle(),
      sb
        .from("user_mistake_mastery")
        .select("consecutive_correct, wrong_count")
        .eq("user_id", userId)
        .eq("test_id", input.testId)
        .eq("question_id", input.questionId)
        .maybeSingle(),
    ]);

    if (testRes.error) {
      logError("mistakes.drill_test_query_failed", new Error(testRes.error.message), {
        code: testRes.error.code ?? null,
      });
      return {
        ok: false,
        status: 503,
        error: "Dịch vụ cơ sở dữ liệu tạm thời gián đoạn. Vui lòng thử lại sau.",
      };
    }

    if (testRes.data) {
      test = {
        id: String(testRes.data.id),
        skill: testRes.data.skill as IeltsTest["skill"],
        sections: Array.isArray(testRes.data.sections)
          ? (testRes.data.sections as unknown as TestSection[])
          : [],
      };
    }
    if (!prevRes.error && prevRes.data) {
      existingMastery = {
        consecutiveCorrect: Number(prevRes.data.consecutive_correct ?? 0),
        wrongCount: Number(prevRes.data.wrong_count ?? 1),
      };
    }
  }

  if (!test || (test.skill !== "reading" && test.skill !== "listening")) {
    return { ok: false, status: 404, error: "Không tìm thấy đề thi tương ứng." };
  }

  const located = findQuestionInTest(test, input.questionId);
  if (!located) {
    return { ok: false, status: 404, error: "Không tìm thấy câu hỏi cần ôn." };
  }

  const isCorrect = isAnswerCorrect(
    input.userAnswer,
    located.question.correctAnswers ?? [],
    located.question.type as QuestionType,
    { allowNumberWordEquivalence: true }
  );

  const nowIso = new Date().toISOString();
  const next = computeNextMistakeMastery(existingMastery, isCorrect, nowIso);
  let tablePending = false;

  if (!isSupabaseConfigured()) {
    updateStore((store) => {
      if (!Array.isArray(store.user_mistake_mastery)) {
        store.user_mistake_mastery = [];
      }
      const idx = store.user_mistake_mastery.findIndex(
        (m) =>
          m.user_id === userId &&
          m.test_id === input.testId &&
          m.question_id === located.question.id
      );
      const record = {
        id: idx >= 0 ? store.user_mistake_mastery[idx].id : `mm-${crypto.randomUUID()}`,
        user_id: userId,
        test_id: input.testId,
        question_id: located.question.id,
        question_number: located.question.number,
        skill: test!.skill as "reading" | "listening",
        question_type: String(located.question.type),
        consecutive_correct: next.consecutiveCorrect,
        wrong_count: next.wrongCount,
        last_user_answer: input.userAnswer.trim(),
        last_practiced_at: nowIso,
        mastered_at: next.masteredAt,
        created_at: idx >= 0 ? store.user_mistake_mastery[idx].created_at : nowIso,
      };
      if (idx >= 0) store.user_mistake_mastery[idx] = record;
      else store.user_mistake_mastery.unshift(record);
    });
  } else {
    const sb = createSupabaseAdminClient();
    if (sb) {
      const { error } = await sb.from("user_mistake_mastery").upsert(
        {
          user_id: userId,
          test_id: input.testId,
          question_id: located.question.id,
          question_number: located.question.number,
          skill: test.skill,
          question_type: String(located.question.type),
          consecutive_correct: next.consecutiveCorrect,
          wrong_count: next.wrongCount,
          last_user_answer: input.userAnswer.trim(),
          last_practiced_at: nowIso,
          mastered_at: next.masteredAt,
        },
        { onConflict: "user_id,test_id,question_id" }
      );
      if (error) {
        if (error.code === "42P01" || error.code === "42501") {
          tablePending = true;
        } else {
          logError("mistakes.drill_mastery_upsert_failed", new Error(error.message), {
            code: error.code ?? null,
          });
        }
      }
    }
  }

  return {
    ok: true,
    isCorrect,
    acceptedAnswers: located.question.correctAnswers ?? [],
    explanationVi: located.question.explanation_vi ?? "",
    explanationEn: located.question.explanation_en ?? "",
    sectionRef: located.question.sectionRef,
    consecutiveCorrect: next.consecutiveCorrect,
    wrongCount: next.wrongCount,
    isMastered: next.isMastered,
    masteredAt: next.masteredAt,
    ...(tablePending ? { tablePending: true } : {}),
  };
}
