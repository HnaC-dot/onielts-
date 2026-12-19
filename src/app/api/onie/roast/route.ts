import { NextResponse } from "next/server";
import { z } from "zod";
import { verifySameOrigin } from "@/lib/admin-auth";
import { getCurrentUser } from "@/lib/auth";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";
import { readJsonBody } from "@/lib/request-json";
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
import { releaseAiQuotaRecord } from "@/lib/db";

export const maxDuration = 35;

const roastRequestSchema = z.object({
  skill: z.enum(["writing", "speaking"]),
  promptText: z.string().trim().min(5, "Đề bài quá ngắn.").max(3000),
  answerText: z
    .string()
    .trim()
    .min(10, "Bài làm quá ngắn để Onie nhận xét (tối thiểu 10 ký tự).")
    .max(8000),
  bandScore: z.number().min(0).max(9),
  locale: z.enum(["vi", "en"]).optional().default("vi"),
});

const roastOutputSchema = z.object({
  roastHeadline: z.string().trim().min(8).max(160),
  roastPoints: z.array(z.string().trim().min(8).max(280)).min(2).max(3),
  seriousFix: z.string().trim().min(15).max(460),
});

function cleanOutputText(raw: string): string {
  return raw.replace(/\*/g, "").replace(/\s+/g, " ").trim();
}

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json(
      { error: "Nguồn yêu cầu không hợp lệ." },
      { status: 403 }
    );
  }

  const user = await getCurrentUser();
  if (!user) {
    return buildAuthRequiredResponse(
      "Vui lòng đăng nhập để nhờ Onie Giám khảo Roast bài làm của bạn."
    );
  }

  const clientKey = getRequestClientKey(req, user.id);
  const rate = await checkRateLimit(`onie-roast:${clientKey}`, 12, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Bạn thao tác quá nhanh. Vui lòng thử lại sau ${rate.retryAfterSec} giây.` },
      { status: 429 }
    );
  }

  const jsonResult = await readJsonBody(req);
  if (!jsonResult.ok) return jsonResult.response;

  const parsed = roastRequestSchema.safeParse(jsonResult.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dữ liệu yêu cầu Roast không hợp lệ." },
      { status: 400 }
    );
  }

  const { skill, promptText, answerText, bandScore, locale } = parsed.data;
  const bucket = skill === "writing" ? "writing_eval" : "speaking_eval";
  const rawFeatureName = skill === "writing" ? "onie:roast_writing" : "onie:roast_speaking";

  const reservation = await reserveUsageLimit({
    user,
    feature: bucket,
    rawFeatureName,
    skill,
    model: getActiveAiModel(),
    fallbackActorId: clientKey,
  });
  if (!reservation.allowed) {
    return buildQuotaDeniedResponse(reservation);
  }

  try {
    const isEn = locale === "en";
    const aiRes = await generateStructuredAi({
      feature: rawFeatureName,
      skill,
      userId: user.id,
      reservationId: reservation.reservationId,
      deadlineMs: aiDeadline(maxDuration),
      cacheTtlMs: 30 * 60 * 1000,
      maxOutputTokens: 700,
      temperature: 0.65,
      systemPrompt: isEn
        ? `You are Onie in "Playful IELTS Examiner Roast" mode reviewing a learner's IELTS ${skill.toUpperCase()} response (Band ${bandScore.toFixed(1)}).
Tone: witty, playful, sharp yet respectful and encouraging (never mean, personal, or toxic).
Requirements:
- roastHeadline: 1 punchy quote (<= 150 characters) teasing the most obvious IELTS habit in the answer.
- roastPoints: 2 to 3 crisp, specific observations pinpointing actual word repetition, clichéd openings (e.g. "Nowadays", "In modern society"), filler words, or word-by-word phrasing found in the submission.
- seriousFix: 1 concise, genuinely useful Band 7.5–8.0 rewritten sentence or short upgrade showing how to level up immediately.
- NEVER use asterisks (*) or markdown formatting. NEVER mention third-party AI vendor names.`
        : `Bạn là Onie trong chế độ "Onie Giám khảo Roast" nhận xét bài IELTS ${skill.toUpperCase()} (Band ${bandScore.toFixed(1)}) của học viên Việt Nam U25.
Giọng điệu: cà khịa cực duyên, dí dỏm, văn minh, đánh trúng tim đen nhưng luôn khích lệ (tuyệt đối không xúc phạm cá nhân hay thô tục).
Yêu cầu:
- roastHeadline: 1 câu trích dẫn ngắn gọn cực thấm (tối đa 150 ký tự) để làm tiêu đề ảnh chia sẻ.
- roastPoints: đúng 2 đến 3 điểm bắt bệnh cụ thể ngay trên bài làm (lỗi lặp từ, mở bài sáo rỗng kiểu "Nowadays...", dịch word-by-word từ tiếng Việt, câu nối máy móc, hoặc từ đệm nói ngập ngừng).
- seriousFix: 1 bản nâng cấp ngắn gọn, thực chiến chuẩn Band 7.5–8.0 (tiếng Anh kèm chú thích ngắn nếu cần) để học viên áp dụng ngay.
- TUYỆT ĐỐI không dùng ký tự dấu sao (*) hay markdown. Không nêu tên bất kỳ nhà cung cấp AI/Speech bên thứ ba nào.`,
      userPrompt: `Skill: IELTS ${skill.toUpperCase()} · Estimated Band: ${bandScore.toFixed(1)}\nPrompt:\n${sanitizeUserDataForPrompt(
        promptText,
        2000
      )}\nLearner response:\n${sanitizeUserDataForPrompt(answerText, 6000)}`,
      schema: roastOutputSchema,
      jsonSchemaHint: `{ "roastHeadline": "string (<= 160 chars)", "roastPoints": ["string", "string"], "seriousFix": "string (concise Band 7.5-8.0 upgrade)" }`,
      mockFallback: () =>
        isEn
          ? {
              roastHeadline: `Band ${bandScore.toFixed(1)}: Solid ideas, but your favorite words are working overtime!`,
              roastPoints: [
                "You leaned on safe high-frequency verbs instead of sharper IELTS collocations.",
                "A couple of sentences sound translated directly instead of flowing naturally for an examiner.",
              ],
              seriousFix:
                "Rather than relying on generic phrasing, anchor your main claim with a precise collocation and a concise cause-and-effect clause (Band 7.5–8.0).",
            }
          : {
              roastHeadline: `Band ${bandScore.toFixed(1)}: Ý tưởng có tâm nhưng vài từ quen đang phải tăng ca không lương!`,
              roastPoints: [
                "Mở ý còn hơi an toàn kiểu công thức, giám khảo đọc câu đầu là đoán được ngay nhịp câu sau.",
                "Một vài cụm từ vẫn mang hơi hướng dịch từng chữ từ tiếng Việt sang tiếng Anh nên chưa bật được Band 7.5+.",
              ],
              seriousFix:
                "Thay câu mở chung chung bằng luận điểm trực diện kèm collocation học thuật: 'While rapid urbanization offers economic gains, unmanaged infrastructure strain steadily erodes urban livability.'",
            },
    });

    const roast = {
      roastHeadline: cleanOutputText(aiRes.data.roastHeadline).slice(0, 160),
      roastPoints: aiRes.data.roastPoints.slice(0, 3).map(cleanOutputText),
      seriousFix: cleanOutputText(aiRes.data.seriousFix),
    };

    return NextResponse.json(
      { ok: true, roast, mocked: aiRes.mocked },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    await releaseAiQuotaRecord(reservation.reservationId).catch(() => {});
    return buildAiErrorResponse(
      err,
      "Onie Giám khảo đang tạm nghỉ giải lao. Vui lòng thử lại sau ít giây nhé."
    );
  }
}
