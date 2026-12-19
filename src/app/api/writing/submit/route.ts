import { studyUsage } from "@/lib/study-offer";
import { logError } from "@/lib/logger";
import { NextResponse } from "next/server";
import { z } from "zod";
import { verifySameOrigin } from "@/lib/admin-auth";
import { getCurrentUser } from "@/lib/auth";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";
import { checkUsageLimit, reserveUsageLimit } from "@/lib/usage-limits";
import {
  aiDeadline,
  generateStructuredAi,
  getActiveAiModel,
  sanitizeUserDataForPrompt,
} from "@/lib/ai";
import {
  persistGradedSubmission,
  buildAiErrorResponse,
  buildAuthRequiredResponse,
  buildQuotaDeniedResponse,
} from "@/lib/ai-route-helpers";
import { calculateCriterionBand } from "@/lib/band-calculator";
import {
  finalizeAiQuotaRecord,
  findWritingSubmissionsBySubmissionId,
  releaseAiQuotaRecord,
  saveWritingSubmissions,
  type WritingSubmissionInput,
} from "@/lib/db";
import { runIdempotentAiSubmit } from "@/lib/ai-submit-idempotency";
import type { WritingSubmission } from "@/lib/types";
import { getWritingTestBySlug } from "@/lib/writing-catalog";
import { countWords } from "@/lib/writing-diff";
import {
  detectWritingInlineIssues,
  mergeWritingInlineIssues,
} from "@/lib/writing-inline-issues";
import type {
  GradingResult,
  TaskGradingResult,
  WritingAiInlineIssue,
  WritingTask,
} from "@/lib/writing.types";

export const maxDuration = 60;

const submitRequestSchema = z.object({
  testSlug: z.string().trim().min(1).max(200),
  submissionId: z.string().trim().min(8).max(120).optional(),
  elapsedSeconds: z.number().min(0).max(86_400).optional().default(0),
  practicePart: z.union([z.literal(1), z.literal(2)]).optional(),
  answers: z
    .array(
      z.object({
        partNumber: z.union([z.literal(1), z.literal(2)]),
        essay: z.string().max(8_000),
      })
    )
    .min(1)
    .max(2),
  taskDurations: z
    .object({
      task1Seconds: z.number().min(0).max(7200),
      task2Seconds: z.number().min(0).max(7200),
    })
    .optional(),
  task1ImageDescription: z.string().max(4_000).nullable().optional(),
});

const criterionAiSchema = z.object({
  score: z.number().min(0).max(9),
  comment: z.string().min(8),
  strengths: z.array(z.string()).max(3).optional().default([]),
  improvements: z.array(z.string()).max(3).optional().default([]),
});

const inlineIssueAiSchema = z.object({
  quote: z.string().trim().min(1).max(160),
  suggestion: z.string().trim().min(1).max(200),
  reason: z.string().trim().min(4).max(200),
  category: z.enum(["grammar", "spelling", "lexical"]).optional().default("grammar"),
});

const taskAiSchema = z.object({
  vocabularyComplexity: z.string().min(2).max(60),
  grammarMistakes: z.number().int().min(0).max(200),
  vocabularyRepetition: z.enum(["Low", "Moderate", "High"]),
  inlineIssues: z.array(inlineIssueAiSchema).max(10).optional().default([]),
  criteria: z.object({
    taskResponse: criterionAiSchema,
    coherenceCohesion: criterionAiSchema,
    lexicalResource: criterionAiSchema,
    grammaticalRangeAccuracy: criterionAiSchema,
  }),
});

function roundHalfBand(raw: number): number {
  return Math.round(Math.min(9, Math.max(0, raw)) * 2) / 2;
}

function buildEmptyTaskResult(
  partNumber: 1 | 2,
  taskMeta: WritingTask,
  imageDescription: string | null
): TaskGradingResult {
  const unattemptedNote = `Bạn chưa viết nội dung (hoặc dưới 10 từ) cho Task ${partNumber}. Hãy viết đủ bài và nộp lại để Onie chấm 4 tiêu chí.`;
  return {
    partNumber,
    overallBand: 0,
    summaryMetrics: {
      vocabularyComplexity: "Chưa đủ dữ liệu",
      grammarMistakes: 0,
      vocabularyRepetition: "Low",
    },
    inlineIssues: [],
    criteria: {
      taskResponse: { score: 0, comment: unattemptedNote },
      coherenceCohesion: { score: 0, comment: unattemptedNote },
      lexicalResource: { score: 0, comment: unattemptedNote },
      grammaticalRangeAccuracy: { score: 0, comment: unattemptedNote },
    },
    imageDescription,
    samples: taskMeta.samples,
  };
}

function buildMockTaskAi(
  partNumber: 1 | 2,
  essay: string
): z.infer<typeof taskAiSchema> {
  const wc = countWords(essay);
  const minWords = partNumber === 1 ? 150 : 250;
  const ratio = Math.min(1, wc / minWords);
  const base = ratio >= 1 ? 6.5 : ratio >= 0.65 ? 6.0 : 5.5;
  const localIssues = detectWritingInlineIssues(essay);
  const cappedIssues = localIssues.slice(0, 10);
  return {
    vocabularyComplexity: base >= 6.5 ? "B2 - Upper Intermediate" : "B1 - Intermediate",
    grammarMistakes: localIssues.length,
    vocabularyRepetition: base >= 6.5 ? "Moderate" : "High",
    inlineIssues: cappedIssues.map((item) => ({
      quote: item.text,
      suggestion: item.suggestion,
      reason: item.reason,
      category: item.category ?? "grammar",
    })),
    criteria: {
      taskResponse: {
        score: base,
        comment: `Bài viết có ${wc} từ (${wc < minWords ? `dưới mức khuyến nghị ${minWords} từ` : `đạt yêu cầu độ dài tối thiểu ${minWords} từ`}). Cần phát triển sâu hơn luận điểm chính và dẫn chứng.`,
        strengths: ["Bám sát chủ đề yêu cầu của đề bài."],
        improvements: ["Mở rộng phân tích cụ thể và rà soát cấu trúc câu kết luận."],
      },
      coherenceCohesion: {
        score: base,
        comment: "Bố cục đoạn văn rõ ràng; nên đa dạng hóa phương tiện liên kết tự nhiên thay vì lặp từ nối cơ bản.",
        strengths: ["Có phân tách đoạn mở bài, thân bài và kết bài."],
        improvements: ["Tăng tính mạch lạc giữa câu chủ đề và câu giải thích."],
      },
      lexicalResource: {
        score: base,
        comment: "Vốn từ đủ diễn đạt ý chính; cần bổ sung collocations học thuật để nâng lên Band 7.0+.",
        strengths: ["Ít lỗi chính tả nghiêm trọng gây hiểu nhầm."],
        improvements: ["Thay các tính từ phổ thông bằng cụm từ học thuật chính xác hơn."],
      },
      grammaticalRangeAccuracy: {
        score: base,
        comment: "Kết hợp được câu đơn và câu ghép; chú ý chia động từ, mạo từ và mệnh đề quan hệ.",
        strengths: ["Cấu trúc câu cơ bản nhìn chung rõ nghĩa."],
        improvements: ["Bổ sung cấu trúc câu phức và kiểm tra lại thì động từ."],
      },
    },
  };
}

function normalizeTaskGrading(
  partNumber: 1 | 2,
  essay: string,
  aiTask: z.infer<typeof taskAiSchema>,
  taskMeta: WritingTask,
  imageDescription: string | null
): TaskGradingResult {
  const ta = roundHalfBand(aiTask.criteria.taskResponse.score);
  const cc = roundHalfBand(aiTask.criteria.coherenceCohesion.score);
  const lr = roundHalfBand(aiTask.criteria.lexicalResource.score);
  const gra = roundHalfBand(aiTask.criteria.grammaticalRangeAccuracy.score);
  const overallBand = calculateCriterionBand(ta, cc, lr, gra).band;

  // Verify AI inline issues verbatim against the essay and merge with local surface checks
  // so summaryMetrics.grammarMistakes and the highlighted spans in BandScorePanel match 100%.
  const resolvedIssues = mergeWritingInlineIssues(essay, aiTask.inlineIssues);
  const normalizedInlineIssues: WritingAiInlineIssue[] = resolvedIssues.map((item) => ({
    quote: item.text,
    suggestion: item.suggestion,
    reason: item.reason,
    category: item.category ?? "grammar",
  }));

  return {
    partNumber,
    overallBand,
    summaryMetrics: {
      vocabularyComplexity: aiTask.vocabularyComplexity,
      grammarMistakes: normalizedInlineIssues.length,
      vocabularyRepetition: aiTask.vocabularyRepetition,
    },
    inlineIssues: normalizedInlineIssues,
    criteria: {
      taskResponse: {
        score: ta,
        comment: aiTask.criteria.taskResponse.comment,
        strengths: aiTask.criteria.taskResponse.strengths,
        improvements: aiTask.criteria.taskResponse.improvements,
      },
      coherenceCohesion: {
        score: cc,
        comment: aiTask.criteria.coherenceCohesion.comment,
        strengths: aiTask.criteria.coherenceCohesion.strengths,
        improvements: aiTask.criteria.coherenceCohesion.improvements,
      },
      lexicalResource: {
        score: lr,
        comment: aiTask.criteria.lexicalResource.comment,
        strengths: aiTask.criteria.lexicalResource.strengths,
        improvements: aiTask.criteria.lexicalResource.improvements,
      },
      grammaticalRangeAccuracy: {
        score: gra,
        comment: aiTask.criteria.grammaticalRangeAccuracy.comment,
        strengths: aiTask.criteria.grammaticalRangeAccuracy.strengths,
        improvements: aiTask.criteria.grammaticalRangeAccuracy.improvements,
      },
    },
    imageDescription,
    samples: taskMeta.samples,
  };
}

function reconstructWritingGradingFromSaved(
  savedRows: WritingSubmission[],
  testSlug: string,
  task1Meta: WritingTask,
  task2Meta: WritingTask,
  resolvedTask1ImageDesc: string | null,
  onlyPart: 1 | 2 | null
): GradingResult {
  const row1 = savedRows.find((r) => r.task_type === "academic_t1" || r.task_type === "general_t1");
  const row2 = savedRows.find((r) => r.task_type === "task_2");

  const toTaskResult = (
    partNumber: 1 | 2,
    row: WritingSubmission | undefined,
    meta: WritingTask,
    imageDesc: string | null
  ): TaskGradingResult => {
    if (!row) return buildEmptyTaskResult(partNumber, meta, imageDesc);
    const ev = row.evaluation;
    const inlineIssues: WritingAiInlineIssue[] = (ev.inlineErrors ?? []).map((e) => ({
      quote: e.original,
      suggestion: e.correction,
      reason: e.explanationVi,
      category:
        e.category === "vocabulary"
          ? "lexical"
          : e.category === "spelling"
          ? "spelling"
          : "grammar",
    }));
    return {
      partNumber,
      overallBand: roundHalfBand(row.overall_band),
      summaryMetrics: {
        vocabularyComplexity: row.overall_band >= 6.5 ? "B2 - Upper Intermediate" : "B1 - Intermediate",
        grammarMistakes: inlineIssues.length,
        vocabularyRepetition: "Moderate",
      },
      inlineIssues,
      criteria: {
        taskResponse: {
          score: ev.criteria.taskResponse.band,
          comment: ev.criteria.taskResponse.feedbackVi,
          strengths: ev.strengthsVi ?? [],
          improvements: ev.improvementsVi ?? [],
        },
        coherenceCohesion: {
          score: ev.criteria.coherenceCohesion.band,
          comment: ev.criteria.coherenceCohesion.feedbackVi,
        },
        lexicalResource: {
          score: ev.criteria.lexicalResource.band,
          comment: ev.criteria.lexicalResource.feedbackVi,
        },
        grammaticalRangeAccuracy: {
          score: ev.criteria.grammaticalRange.band,
          comment: ev.criteria.grammaticalRange.feedbackVi,
        },
      },
      imageDescription: imageDesc,
      samples: meta.samples,
    };
  };

  const part1Result = toTaskResult(1, row1, task1Meta, resolvedTask1ImageDesc);
  const part2Result = toTaskResult(2, row2, task2Meta, null);
  const overallBand =
    onlyPart === 1
      ? part1Result.overallBand
      : onlyPart === 2
      ? part2Result.overallBand
      : roundHalfBand((part1Result.overallBand + part2Result.overallBand * 2) / 3);

  return {
    testSlug,
    overallBand,
    gradedAt: (row2 ?? row1)?.created_at ?? new Date().toISOString(),
    tasks: {
      1: part1Result,
      2: part2Result,
    },
  };
}

export async function POST(req: Request) {
  const startedAt = Date.now();
  const deadlineMs = aiDeadline(maxDuration);
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Nguồn yêu cầu không hợp lệ." }, { status: 403 });
  }

  const user = await getCurrentUser();
  if (!user) {
    return buildAuthRequiredResponse("Vui lòng đăng nhập để nộp bài và chấm Writing với Onie.");
  }

  const clientKey = getRequestClientKey(req, user.id);
  const rate = await checkRateLimit(`writing-cbt-submit:${clientKey}`, 10, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Bạn thao tác quá nhanh. Vui lòng chờ ${rate.retryAfterSec} giây.` },
      { status: 429 }
    );
  }

  let parsedData: z.infer<typeof submitRequestSchema>;
  try {
    const body = await req.json();
    const parsed = submitRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu bài thi Writing không hợp lệ." },
        { status: 400 }
      );
    }
    parsedData = parsed.data;
  } catch {
    return NextResponse.json({ error: "Dữ liệu bài thi Writing không hợp lệ." }, { status: 400 });
  }

  const test = await getWritingTestBySlug(parsedData.testSlug);
  if (!test) {
    return NextResponse.json({ error: "Không tìm thấy đề thi Writing này." }, { status: 404 });
  }

  const onlyPart = parsedData.practicePart ?? null;
  const part1Essay =
    onlyPart === 2 ? "" : (parsedData.answers.find((a) => a.partNumber === 1)?.essay ?? "").trim();
  const part2Essay =
    onlyPart === 1 ? "" : (parsedData.answers.find((a) => a.partNumber === 2)?.essay ?? "").trim();
  const part1Words = countWords(part1Essay);
  const part2Words = countWords(part2Essay);
  const hasPart1 = part1Words >= 10;
  const hasPart2 = part2Words >= 10;

  if (!hasPart1 && !hasPart2) {
    const emptyMsg =
      onlyPart === 1
        ? "Vui lòng viết tối thiểu 10 từ cho Task 1 trước khi gửi Onie chấm."
        : onlyPart === 2
        ? "Vui lòng viết tối thiểu 10 từ cho Task 2 trước khi gửi Onie chấm."
        : "Vui lòng viết tối thiểu 10 từ cho ít nhất một bài (Task 1 hoặc Task 2) trước khi gửi Onie chấm.";
    return NextResponse.json({ error: emptyMsg }, { status: 400 });
  }

  const submissionId = parsedData.submissionId ?? null;
  const task1Meta = test.tasks[0];
  const task2Meta = test.tasks[1];
  // MASTER-031: NEVER trust client-supplied task1ImageDescription (prevents prompt spoofing).
  // Always read the reference chart description strictly from server DB test metadata.
  const resolvedTask1ImageDesc = task1Meta.imageDescription?.trim() || null;

  const { outcome } = await runIdempotentAiSubmit(
    "writing",
    user.id,
    submissionId,
    async () => {
      if (submissionId) {
        const existingRows = await findWritingSubmissionsBySubmissionId(user.id, submissionId);
        if (existingRows.length > 0) {
          const grading = reconstructWritingGradingFromSaved(
            existingRows,
            test.slug,
            task1Meta,
            task2Meta,
            resolvedTask1ImageDesc,
            onlyPart
          );
          const usage = await checkUsageLimit(user, "writing_eval", clientKey).catch(() => null);
          return {
            status: 200,
            body: {
              ok: true,
              grading,
              persisted: true,
              submissionId: existingRows[0].id,
              idempotent: true,
              quotaDeducted: false,
              usage: await studyUsage(usage, { userId: user.id, reservationId: null, mocked: false }),
              mocked: false,
            },
          };
        }
      }

      const reservation = await reserveUsageLimit({
        user,
        feature: "writing_eval",
        rawFeatureName: "writing:cbt_submit",
        skill: "writing",
        model: getActiveAiModel(),
        fallbackActorId: clientKey,
      });
      if (!reservation.allowed) {
        const deniedRes = await buildQuotaDeniedResponse(reservation);
        return {
          status: deniedRes.status,
          body: (await deniedRes.json()) as Record<string, unknown>,
        };
      }

      try {

    const moduleLabel = test.module === "general" ? "General Training" : "Academic";
    const taskJsonSchemaHint = `{
  "vocabularyComplexity": "B1 - Intermediate" | "B2 - Upper Intermediate" | "C1 - Advanced" | "C2 - Proficient",
  "grammarMistakes": number,
  "vocabularyRepetition": "Low" | "Moderate" | "High",
  "inlineIssues": [
    { "quote": "exact short phrase verbatim from essay (<=10 words)", "suggestion": "corrected phrase", "reason": "short Vietnamese reason (<=18 words)", "category": "grammar" | "spelling" | "lexical" }
  ],
  "criteria": {
    "taskResponse": { "score": number, "comment": "1-2 concise Vietnamese sentences (<=35 words)", "strengths": ["1-2 short Vietnamese bullets"], "improvements": ["1-2 short Vietnamese bullets"] },
    "coherenceCohesion": { "score": number, "comment": "1-2 concise Vietnamese sentences (<=35 words)", "strengths": ["1-2 short Vietnamese bullets"], "improvements": ["1-2 short Vietnamese bullets"] },
    "lexicalResource": { "score": number, "comment": "1-2 concise Vietnamese sentences (<=35 words)", "strengths": ["1-2 short Vietnamese bullets"], "improvements": ["1-2 short Vietnamese bullets"] },
    "grammaticalRangeAccuracy": { "score": number, "comment": "1-2 concise Vietnamese sentences (<=35 words)", "strengths": ["1-2 short Vietnamese bullets"], "improvements": ["1-2 short Vietnamese bullets"] }
  }
}`;

    const gradeSingleTask = (
      partNumber: 1 | 2,
      essay: string,
      words: number,
      meta: WritingTask,
      imageDesc: string | null
    ) => {
      const criterion1Label = partNumber === 1 ? "Task Achievement (returned in taskResponse)" : "Task Response";
      const userPrompt =
        `IELTS ${moduleLabel} Writing Task ${partNumber} (Min ${meta.minWords} words, learner wrote ${words} words)\n` +
        `Prompt:\n${sanitizeUserDataForPrompt(meta.promptParagraphs.join("\n"), 1800)}\n` +
        (imageDesc ? `Visual Data Reference:\n${sanitizeUserDataForPrompt(imageDesc, 2000)}\n` : "") +
        `Learner Essay:\n${sanitizeUserDataForPrompt(essay, 8000)}`;

      return generateStructuredAi({
        // Cost-only rows use a distinct bucket from the single writing_eval reservation.
        feature: `writing:cbt_task_${partNumber}`,
        skill: "writing",
        userId: user.id,
        deadlineMs,
        temperature: 0.25,
        maxOutputTokens: 1500,
        systemPrompt: `You are a certified IELTS Writing Examiner grading a Vietnamese learner's Task ${partNumber} essay (${moduleLabel}).
Grade strictly against official IELTS descriptors: ${criterion1Label}, Coherence & Cohesion, Lexical Resource, Grammatical Range & Accuracy.
Rules:
1. Score strictly in 0.5 increments (0.0 to 9.0). Penalize under-length essays, off-topic answers, or copied prompts.
2. BE CONCISE AND SHARP in Vietnamese to respond fast:
   - Each criterion \`comment\`: strictly 1–2 concise Vietnamese sentences (max ~35 words), citing 1–2 concrete phrases/errors from the essay.
   - \`strengths\`: 1–2 short bullets (max 15 words each). Never repeat \`comment\`.
   - \`improvements\`: 1–2 actionable bullets (max 18 words each). Never repeat \`comment\`.
3. If Band >= 8.0, keep \`improvements\` focused strictly on subtle C1–C2 lexical precision or collocation polish.
4. For \`inlineIssues\`, list up to 6 concrete grammar, spelling, or unnatural phrasing errors found in the essay (quote the exact short substring verbatim <=10 words, give a concise fix and short Vietnamese reason; return [] if no concrete errors). Set \`grammarMistakes\` equal to the number of listed issues.`,
        userPrompt,
        schema: taskAiSchema,
        jsonSchemaHint: taskJsonSchemaHint,
        mockFallback: () => buildMockTaskAi(partNumber, essay),
      });
    };

    // Wait for both calls to settle before releasing or completing the shared reservation.
    const [first, second] = await Promise.allSettled([
      hasPart1 ? gradeSingleTask(1, part1Essay, part1Words, task1Meta, resolvedTask1ImageDesc) : null,
      hasPart2 ? gradeSingleTask(2, part2Essay, part2Words, task2Meta, null) : null,
    ]);
    if (first.status === "rejected") throw first.reason;
    if (second.status === "rejected") throw second.reason;
    const part1AiRes = first.value;
    const part2AiRes = second.value;
    const mocked = Boolean(part1AiRes?.mocked || part2AiRes?.mocked);

    const part1Result =
      hasPart1 && part1AiRes
        ? normalizeTaskGrading(1, part1Essay, part1AiRes.data, task1Meta, resolvedTask1ImageDesc)
        : buildEmptyTaskResult(1, task1Meta, resolvedTask1ImageDesc);

    const part2Result =
      hasPart2 && part2AiRes
        ? normalizeTaskGrading(2, part2Essay, part2AiRes.data, task2Meta, null)
        : buildEmptyTaskResult(2, task2Meta, null);

    // Official IELTS Writing weighting (MASTER-030):
    // - Single-part practice (?part=1 or ?part=2): return that task's band directly.
    // - Full Test (onlyPart === null): ALWAYS weight (Task 1 + 2 * Task 2) / 3 with an
    //   unattempted task counted as 0.0 so leaving one task blank never inflates overallBand.
    const overallBand =
      onlyPart === 1
        ? part1Result.overallBand
        : onlyPart === 2
        ? part2Result.overallBand
        : roundHalfBand((part1Result.overallBand + part2Result.overallBand * 2) / 3);

    const taskDurationsSafe = parsedData.taskDurations
      ? {
          task1Seconds: Math.max(0, Math.round(parsedData.taskDurations.task1Seconds || 0)),
          task2Seconds: Math.max(0, Math.round(parsedData.taskDurations.task2Seconds || 0)),
        }
      : undefined;

    const grading: GradingResult = {
      testSlug: test.slug,
      overallBand,
      gradedAt: new Date().toISOString(),
      tasks: {
        1: part1Result,
        2: part2Result,
      },
      ...(taskDurationsSafe ? { taskDurations: taskDurationsSafe } : {}),
    };

    if (mocked) {
      await releaseAiQuotaRecord(reservation.reservationId);
    } else if (reservation.reservationId) {
      // Task rows already contain the provider fees. This row counts one submission only.
      await finalizeAiQuotaRecord({
        reservationId: reservation.reservationId,
        model: getActiveAiModel(),
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        estimatedCostUsd: 0,
        cached: false,
        latencyMs: Date.now() - startedAt,
      });
    }

    const collectBullets = (
      criteria: TaskGradingResult["criteria"],
      field: "strengths" | "improvements"
    ): string[] => {
      const seen = new Set<string>();
      const out: string[] = [];
      for (const item of Object.values(criteria)) {
        for (const bullet of item[field] ?? []) {
          const clean = bullet.trim();
          if (clean && !seen.has(clean)) {
            seen.add(clean);
            out.push(clean);
          }
        }
      }
      return out.slice(0, 6);
    };

    const mapInlineErrorsForStorage = (issues?: WritingAiInlineIssue[]) =>
      (issues ?? []).map((item) => ({
        original: item.quote,
        correction: item.suggestion,
        category:
          item.category === "lexical"
            ? ("vocabulary" as const)
            : item.category === "spelling"
            ? ("spelling" as const)
            : ("grammar" as const),
        explanationVi: item.reason,
      }));

    const elapsedSecSafe = Math.max(1, Math.round(parsedData.elapsedSeconds || 1));
    const submissions: WritingSubmissionInput[] = [];
    if (hasPart1) {
      submissions.push({
        userId: user.id,
        submissionId,
        taskType: test.module === "general" ? "general_t1" : "academic_t1",
        promptText: `${test.title} — Task 1: ${task1Meta.promptParagraphs.join(" ")}`.slice(0, 1800),
        chartImageName: task1Meta.imageUrl ?? task1Meta.imageAlt ?? null,
        essayText: part1Essay,
        wordCount: part1Words,
        evaluation: {
          overallBand: part1Result.overallBand,
          criteria: {
            taskResponse: {
              band: part1Result.criteria.taskResponse.score,
              feedbackVi: part1Result.criteria.taskResponse.comment,
              feedbackEn: "",
            },
            coherenceCohesion: {
              band: part1Result.criteria.coherenceCohesion.score,
              feedbackVi: part1Result.criteria.coherenceCohesion.comment,
              feedbackEn: "",
            },
            lexicalResource: {
              band: part1Result.criteria.lexicalResource.score,
              feedbackVi: part1Result.criteria.lexicalResource.comment,
              feedbackEn: "",
            },
            grammaticalRange: {
              band: part1Result.criteria.grammaticalRangeAccuracy.score,
              feedbackVi: part1Result.criteria.grammaticalRangeAccuracy.comment,
              feedbackEn: "",
            },
          },
          inlineErrors: mapInlineErrorsForStorage(part1Result.inlineIssues),
          vocabUpgrades: [],
          band8Rewrite: task1Meta.samples[0]?.paragraphs.join("\n\n") ?? "",
          summaryVi: part1Result.criteria.taskResponse.comment,
          strengthsVi: collectBullets(part1Result.criteria, "strengths"),
          improvementsVi: collectBullets(part1Result.criteria, "improvements"),
          testSlug: test.slug,
          elapsedSeconds:
            taskDurationsSafe && taskDurationsSafe.task1Seconds > 0
              ? taskDurationsSafe.task1Seconds
              : hasPart2
              ? Math.max(1, Math.round(elapsedSecSafe / 3))
              : elapsedSecSafe,
        },
      });
    }
    if (hasPart2) {
      submissions.push({
        userId: user.id,
        submissionId,
        taskType: "task_2",
        promptText: `${test.title} — Task 2: ${task2Meta.promptParagraphs.join(" ")}`.slice(0, 1800),
        essayText: part2Essay,
        wordCount: part2Words,
        evaluation: {
          overallBand: part2Result.overallBand,
          criteria: {
            taskResponse: {
              band: part2Result.criteria.taskResponse.score,
              feedbackVi: part2Result.criteria.taskResponse.comment,
              feedbackEn: "",
            },
            coherenceCohesion: {
              band: part2Result.criteria.coherenceCohesion.score,
              feedbackVi: part2Result.criteria.coherenceCohesion.comment,
              feedbackEn: "",
            },
            lexicalResource: {
              band: part2Result.criteria.lexicalResource.score,
              feedbackVi: part2Result.criteria.lexicalResource.comment,
              feedbackEn: "",
            },
            grammaticalRange: {
              band: part2Result.criteria.grammaticalRangeAccuracy.score,
              feedbackVi: part2Result.criteria.grammaticalRangeAccuracy.comment,
              feedbackEn: "",
            },
          },
          inlineErrors: mapInlineErrorsForStorage(part2Result.inlineIssues),
          vocabUpgrades: [],
          band8Rewrite: task2Meta.samples[0]?.paragraphs.join("\n\n") ?? "",
          summaryVi: part2Result.criteria.taskResponse.comment,
          strengthsVi: collectBullets(part2Result.criteria, "strengths"),
          improvementsVi: collectBullets(part2Result.criteria, "improvements"),
          testSlug: test.slug,
          elapsedSeconds:
            taskDurationsSafe && taskDurationsSafe.task2Seconds > 0
              ? taskDurationsSafe.task2Seconds
              : hasPart1
              ? Math.max(1, Math.round((elapsedSecSafe * 2) / 3))
              : elapsedSecSafe,
        },
      });
    }

    const [usage, receipt] = await Promise.all([
      checkUsageLimit(user, "writing_eval", clientKey).catch(err => {
        logError("writing.usage_refresh_failed", err);
        return null;
      }),
      persistGradedSubmission("writing", mocked, () => saveWritingSubmissions(submissions)),
    ]);

        return {
          status: 200,
          body: {
            ok: true,
            grading,
            ...receipt,
            usage: await studyUsage(usage, { userId: user.id, reservationId: reservation.reservationId, mocked }),
            mocked,
          },
        };
      } catch (err) {
        await releaseAiQuotaRecord(reservation.reservationId).catch(error => logError("ai.release_failed", error));
        const errRes = buildAiErrorResponse(
          err,
          "Không thể chấm bài Writing với Onie lúc này. Bài viết của bạn vẫn được giữ nguyên."
        );
        return {
          status: errRes.status,
          body: (await errRes.json()) as Record<string, unknown>,
        };
      }
    }
  );

  return NextResponse.json(outcome.body, {
    status: outcome.status,
    headers: { "Cache-Control": "private, no-store" },
  });
}
