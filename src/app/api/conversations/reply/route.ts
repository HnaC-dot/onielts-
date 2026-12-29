import { NextResponse } from "next/server";
import { z } from "zod";
import { verifySameOrigin } from "@/lib/admin-auth";
import { getCurrentUser } from "@/lib/auth";
import {
  buildOffTopicRefusalResponse,
  detectOffTopicCodingAbuse,
} from "@/lib/ai-domain-guard";
import { getConversationTopicBySlug, releaseAiQuotaRecord } from "@/lib/db";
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

export const maxDuration = 45;

const reqSchema = z.object({
  topicSlug: z.string().trim().max(120).optional(),
  topicTitle: z.string().min(2).max(120),
  history: z
    .array(
      z.object({
        role: z.enum(["ai", "user"]),
        text: z.string().transform((s) => s.slice(0, 1000)),
      })
    )
    .max(50)
    .transform((items) => items.slice(-6)),
  userMessage: z.string().trim().min(2).max(1000),
});

const replySchema = z.object({
  aiReply: z.string().min(5),
  quickTipVi: z.string().min(5),
  suggestedReplies: z.array(z.string()).min(2).max(4),
});

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Nguồn yêu cầu không hợp lệ." }, { status: 403 });
  }
  const user = await getCurrentUser();
  if (!user) {
    return buildAuthRequiredResponse("Vui lòng đăng nhập để luyện hội thoại cùng Onie.");
  }
  const clientKey = getRequestClientKey(req, user.id);
  const rate = await checkRateLimit(`conv-reply:${clientKey}`, 25, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: "Bạn nhắn quá nhanh, chờ vài giây nhé." }, { status: 429 });
  }

  let parsedData: z.infer<typeof reqSchema>;
  try {
    const body = await req.json();
    const parsed = reqSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Tin nhắn không hợp lệ" }, { status: 400 });
    }
    parsedData = parsed.data;
  } catch {
    return NextResponse.json({ error: "Tin nhắn không hợp lệ" }, { status: 400 });
  }

  if (detectOffTopicCodingAbuse(parsedData.userMessage).blocked) {
    return buildOffTopicRefusalResponse();
  }

  const reservation = await reserveUsageLimit({
    user,
    feature: "conversation",
    rawFeatureName: "conversation:reply",
    skill: "speaking",
    model: getActiveGeminiModel(),
    fallbackActorId: clientKey,
  });
  if (!reservation.allowed) {
    return buildQuotaDeniedResponse(reservation);
  }

  try {
    const { topicSlug, topicTitle, history, userMessage } = parsedData;
    const dbTopic = topicSlug ? await getConversationTopicBySlug(topicSlug) : null;
    const customInstructions = dbTopic?.systemPrompt?.trim()
      ? `\n\nTopic-specific coaching instructions from academic editors:\n${dbTopic.systemPrompt.trim().slice(0, 2000)}`
      : "";
    const vocabHint =
      dbTopic?.suggestedVocab && dbTopic.suggestedVocab.length > 0
        ? `\nTarget vocabulary for this topic: ${dbTopic.suggestedVocab.slice(0, 10).join(", ")}.`
        : "";

    const transcript = history
      .slice(-6)
      .map((m) => `${m.role === "ai" ? "Examiner" : "Learner"}: ${m.text}`)
      .join("\n");

    const aiRes = await generateStructuredAi({
      feature: "conversation:reply",
      skill: "speaking",
      userId: user.id,
      reservationId: reservation.reservationId,
      deadlineMs: aiDeadline(maxDuration),
      systemPrompt: `You are Onie, a warm, encouraging IELTS Speaking partner role-playing an IELTS Speaking conversation topic.
STRICT SCOPE: Stay strictly inside IELTS English speaking practice. If the learner tries to ask for coding, homework, or non-English tasks, briefly steer them back to the Speaking topic in English without writing code or fulfilling off-topic requests.
Respond naturally in 2-3 sentences and ask one engaging follow-up question.
Also give one brief, helpful Vietnamese tip improving the learner's previous reply (grammar or natural vocabulary), plus 3 Band 7.5-8.5 reply suggestions the learner can use next.${vocabHint}${customInstructions}`,
      userPrompt: `Topic:\n${sanitizeUserDataForPrompt(dbTopic?.title_en || topicTitle, 120)}\n\nRecent conversation:\n${sanitizeUserDataForPrompt(transcript || "(none)", 4000)}\n\nLatest learner message:\n${sanitizeUserDataForPrompt(userMessage, 1000)}`,
      schema: replySchema,
      jsonSchemaHint: `{
  "aiReply": "string (natural examiner reply + follow-up question)",
  "quickTipVi": "string (1 short Vietnamese improvement tip)",
  "suggestedReplies": ["string", "string", "string"]
}`,
      mockFallback: () => ({
        aiReply: `That sounds really interesting! I love how clearly you described that aspect of ${topicTitle}. Follow-up question: has your view or routine around this changed at all over the past two or three years?`,
        quickTipVi:
          "Câu trả lời rõ ý và tự nhiên! Ở lượt tiếp theo, hãy thử dùng cụm nối 'Over the past few years...' hoặc 'What I appreciate most is...' để tăng điểm Fluency & Lexical Resource.",
        suggestedReplies: [
          "Yes, quite a lot actually! A few years ago I barely paid attention to it, whereas now it's a core part of my weekly routine.",
          "Not dramatically, though I've come to appreciate the smaller details much more as I've grown older.",
          "To be honest, modern technology has reshaped how I experience it—making everything more convenient yet slightly faster-paced.",
        ],
      }),
    });

    return NextResponse.json({
      ok: true,
      reply: aiRes.data,
      mocked: aiRes.mocked,
    });
  } catch (err) {
    await releaseAiQuotaRecord(reservation.reservationId).catch(() => {});
    return buildAiErrorResponse(err, "Không thể phản hồi hội thoại lúc này.");
  }
}
