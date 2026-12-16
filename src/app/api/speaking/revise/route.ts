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
import type { SpeechRevisionComparison } from "@/lib/speaking.types";

export const maxDuration = 45;

const reviseSpeechSchema = z.object({
  questionNumber: z.number().int().positive(),
  mode: z.enum(["naturalness", "enhanced"]),
  targetBand: z.number().min(5).max(9).optional(),
  originalText: z.string().trim().min(5, "Chưa có nội dung bài nói để nâng cấp.").max(5_000),
  questionPrompt: z.string().trim().max(1_500).optional().default(""),
});

const reviseSpeechOutputSchema = z.object({
  revisedText: z.string().min(5),
});

function buildSpeechInstruction(
  mode: "naturalness" | "enhanced",
  targetBand?: number
): string {
  const bandLabel = typeof targetBand === "number" ? (Math.round(targetBand * 2) / 2).toFixed(1) : null;
  if (mode === "naturalness") {
    const level = bandLabel ? `IELTS Band ${bandLabel}` : "IELTS Band 7.5";
    return `Rewrite the learner's spoken answer so it sounds natural, fluent, and conversational at ${level}, keeping all of the learner's personal ideas and facts without inventing new stories. Calibrate phrasing and vocabulary realistically to ${level}.`;
  }
  const level = bandLabel ? `IELTS Band ${bandLabel}` : "IELTS Band 8.0–8.5";
  return `Upgrade the learner's spoken answer to ${level} IELTS Speaking quality with natural spoken collocations, discourse markers, and varied grammar while staying strictly faithful to the learner's ideas and tone (avoid stiff essay-like prose). Calibrate sophistication to ${level}.`;
}

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Nguồn yêu cầu không hợp lệ." }, { status: 403 });
  }

  const user = await getCurrentUser();
  if (!user) {
    return buildAuthRequiredResponse("Vui lòng đăng nhập để nâng cấp bài nói cùng Onie.");
  }

  if (!user.isPremium && user.role !== "admin") {
    return NextResponse.json(
      {
        error:
          "Tính năng nâng cấp bài nói Speaking với Onie chỉ dành cho tài khoản Premium. Vui lòng nâng cấp để sử dụng.",
        limitReached: true,
        premiumRequired: true,
      },
      { status: 402, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  const clientKey = getRequestClientKey(req, user.id);
  const rate = await checkRateLimit(`speaking-cbt-revise:${clientKey}`, 15, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Vui lòng chờ ${rate.retryAfterSec} giây trước khi thử tiếp.` },
      { status: 429 }
    );
  }

  let parsedData: z.infer<typeof reviseSpeechSchema>;
  try {
    const body = await req.json();
    const parsed = reviseSpeechSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu nâng cấp bài nói không hợp lệ." },
        { status: 400 }
      );
    }
    parsedData = parsed.data;
  } catch {
    return NextResponse.json({ error: "Dữ liệu nâng cấp bài nói không hợp lệ." }, { status: 400 });
  }

  const reservation = await reserveUsageLimit({
    user,
    feature: "general_tool",
    rawFeatureName: "speaking:cbt_revise",
    skill: "speaking",
    model: getActiveGeminiModel(),
    fallbackActorId: clientKey,
  });
  if (!reservation.allowed) {
    return buildQuotaDeniedResponse(reservation);
  }

  try {
    const { questionNumber, mode, targetBand, originalText, questionPrompt } = parsedData;
    const normalizedTargetBand =
      typeof targetBand === "number" ? Math.round(targetBand * 2) / 2 : undefined;
    const instruction = buildSpeechInstruction(mode, normalizedTargetBand);

    const aiRes = await generateStructuredAi({
      feature: "speaking:cbt_revise",
      skill: "speaking",
      userId: user.id,
      reservationId: reservation.reservationId,
      deadlineMs: aiDeadline(maxDuration),
      cacheTtlMs: 30 * 60 * 1000,
      maxOutputTokens: 2048,
      systemPrompt: `You are an IELTS Speaking Band 9 coach helping a Vietnamese learner improve their spoken English response.
Mode: ${mode}.${normalizedTargetBand ? `\nTarget Band: ${normalizedTargetBand.toFixed(1)}` : ""}
Instruction: ${instruction}
Return ONLY the improved spoken English text in revisedText.`,
      userPrompt:
        (questionPrompt
          ? `Speaking Question:\n${sanitizeUserDataForPrompt(questionPrompt, 1500)}\n\n`
          : "") +
        `Learner's actual spoken transcript:\n${sanitizeUserDataForPrompt(originalText, 5000)}`,
      schema: reviseSpeechOutputSchema,
      jsonSchemaHint: `{ "revisedText": "string (natural spoken English)" }`,
      mockFallback: () => ({ revisedText: originalText }),
    });

    const revisedText = aiRes.data.revisedText.trim();
    const comparison: SpeechRevisionComparison = {
      questionNumber,
      mode,
      ...(normalizedTargetBand ? { targetBand: normalizedTargetBand } : {}),
      originalText,
      revisedText,
      originalWordCount: countWords(originalText),
      revisedWordCount: countWords(revisedText),
      maleAudioUrl: null,
      femaleAudioUrl: null,
    };

    return NextResponse.json(
      { ok: true, comparison, mocked: aiRes.mocked },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    await releaseAiQuotaRecord(reservation.reservationId).catch(() => {});
    return buildAiErrorResponse(err, "Không thể tạo bản nâng cấp bài nói lúc này.");
  }
}
