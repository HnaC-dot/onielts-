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
import { isSupabaseConfigured } from "@/lib/supabase/server";
import {
  getFlashcardByIdForUser,
  updateFlashcardKeywordAndMnemonic,
} from "@/lib/vocabloop-db";

export const maxDuration = 30;

const keywordRequestSchema = z.object({
  cardId: z.string().trim().min(1).max(100),
  action: z.enum(["generate", "save_mnemonic", "sentence_feedback"]).optional().default("generate"),
  term: z.string().trim().min(1).max(120).optional(),
  definitionVi: z.string().trim().max(400).optional(),
  userMnemonic: z.string().trim().max(400).optional(),
  sentence: z.string().trim().min(3).max(500).optional(),
  locale: z.enum(["vi", "en"]).optional().default("vi"),
});

const keywordAiOutputSchema = z.object({
  keywordCue: z.string().trim().min(2).max(140),
  keywordStory: z.string().trim().min(10).max(420),
});

const sentenceAiOutputSchema = z.object({
  isNatural: z.boolean(),
  feedbackVi: z.string().trim().min(6).max(320),
  upgradeSentence: z.string().trim().min(5).max(320),
});

function stripAsterisks(raw: string): string {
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
  if (isSupabaseConfigured() && !user) {
    return buildAuthRequiredResponse(
      "Vui lòng đăng nhập để dùng Mẹo nhớ Keyword và góp ý từ Onie."
    );
  }

  const clientKey = getRequestClientKey(req, user?.id);
  const rate = await checkRateLimit(`fc-keyword:${clientKey}`, 25, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Bạn thao tác quá nhanh. Vui lòng thử lại sau ${rate.retryAfterSec} giây.` },
      { status: 429 }
    );
  }

  const jsonResult = await readJsonBody(req);
  if (!jsonResult.ok) return jsonResult.response;

  const parsed = keywordRequestSchema.safeParse(jsonResult.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Dữ liệu yêu cầu không hợp lệ." },
      { status: 400 }
    );
  }

  const { cardId, action, userMnemonic, sentence } = parsed.data;
  const dbCard = await getFlashcardByIdForUser(user?.id ?? null, cardId);
  const resolvedTerm = (dbCard?.term || parsed.data.term || "").trim();
  const resolvedDef = (dbCard?.definition_vi || parsed.data.definitionVi || "").trim();

  if (!resolvedTerm) {
    return NextResponse.json(
      { error: "Không tìm thấy thẻ từ vựng." },
      { status: 404 }
    );
  }

  // 1. Save learner's own mnemonic (0 AI cost)
  if (action === "save_mnemonic") {
    const cleanNote = stripAsterisks(userMnemonic ?? "");
    const updated = await updateFlashcardKeywordAndMnemonic(user?.id ?? null, cardId, {
      user_mnemonic: cleanNote,
    });
    if (!updated) {
      return NextResponse.json(
        { error: "Chỉ có thể lưu mẹo tự ghi cho thẻ thuộc bộ thẻ của bạn." },
        { status: 403 }
      );
    }
    return NextResponse.json(
      { ok: true, card: updated },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  }

  // 2. Generate & cache Keyword Method mnemonic
  if (action === "generate") {
    // Return cached keyword immediately (0 AI cost, 0 quota)
    if (dbCard?.keyword_cue && dbCard?.keyword_story) {
      return NextResponse.json(
        {
          ok: true,
          keywordCue: stripAsterisks(dbCard.keyword_cue),
          keywordStory: stripAsterisks(dbCard.keyword_story),
          cached: true,
        },
        { headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const reservation = await reserveUsageLimit({
      user,
      feature: "flashcard_autofill",
      rawFeatureName: "flashcard:keyword",
      skill: "vocabulary",
      model: getActiveAiModel(),
      fallbackActorId: clientKey,
    });
    if (!reservation.allowed) {
      return buildQuotaDeniedResponse(reservation);
    }

    try {
      const aiRes = await generateStructuredAi({
        feature: "flashcard:keyword",
        skill: "vocabulary",
        userId: user?.id ?? "demo-free-001",
        reservationId: reservation.reservationId,
        deadlineMs: aiDeadline(maxDuration),
        cacheTtlMs: 24 * 60 * 60 * 1000,
        maxOutputTokens: 450,
        systemPrompt: `Bạn là Onie — trợ lý luyện từ vựng IELTS theo phương pháp Keyword Method (âm thanh tương đồng tiếng Việt + hình ảnh liên tưởng sống động, hài hước, văn minh, dễ nhớ cho người Việt U25).
Quy tắc:
- Không dùng bất kỳ ký tự dấu sao (*) hay markdown nào.
- keywordCue: cụm âm thanh liên tưởng ngắn gọn (VD: "mitigate -> Mì tí ghép").
- keywordStory: 1–2 câu hình ảnh vui nhộn nối âm thanh keywordCue với nghĩa tiếng Việt chính xác của từ.`,
        userPrompt: `Tạo mẹo nhớ Keyword Method cho từ vựng IELTS sau:\n${sanitizeUserDataForPrompt(
          `Term: ${resolvedTerm}\nMeaning (VI): ${resolvedDef || "(chưa có nghĩa)"}\nPhonetic: ${dbCard?.phonetic ?? ""}`,
          800
        )}`,
        schema: keywordAiOutputSchema,
        jsonSchemaHint: `{ "keywordCue": "string (short sound-alike cue)", "keywordStory": "string (1-2 vivid Vietnamese sentences linking cue and meaning)" }`,
        mockFallback: () => ({
          keywordCue: `${resolvedTerm} → âm gần giống "${resolvedTerm.slice(0, 4)}"`,
          keywordStory: `Hãy hình dung tình huống thực tế gắn từ "${resolvedTerm}" với nghĩa "${resolvedDef || "từ học thuật IELTS"}" trong bài thi để não ghi nhớ bằng hình ảnh sống động.`,
        }),
      });

      const keywordCue = stripAsterisks(aiRes.data.keywordCue);
      const keywordStory = stripAsterisks(aiRes.data.keywordStory);

      // Persist cache on learner's card so future rescues cost 0đ
      const isOwned = Boolean(dbCard && dbCard.user_id !== "public");
      let updatedCard = dbCard;
      if (isOwned) {
        const saved = await updateFlashcardKeywordAndMnemonic(user?.id ?? null, cardId, {
          keyword_cue: keywordCue,
          keyword_story: keywordStory,
        });
        if (saved) updatedCard = saved;
      }

      return NextResponse.json(
        {
          ok: true,
          keywordCue,
          keywordStory,
          card: updatedCard,
          cached: aiRes.cached,
          mocked: aiRes.mocked,
        },
        { headers: { "Cache-Control": "private, no-store" } }
      );
    } catch (err) {
      await releaseAiQuotaRecord(reservation.reservationId).catch(() => {});
      return buildAiErrorResponse(
        err,
        "Onie chưa thể tạo mẹo nhớ Keyword lúc này. Bạn có thể tự ghi mẹo của riêng mình nhé."
      );
    }
  }

  // 3. On-demand Level 3 short sentence feedback from Onie
  if (!sentence || sentence.trim().length < 5) {
    return NextResponse.json(
      { error: "Vui lòng viết 1 câu hoàn chỉnh trước khi nhờ Onie góp ý." },
      { status: 400 }
    );
  }

  const reservation = await reserveUsageLimit({
    user,
    feature: "flashcard_autofill",
    rawFeatureName: "flashcard:sentence",
    skill: "vocabulary",
    model: getActiveAiModel(),
    fallbackActorId: clientKey,
  });
  if (!reservation.allowed) {
    return buildQuotaDeniedResponse(reservation);
  }

  try {
    const aiRes = await generateStructuredAi({
      feature: "flashcard:sentence",
      skill: "vocabulary",
      userId: user?.id ?? "demo-free-001",
      reservationId: reservation.reservationId,
      deadlineMs: aiDeadline(maxDuration),
      cacheTtlMs: 30 * 60 * 1000,
      maxOutputTokens: 400,
      systemPrompt: `Bạn là Onie — trợ lý luyện viết câu IELTS cho học viên Việt Nam.
Hãy nhận xét ngắn gọn, thân thiện xem học viên dùng từ mục tiêu trong câu đã tự nhiên và đúng collocation IELTS chưa.
Tuyệt đối không dùng dấu sao (*) hay markdown.`,
      userPrompt: `Từ mục tiêu: ${resolvedTerm} (${resolvedDef})\nCâu học viên đặt:\n${sanitizeUserDataForPrompt(
        sentence,
        600
      )}`,
      schema: sentenceAiOutputSchema,
      jsonSchemaHint: `{ "isNatural": true, "feedbackVi": "string (1-2 concise Vietnamese sentences)", "upgradeSentence": "string (1 natural IELTS Band 7.5+ example sentence)" }`,
      mockFallback: () => ({
        isNatural: true,
        feedbackVi: `Bạn đã áp dụng "${resolvedTerm}" đúng ngữ cảnh. Có thể thêm trạng từ học thuật để câu tự nhiên hơn ở Band 7.5+.`,
        upgradeSentence:
          dbCard?.example_sentence ||
          `Governments should actively use ${resolvedTerm} to address long-term urban challenges.`,
      }),
    });

    return NextResponse.json(
      {
        ok: true,
        feedback: {
          isNatural: aiRes.data.isNatural,
          feedbackVi: stripAsterisks(aiRes.data.feedbackVi),
          upgradeSentence: stripAsterisks(aiRes.data.upgradeSentence),
        },
        mocked: aiRes.mocked,
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    await releaseAiQuotaRecord(reservation.reservationId).catch(() => {});
    return buildAiErrorResponse(err, "Onie chưa thể góp ý câu này lúc này.");
  }
}
