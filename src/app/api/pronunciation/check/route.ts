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
import { assessPronunciationWithAzure, isAzureSpeechConfigured, parsePcmWav } from "@/lib/azure-speech";
import { releaseAiQuotaRecord } from "@/lib/db";
import { logError } from "@/lib/logger";

export const maxDuration = 45;

const reqSchema = z.object({
  symbol: z.string().trim().min(1).max(20),
  targetSentence: z.string().trim().min(3).max(500),
  audioBase64: z.string().trim().min(44, "Vui lòng ghi âm giọng nói trước khi chấm phát âm.").max(4_200_000),
  audioMimeType: z.string().trim().min(1).max(60),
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
  const rate = await checkRateLimit(`pron-check:${clientKey}`, 20, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: "Quá nhiều lượt thử, đợi vài giây nhé." }, { status: 429 });
  }

  let parsedData: z.infer<typeof reqSchema>;
  try {
    const body = await req.json();
    const parsed = reqSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Vui lòng gửi đầy đủ bản ghi âm PCM WAV cùng câu luyện đọc.",
          quotaDeducted: false,
        },
        { status: 400, headers: { "Cache-Control": "private, no-store" } }
      );
    }
    parsedData = parsed.data;
  } catch {
    return NextResponse.json(
      { error: "Dữ liệu không hợp lệ.", quotaDeducted: false },
      { status: 400, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  const normalizedMime = parsedData.audioMimeType.split(";")[0]?.trim().toLowerCase();
  if (normalizedMime !== "audio/wav" && normalizedMime !== "audio/x-wav") {
    return NextResponse.json(
      {
        error:
          "Chỉ hỗ trợ bản ghi âm chuẩn PCM WAV (audio/wav) để phân tích phát âm thực tế. Vui lòng thu âm lại (không bị trừ lượt dùng).",
        quotaDeducted: false,
      },
      { status: 415, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  const audioBuffer = Buffer.from(parsedData.audioBase64, "base64");
  if (!parsePcmWav(audioBuffer)) {
    return NextResponse.json(
      {
        error:
          "Tệp âm thanh không đúng định dạng PCM WAV hợp lệ. Vui lòng thu âm lại (không bị trừ lượt dùng).",
        quotaDeducted: false,
      },
      { status: 415, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  if (!isAzureSpeechConfigured()) {
    return NextResponse.json(
      {
        error:
          "Dịch vụ chấm phát âm Onie tạm thời chưa sẵn sàng. Vui lòng thử lại sau — lượt sử dụng của bạn không bị trừ.",
        quotaDeducted: false,
      },
      { status: 503, headers: { "Cache-Control": "private, no-store" } }
    );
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
    const { symbol, targetSentence } = parsedData;
    const deadlineMs = aiDeadline(maxDuration);
    const remainingMs = deadlineMs - Date.now();
    const signal = remainingMs > 0 ? AbortSignal.timeout(remainingMs) : undefined;
    const azureAssessment = await assessPronunciationWithAzure(
      audioBuffer,
      targetSentence,
      signal
    );

    if (!azureAssessment || !azureAssessment.transcript.trim()) {
      await releaseAiQuotaRecord(reservation.reservationId).catch((error) =>
        logError("pronunciation.quota_release_failed", error)
      );
      return NextResponse.json(
        {
          error:
            "Không nhận diện được giọng nói rõ ràng trong bản ghi (hoặc dịch vụ nhận diện tạm gián đoạn). Vui lòng nói rõ hơn gần micro và thử lại — lượt sử dụng của bạn không bị trừ.",
          quotaDeducted: false,
        },
        { status: 422, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const speechTelemetry = `\nReal Onie Speech Assessment:\n- Recognized speech: ${sanitizeUserDataForPrompt(azureAssessment.transcript, 500)}\n- Accuracy: ${azureAssessment.accuracyScore}/100 | Fluency: ${azureAssessment.fluencyScore}/100 | Pronunciation Band: ${azureAssessment.pronunciationBand.toFixed(1)}\n- Weak words/IPA: ${azureAssessment.weakSummary.length > 0 ? azureAssessment.weakSummary.join("; ") : "None flagged"}`;

    const aiRes = await generateStructuredAi({
      feature: "pronunciation:check",
      skill: "speaking",
      userId: user.id,
      reservationId: reservation.reservationId,
      deadlineMs,
      systemPrompt:
        "You are Onie, an English phonetics coach helping Vietnamese IELTS learners practice specific IPA sounds. Provide an encouraging reference accuracy score (0-100), estimated pronunciation band (4.0-9.0), and specific mouth/tongue advice in Vietnamese. Always label labelVi as 'điểm tham khảo'.",
      userPrompt: `Target IPA sound:\n${sanitizeUserDataForPrompt(symbol, 20)}\nTarget sentence:\n${sanitizeUserDataForPrompt(targetSentence, 500)}${speechTelemetry}`,
      schema: outputSchema,
      jsonSchemaHint: `{ "referenceScore": number, "estimatedBand": number, "labelVi": "điểm tham khảo", "feedbackVi": "string", "mouthAdjustmentVi": "string" }`,
      mockFallback: () => ({
        referenceScore: azureAssessment.accuracyScore,
        estimatedBand: Math.max(4, azureAssessment.pronunciationBand),
        labelVi: "điểm tham khảo",
        feedbackVi: `Bạn phát âm khá rõ âm ${symbol} trong các từ chính! Hãy giữ nhịp câu đều hơn và chú ý bật nhẹ phụ âm cuối để câu nói sắc nét hơn.`,
        mouthAdjustmentVi: `Kiểm tra lại khẩu hình cho âm ${symbol}: tập đọc chậm 2 lần từng từ ví dụ trước khi ghép vào cả câu với tốc độ bình thường.`,
      }),
    });

    const finalResult = {
      ...aiRes.data,
      referenceScore: azureAssessment.accuracyScore,
      estimatedBand: Math.max(4, azureAssessment.pronunciationBand),
    };

    return NextResponse.json(
      { ok: true, result: finalResult, mocked: aiRes.mocked },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    await releaseAiQuotaRecord(reservation.reservationId).catch((error) =>
      logError("pronunciation.quota_release_failed", error)
    );
    return buildAiErrorResponse(err, "Không thể chấm phát âm lúc này.");
  }
}
