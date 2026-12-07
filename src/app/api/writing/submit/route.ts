import { NextResponse } from "next/server";
import { z } from "zod";
import { verifySameOrigin } from "@/lib/admin-auth";
import { getCurrentUser } from "@/lib/auth";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";
import { checkUsageLimit, reserveUsageLimit } from "@/lib/usage-limits";
import {
  generateStructuredAi,
  getActiveGeminiModel,
  sanitizeUserDataForPrompt,
} from "@/lib/ai";
import {
  buildAiErrorResponse,
  buildAuthRequiredResponse,
  buildQuotaDeniedResponse,
} from "@/lib/ai-route-helpers";
import { calculateCriterionBand } from "@/lib/band-calculator";
import { releaseAiQuotaRecord, saveWritingSubmission } from "@/lib/db";
import { getWritingTestBySlug } from "@/lib/writing-catalog";
import { countWords } from "@/lib/writing-diff";
import { detectWritingInlineIssues } from "@/lib/writing-inline-issues";
import type {
  GradingResult,
  TaskGradingResult,
  WritingTask,
} from "@/lib/writing.types";

export const maxDuration = 60;

const submitRequestSchema = z.object({
  testSlug: z.string().trim().min(1).max(200),
  elapsedSeconds: z.number().min(0).max(86_400).optional().default(0),
  answers: z
    .array(
      z.object({
        partNumber: z.union([z.literal(1), z.literal(2)]),
        essay: z.string().max(8_000),
      })
    )
    .min(1)
    .max(2),
  task1ImageDescription: z.string().max(4_000).nullable().optional(),
});

const criterionAiSchema = z.object({
  score: z.number().min(0).max(9),
  comment: z.string().min(10),
  strengths: z.array(z.string()).max(4).optional().default([]),
  improvements: z.array(z.string()).max(4).optional().default([]),
});

const taskAiSchema = z.object({
  vocabularyComplexity: z.string().min(2).max(60),
  grammarMistakes: z.number().int().min(0).max(200),
  vocabularyRepetition: z.enum(["Low", "Moderate", "High"]),
  criteria: z.object({
    taskResponse: criterionAiSchema,
    coherenceCohesion: criterionAiSchema,
    lexicalResource: criterionAiSchema,
    grammaticalRangeAccuracy: criterionAiSchema,
  }),
});

const combinedAiResponseSchema = z.object({
  part1: taskAiSchema.nullable().optional(),
  part2: taskAiSchema.nullable().optional(),
});

function roundHalfBand(raw: number): number {
  return Math.round(Math.min(9, Math.max(0, raw)) * 2) / 2;
}

function buildEmptyTaskResult(
  partNumber: 1 | 2,
  taskMeta: WritingTask,
  imageDescription: string | null
): TaskGradingResult {
  const unattemptedNote = `Bạn chưa viết nội dung (hoặc dưới 10 từ) cho Task ${partNumber}. Hãy viết đủ bài và nộp lại để AI chấm 4 tiêu chí.`;
  return {
    partNumber,
    overallBand: 0,
    summaryMetrics: {
      vocabularyComplexity: "Chưa đủ dữ liệu",
      grammarMistakes: 0,
      vocabularyRepetition: "Low",
    },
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
  return {
    vocabularyComplexity: base >= 6.5 ? "B2 - Upper Intermediate" : "B1 - Intermediate",
    grammarMistakes: detectWritingInlineIssues(essay).length,
    vocabularyRepetition: base >= 6.5 ? "Moderate" : "High",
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
  aiTask: z.infer<typeof taskAiSchema>,
  taskMeta: WritingTask,
  imageDescription: string | null
): TaskGradingResult {
  const ta = roundHalfBand(aiTask.criteria.taskResponse.score);
  const cc = roundHalfBand(aiTask.criteria.coherenceCohesion.score);
  const lr = roundHalfBand(aiTask.criteria.lexicalResource.score);
  const gra = roundHalfBand(aiTask.criteria.grammaticalRangeAccuracy.score);
  const overallBand = calculateCriterionBand(ta, cc, lr, gra).band;

  return {
    partNumber,
    overallBand,
    summaryMetrics: {
      vocabularyComplexity: aiTask.vocabularyComplexity,
      grammarMistakes: aiTask.grammarMistakes,
      vocabularyRepetition: aiTask.vocabularyRepetition,
    },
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

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Nguồn yêu cầu không hợp lệ." }, { status: 403 });
  }

  const user = await getCurrentUser();
  if (!user) {
    return buildAuthRequiredResponse("Vui lòng đăng nhập để nộp bài và chấm Writing AI.");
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

  const part1Essay = (parsedData.answers.find((a) => a.partNumber === 1)?.essay ?? "").trim();
  const part2Essay = (parsedData.answers.find((a) => a.partNumber === 2)?.essay ?? "").trim();
  const part1Words = countWords(part1Essay);
  const part2Words = countWords(part2Essay);
  const hasPart1 = part1Words >= 10;
  const hasPart2 = part2Words >= 10;

  if (!hasPart1 && !hasPart2) {
    return NextResponse.json(
      { error: "Vui lòng viết tối thiểu 10 từ cho ít nhất một bài (Task 1 hoặc Task 2) trước khi nộp chấm AI." },
      { status: 400 }
    );
  }

  const reservation = await reserveUsageLimit({
    user,
    feature: "writing_eval",
    rawFeatureName: "writing:cbt_submit",
    skill: "writing",
    model: getActiveGeminiModel(),
    fallbackActorId: clientKey,
  });
  if (!reservation.allowed) {
    return buildQuotaDeniedResponse(reservation);
  }

  try {
    const task1Meta = test.tasks[0];
    const task2Meta = test.tasks[1];
    const resolvedTask1ImageDesc =
      task1Meta.imageDescription?.trim() || parsedData.task1ImageDescription?.trim() || null;

    const promptSections: string[] = [
      `IELTS Module: ${test.module === "general" ? "General Training" : "Academic"}`,
    ];

    if (hasPart1) {
      promptSections.push(
        `=== PART 1 (Minimum ${task1Meta.minWords} words, learner wrote ${part1Words} words) ===\n` +
          `Task 1 Prompt:\n${sanitizeUserDataForPrompt(task1Meta.promptParagraphs.join("\n"), 2000)}\n` +
          (resolvedTask1ImageDesc
            ? `Task 1 Visual Data Reference:\n${sanitizeUserDataForPrompt(resolvedTask1ImageDesc, 2500)}\n`
            : "") +
          `Learner Task 1 Essay:\n${sanitizeUserDataForPrompt(part1Essay, 8000)}`
      );
    } else {
      promptSections.push("=== PART 1 ===\nNot attempted by learner. Set part1 to null.");
    }

    if (hasPart2) {
      promptSections.push(
        `=== PART 2 (Minimum ${task2Meta.minWords} words, learner wrote ${part2Words} words) ===\n` +
          `Task 2 Prompt:\n${sanitizeUserDataForPrompt(task2Meta.promptParagraphs.join("\n"), 2000)}\n` +
          `Learner Task 2 Essay:\n${sanitizeUserDataForPrompt(part2Essay, 8000)}`
      );
    } else {
      promptSections.push("=== PART 2 ===\nNot attempted by learner. Set part2 to null.");
    }

    const aiRes = await generateStructuredAi({
      feature: "writing:cbt_submit",
      skill: "writing",
      userId: user.id,
      reservationId: reservation.reservationId,
      maxOutputTokens: 4096,
      systemPrompt: `You are a certified IELTS Writing Examiner grading a Vietnamese learner's authentic IELTS Writing test submission (${test.module}).
Evaluate ONLY the attempted task(s) strictly against official IELTS Writing band descriptors:
- Part 1: Task Achievement (returned in taskResponse), Coherence & Cohesion, Lexical Resource, Grammatical Range & Accuracy.
- Part 2: Task Response, Coherence & Cohesion, Lexical Resource, Grammatical Range & Accuracy.
Rules:
1. Score strictly and honestly in 0.5 increments (0.0 to 9.0). Penalize under-length essays, off-topic answers, or copied prompts.
2. Write every comment, strength, and improvement in clear, specific Vietnamese referencing concrete phrases or errors from the learner's ACTUAL essay. Never give generic boilerplate.
3. For unattempted parts marked "Not attempted", return null.
4. Set vocabularyComplexity to a CEFR label like "B1 - Intermediate", "B2 - Upper Intermediate", "C1 - Advanced", or "C2 - Proficient".`,
      userPrompt: promptSections.join("\n\n"),
      schema: combinedAiResponseSchema,
      jsonSchemaHint: `{
  "part1": ${hasPart1 ? `{ "vocabularyComplexity": "B2 - Upper Intermediate", "grammarMistakes": number, "vocabularyRepetition": "Low" | "Moderate" | "High", "criteria": { "taskResponse": { "score": number, "comment": "Vietnamese", "strengths": ["Vietnamese"], "improvements": ["Vietnamese"] }, "coherenceCohesion": { "score": number, "comment": "Vietnamese", "strengths": ["Vietnamese"], "improvements": ["Vietnamese"] }, "lexicalResource": { "score": number, "comment": "Vietnamese", "strengths": ["Vietnamese"], "improvements": ["Vietnamese"] }, "grammaticalRangeAccuracy": { "score": number, "comment": "Vietnamese", "strengths": ["Vietnamese"], "improvements": ["Vietnamese"] } } }` : "null"},
  "part2": ${hasPart2 ? `{ "vocabularyComplexity": "B2 - Upper Intermediate", "grammarMistakes": number, "vocabularyRepetition": "Low" | "Moderate" | "High", "criteria": { "taskResponse": { "score": number, "comment": "Vietnamese", "strengths": ["Vietnamese"], "improvements": ["Vietnamese"] }, "coherenceCohesion": { "score": number, "comment": "Vietnamese", "strengths": ["Vietnamese"], "improvements": ["Vietnamese"] }, "lexicalResource": { "score": number, "comment": "Vietnamese", "strengths": ["Vietnamese"], "improvements": ["Vietnamese"] }, "grammaticalRangeAccuracy": { "score": number, "comment": "Vietnamese", "strengths": ["Vietnamese"], "improvements": ["Vietnamese"] } } }` : "null"}
}`,
      mockFallback: () => ({
        part1: hasPart1 ? buildMockTaskAi(1, part1Essay) : null,
        part2: hasPart2 ? buildMockTaskAi(2, part2Essay) : null,
      }),
    });

    if ((hasPart1 && !aiRes.data.part1) || (hasPart2 && !aiRes.data.part2)) {
      throw new Error("AI response missed an attempted Writing task");
    }

    const part1Result =
      hasPart1 && aiRes.data.part1
        ? normalizeTaskGrading(1, aiRes.data.part1, task1Meta, resolvedTask1ImageDesc)
        : buildEmptyTaskResult(1, task1Meta, resolvedTask1ImageDesc);

    const part2Result =
      hasPart2 && aiRes.data.part2
        ? normalizeTaskGrading(2, aiRes.data.part2, task2Meta, null)
        : buildEmptyTaskResult(2, task2Meta, null);

    // Official IELTS Writing weighting (Task 2 counts 2x Task 1 when both are attempted)
    const overallBand =
      hasPart1 && hasPart2
        ? roundHalfBand((part1Result.overallBand + part2Result.overallBand * 2) / 3)
        : hasPart2
        ? part2Result.overallBand
        : part1Result.overallBand;

    const grading: GradingResult = {
      testSlug: test.slug,
      overallBand,
      gradedAt: new Date().toISOString(),
      tasks: {
        1: part1Result,
        2: part2Result,
      },
    };

    // Persist real AI evaluations to learner's writing history (non-blocking on storage blips)
    if (!aiRes.mocked) {
      const saveTasks: Promise<unknown>[] = [];
      if (hasPart1) {
        saveTasks.push(
          saveWritingSubmission({
            userId: user.id,
            taskType: test.module === "general" ? "general_t1" : "academic_t1",
            promptText: `${test.title} — Task 1: ${task1Meta.promptParagraphs.join(" ")}`.slice(0, 1800),
            chartImageName: task1Meta.imageAlt ?? null,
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
              inlineErrors: [],
              vocabUpgrades: [],
              band8Rewrite: task1Meta.samples[0]?.paragraphs.join("\n\n") ?? "",
              summaryVi: part1Result.criteria.taskResponse.comment,
            },
          }).catch(() => {})
        );
      }
      if (hasPart2) {
        saveTasks.push(
          saveWritingSubmission({
            userId: user.id,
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
              inlineErrors: [],
              vocabUpgrades: [],
              band8Rewrite: task2Meta.samples[0]?.paragraphs.join("\n\n") ?? "",
              summaryVi: part2Result.criteria.taskResponse.comment,
            },
          }).catch(() => {})
        );
      }
      await Promise.all(saveTasks);
    }

    return NextResponse.json(
      {
        ok: true,
        grading,
        usage: await checkUsageLimit(user, "writing_eval", clientKey),
        mocked: aiRes.mocked,
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    await releaseAiQuotaRecord(reservation.reservationId).catch(() => {});
    return buildAiErrorResponse(
      err,
      "Không thể chấm bài Writing AI lúc này. Bài viết của bạn vẫn được giữ nguyên."
    );
  }
}
