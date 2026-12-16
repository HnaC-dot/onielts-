import { NextResponse } from "next/server";
import { z } from "zod";
import { verifySameOrigin } from "@/lib/admin-auth";
import { getCurrentUser } from "@/lib/auth";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";
import { reserveUsageLimit } from "@/lib/usage-limits";
import {
  aiDeadline,
  generateStructuredAi,
  getActiveAiModel,
  sanitizeUserDataForPrompt,
} from "@/lib/ai";
import {
  buildAiErrorResponse,
  buildAuthRequiredResponse,
  buildQuotaDeniedResponse,
} from "@/lib/ai-route-helpers";
import { assessPronunciationWithAzure } from "@/lib/azure-speech";
import { releaseAiQuotaRecord } from "@/lib/db";

export const maxDuration = 45;

const reqSchema = z.object({
  symbol: z.string().trim().min(1).max(20),
  targetSentence: z.string().trim().min(3).max(500),
  audioBase64: z.string().max(4_200_000).optional(),
  audioMimeType: z
    .enum(["audio/webm", "audio/mp4", "audio/mpeg", "audio/wav", "audio/ogg", "audio/aac"])
    .optional(),
});

const outputSchema = z.object({
  referenceScore: z.number().min(0).max(100),
  estimatedBand: z.number().min(4).max(9),
  labelVi: z.literal("điểm tham khảo"),
  feedbackVi: z.string(),
  mouthAdjustmentVi: z.string(),
});

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Nguồn yêu cầu không hợp lệ." }, { status: 403 });
  }
  const contentLength = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > 4_500_000) {
    return NextResponse.json(
      { error: "Tệp ghi âm vượt quá giới hạn dung lượng cho phép (tối đa ~3MB)." },
      { status: 413 }
    );
  }
  const user = await getCurrentUser();
  if (!user) {
    return buildAuthRequiredResponse("Vui lòng đăng nhập để chấm phát âm với Onie.");
  }
  const clientKey = getRequestClientKey(req, user.id);
  const rate = await checkRateLimit(clientKey, 20, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: "Quá nhiều lượt thử, đợi vài giây nhé." }, { status: 429 });
  }

  let parsedData: z.infer<typeof reqSchema>;
  try {
    const body = await req.json();
    const parsed = reqSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
    }
    parsedData = parsed.data;
  } catch {
    return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
  }

  const reservation = await reserveUsageLimit({
    user,
    feature: "pronunciation",
    rawFeatureName: "pronunciation:check",
    skill: "speaking",
    model: getActiveAiModel(),
    fallbackActorId: clientKey,
  });
  if (!reservation.allowed) {
    return buildQuotaDeniedResponse(reservation);
  }

  try {
    const { symbol, targetSentence, audioBase64, audioMimeType } = parsedData;
    const azureAssessment =
      audioBase64 && audioMimeType === "audio/wav"
        ? await assessPronunciationWithAzure(
            Buffer.from(audioBase64, "base64"),
            targetSentence
          )
        : null;

    const speechTelemetry = azureAssessment
      ? `\nReal Onie Speech Assessment:\n- Recognized speech: ${sanitizeUserDataForPrompt(azureAssessment.transcript, 500)}\n- Accuracy: ${azureAssessment.accuracyScore}/100 | Fluency: ${azureAssessment.fluencyScore}/100 | Pronunciation Band: ${azureAssessment.pronunciationBand.toFixed(1)}\n- Weak words/IPA: ${azureAssessment.weakSummary.length > 0 ? azureAssessment.weakSummary.join("; ") : "None flagged"}`
      : "";

    const aiRes = await generateStructuredAi({
      feature: "pronunciation:check",
      skill: "speaking",
      userId: user.id,
      reservationId: reservation.reservationId,
      deadlineMs: aiDeadline(maxDuration),
      systemPrompt:
        "You are Onie, an English phonetics coach helping Vietnamese IELTS learners practice specific IPA sounds. Provide an encouraging reference accuracy score (0-100), estimated pronunciation band (4.0-9.0), and specific mouth/tongue advice in Vietnamese. Always label labelVi as 'điểm tham khảo'.",
      userPrompt: `Target IPA sound:\n${sanitizeUserDataForPrompt(symbol, 20)}\nTarget sentence:\n${sanitizeUserDataForPrompt(targetSentence, 500)}${speechTelemetry}`,
      schema: outputSchema,
      jsonSchemaHint: `{ "referenceScore": number, "estimatedBand": number, "labelVi": "điểm tham khảo", "feedbackVi": "string", "mouthAdjustmentVi": "string" }`,
      mockFallback: () => ({
        referenceScore: azureAssessment?.accuracyScore ?? 82,
        estimatedBand: azureAssessment ? Math.max(4, azureAssessment.pronunciationBand) : 7.0,
        labelVi: "điểm tham khảo",
        feedbackVi: `Bạn phát âm khá rõ âm ${symbol} trong các từ chính! Hãy giữ nhịp câu đều hơn và chú ý bật nhẹ phụ âm cuối để câu nói sắc nét hơn.`,
        mouthAdjustmentVi: `Kiểm tra lại khẩu hình cho âm ${symbol}: tập đọc chậm 2 lần từng từ ví dụ trước khi ghép vào cả câu với tốc độ bình thường.`,
      }),
    });

    const finalResult = azureAssessment
      ? {
          ...aiRes.data,
          referenceScore: azureAssessment.accuracyScore,
          estimatedBand: Math.max(4, azureAssessment.pronunciationBand),
        }
      : aiRes.data;

    return NextResponse.json({ ok: true, result: finalResult, mocked: aiRes.mocked });
  } catch (err) {
    await releaseAiQuotaRecord(reservation.reservationId).catch(() => {});
    return buildAiErrorResponse(err, "Không thể chấm phát âm lúc này.");
  }
}
