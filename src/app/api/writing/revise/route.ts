import { NextResponse } from "next/server";
import { z } from "zod";
import { verifySameOrigin } from "@/lib/admin-auth";
import { getCurrentUser } from "@/lib/auth";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";
import { reserveUsageLimit } from "@/lib/usage-limits";
import {
  aiDeadline,
  generateStructuredAi,
  getActiveGeminiModel,
  sanitizeUserDataForPrompt,
} from "@/lib/ai";
import {
  buildAiErrorResponse,
  buildAuthRequiredResponse,
  buildQuotaDeniedResponse,
} from "@/lib/ai-route-helpers";
import { releaseAiQuotaRecord } from "@/lib/db";
import { countWords } from "@/lib/writing-diff";
import type { RevisionComparison } from "@/lib/writing.types";

export const maxDuration = 45;

const reviseRequestSchema = z.object({
  partNumber: z.union([z.literal(1), z.literal(2)]),
  mode: z.enum(["polished", "naturalness", "enhanced"]),
  targetBand: z.number().min(5).max(9).optional(),
  essay: z.string().trim().min(20, "Bài viết quá ngắn để sửa với Onie (tối thiểu 20 ký tự).").max(8_000),
});

const reviseOutputSchema = z.object({
  revisedText: z.string().min(20),
});

function buildModeInstruction(
  mode: "polished" | "naturalness" | "enhanced",
  targetBand?: number
): string {
  const bandLabel = typeof targetBand === "number" ? (Math.round(targetBand * 2) / 2).toFixed(1) : null;
  if (mode === "polished") {
    return "Fix all grammar, spelling, punctuation, subject-verb agreement, article, and awkward phrasing errors while staying as close as possible to the learner's original ideas, vocabulary level, and paragraph structure.";
  }
  if (mode === "naturalness") {
    const level = bandLabel ? `IELTS Band ${bandLabel}` : "IELTS Band 7.5";
    return `Rewrite the learner's essay to sound fluent, cohesive, and natural at ${level}, improving collocations and transitions while preserving the learner's exact arguments and facts. Keep vocabulary and sentence complexity realistic for ${level}.`;
  }
  const level = bandLabel ? `IELTS Band ${bandLabel}` : "IELTS Band 8.0–8.5";
  return `Upgrade the learner's essay to ${level} academic IELTS Writing quality with appropriate vocabulary, varied complex grammatical structures, and crisp cohesion, while keeping the learner's original thesis and key ideas. Calibrate lexical and grammatical sophistication to ${level} rather than making it unnecessarily arcane.`;
}

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Nguồn yêu cầu không hợp lệ." }, { status: 403 });
  }

  const user = await getCurrentUser();
  if (!user) {
    return buildAuthRequiredResponse("Vui lòng đăng nhập để nhờ Onie sửa và nâng cấp bài viết.");
  }

  if (!user.isPremium && user.role !== "admin") {
    return NextResponse.json(
      {
        error:
          "Tính năng sửa và nâng cấp bài Writing với Onie chỉ dành cho tài khoản Premium. Vui lòng nâng cấp để sử dụng.",
        limitReached: true,
        premiumRequired: true,
      },
      { status: 402, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  const clientKey = getRequestClientKey(req, user.id);
  const rate = await checkRateLimit(`writing-cbt-revise:${clientKey}`, 15, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Bạn thao tác quá nhanh. Vui lòng chờ ${rate.retryAfterSec} giây.` },
      { status: 429 }
    );
  }

  let parsedData: z.infer<typeof reviseRequestSchema>;
  try {
    const body = await req.json();
    const parsed = reviseRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu yêu cầu sửa bài không hợp lệ." },
        { status: 400 }
      );
    }
    parsedData = parsed.data;
  } catch {
    return NextResponse.json({ error: "Dữ liệu yêu cầu sửa bài không hợp lệ." }, { status: 400 });
  }

  const reservation = await reserveUsageLimit({
    user,
    feature: "writing_exercise",
    rawFeatureName: "writing:cbt_revise",
    skill: "writing",
    model: getActiveGeminiModel(),
    fallbackActorId: clientKey,
  });
  if (!reservation.allowed) {
    return buildQuotaDeniedResponse(reservation);
  }

  try {
    const { partNumber, mode, essay, targetBand } = parsedData;
    const normalizedTargetBand =
      typeof targetBand === "number" ? Math.round(targetBand * 2) / 2 : undefined;
    const aiRes = await generateStructuredAi({
      feature: "writing:cbt_revise",
      skill: "writing",
      userId: user.id,
      reservationId: reservation.reservationId,
      deadlineMs: aiDeadline(maxDuration),
      cacheTtlMs: 30 * 60 * 1000,
      maxOutputTokens: 3072,
      systemPrompt: `You are an expert IELTS Writing editor helping a Vietnamese IELTS learner improve their Task ${partNumber} essay.
Mode: ${mode}.${normalizedTargetBand ? `\nTarget Band: ${normalizedTargetBand.toFixed(1)}` : ""}
Instruction: ${buildModeInstruction(mode, normalizedTargetBand)}
Return ONLY the revised English essay in revisedText (keep paragraph breaks using \\n\\n). Do not add markdown headings, commentary, or introductory labels.`,
      userPrompt: `Original IELTS Writing Task ${partNumber} essay:\n${sanitizeUserDataForPrompt(essay, 8000)}`,
      schema: reviseOutputSchema,
      jsonSchemaHint: `{ "revisedText": "string (revised English essay with paragraph breaks)" }`,
      mockFallback: () => ({ revisedText: essay }),
    });

    const revisedText = aiRes.data.revisedText.trim();
    const comparison: RevisionComparison = {
      partNumber,
      mode,
      ...(normalizedTargetBand ? { targetBand: normalizedTargetBand } : {}),
      originalText: essay,
      revisedText,
      originalWordCount: countWords(essay),
      revisedWordCount: countWords(revisedText),
    };

    return NextResponse.json(
      { ok: true, comparison, mocked: aiRes.mocked },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    await releaseAiQuotaRecord(reservation.reservationId).catch(() => {});
    return buildAiErrorResponse(err, "Không thể tạo bản sửa bài Writing với Onie lúc này.");
  }
}
