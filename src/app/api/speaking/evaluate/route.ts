import { studyUsage } from "@/lib/study-offer";
import { readJsonBody, MAX_FUNCTION_BODY } from "@/lib/request-json";
import { NextResponse } from "next/server";
import { z } from "zod";
import { verifySameOrigin } from "@/lib/admin-auth";
import { getCurrentUser } from "@/lib/auth";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";
import { checkUsageLimit, reserveUsageLimit } from "@/lib/usage-limits";
import {
  aiDeadline,
  aiDeadlineError,
  generateStructuredAi,
  getActiveAiModel,
  sanitizeUserDataForPrompt,
} from "@/lib/ai";
import {
  buildAiErrorResponse,
  buildQuotaDeniedResponse,
} from "@/lib/ai-route-helpers";
import { calculateCriterionBand } from "@/lib/band-calculator";
import {
  assessPronunciationWithAzure,
  azureScoreToIeltsBand,
  isAzureSpeechConfigured,
  type AzurePronunciationAssessment,
} from "@/lib/azure-speech";
import { releaseAiQuotaRecord, saveSpeakingSubmission } from "@/lib/db";
import {
  speakingEvaluateAiSchema,
  type SpeakingEvaluateAiOutput,
} from "@/lib/speaking-evaluate-schema";
import type { SpeakingEvaluation } from "@/lib/types";
import { SPEAKING_EVALUATE_SYSTEM_PROMPT } from "../../../../../prompts/speakingEvaluateSystemPrompt";

export const maxDuration = 60;

const optionalAzureMetricsSchema = z
  .object({
    accuracyScore: z.number().min(0).max(100),
    fluencyScore: z.number().min(0).max(100),
    completenessScore: z.number().min(0).max(100).optional().default(100),
    prosodyScore: z.number().min(0).max(100).nullable().optional().default(null),
    pronunciationBand: z.number().min(0).max(9).optional(),
    flaggedWords: z
      .array(
        z.object({
          word: z.string().max(80),
          accuracyScore: z.number().min(0).max(100),
          ipa: z.string().max(80).optional(),
          errorType: z
            .enum(["none", "mispronunciation", "omission", "insertion"])
            .optional(),
        })
      )
      .max(30)
      .optional(),
  })
  .optional();

// Cap base64 string ~14MB (corresponds to 10MB binary audio)
const evaluateSpeakingSchema = z.object({
  part: z.enum(["part_1", "part_2", "part_3"]),
  promptText: z.string().trim().min(5).max(1500),
  durationSec: z.number().min(1).max(180),
  audioBase64: z.string().max(3_940_000).optional(),
  audioMimeType: z
    .enum(["audio/webm", "audio/mp4", "audio/mpeg", "audio/wav", "audio/ogg", "audio/aac"])
    .optional(),
  transcriptHint: z.string().trim().max(4000).optional(),
  pronunciationAssessment: optionalAzureMetricsSchema,
});

function formatPartLabel(part: "part_1" | "part_2" | "part_3"): string {
  if (part === "part_1") return "Part 1";
  if (part === "part_2") return "Part 2";
  return "Part 3";
}

function buildMockSpeakingAiOutput(
  part: "part_1" | "part_2" | "part_3",
  transcript: string,
  pronBand?: number
): SpeakingEvaluateAiOutput {
  const words = transcript.split(/\s+/).filter(Boolean).length;
  const fc = words >= 45 ? 7.0 : 6.0;
  const lr = words >= 40 ? 6.5 : 6.0;
  const gra = 6.5;
  const pron = pronBand ?? 6.5;
  const overall = calculateCriterionBand(fc, lr, gra, pron).band;

  return {
    overall_band: overall,
    criteria: {
      fluency_coherence: {
        band: fc,
        comment_vi:
          "Mạch nói rõ ràng và giữ đúng trọng tâm câu hỏi; nên mở rộng thêm một chi tiết cụ thể để kéo dài câu trả lời tự nhiên hơn.",
      },
      lexical_resource: {
        band: lr,
        comment_vi:
          "Diễn đạt được ý chính rõ ràng nhưng từ vựng còn ở mức quen thuộc; bổ sung collocation nói tự nhiên sẽ dễ bật lên Band 7.5.",
      },
      grammatical_range_accuracy: {
        band: gra,
        comment_vi:
          "Cấu trúc câu đơn và câu ghép cơ bản đúng ngữ pháp; nên kết hợp thêm mệnh đề quan hệ hoặc câu điều kiện nhẹ nhàng khi giải thích lý do.",
      },
      pronunciation: {
        band: pron,
        comment_vi: pronBand
          ? "Phát âm tổng thể dễ hiểu theo chỉ số đo Onie; chú ý giữ rõ phụ âm cuối và nhấn trọng âm từ mang nghĩa chính."
          : "Điểm tham khảo ước lượng từ bản văn bản (chưa có tệp ghi âm để đo âm học trực tiếp).",
      },
    },
    key_mistakes: [
      {
        original: "very good / helps me relax",
        improved: "a great way to unwind after a hectic week",
        type: "vocabulary",
        explanation_vi:
          "Dùng cụm động từ 'unwind' và tính từ 'hectic' tự nhiên hơn nhiều trong văn nói Band 8.0+.",
      },
    ],
    upgraded_answer: {
      target_band: "8.0+",
      full_text:
        part === "part_2"
          ? "One place I'm genuinely fond of is a tranquil riverside park just ten minutes from my home. I first discovered it a couple of years ago while looking for a peaceful spot to jog before work. What makes it truly stand out is the canopy of mature trees lining the walkway and the warm sense of community—you always see retirees practicing tai chi alongside university students sketching by the water. Spending even half an hour there completely clears my head and reminds me to slow down amidst the pace of city life."
          : "I'm really into spending Sunday afternoons at cozy neighborhood cafés with a couple of close friends. After a hectic week staring at spreadsheets, it's a lovely way to unwind, trade book recommendations, and feel recharged before Monday rolls around.",
      highlight_phrases: [
        {
          phrase: "a lovely way to unwind",
          meaning_vi: "một cách tuyệt vời để thư giãn, xả hơi",
        },
        {
          phrase: "after a hectic week",
          meaning_vi: "sau một tuần bận rộn, quay cuồng",
        },
      ],
    },
    next_step_tip_vi:
      "Ở lần nói tiếp theo, sau khi đưa ra ý kiến chính hãy thêm ngay 1 ví dụ cụ thể trong đời sống hàng ngày để kéo dài câu trả lời thêm 2–3 câu tự nhiên.",
  };
}

export async function POST(req: Request) {
  const deadlineMs = aiDeadline(maxDuration);
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Nguồn yêu cầu không hợp lệ." }, { status: 403 });
  }
  const contentLength = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_FUNCTION_BODY) {
    return NextResponse.json(
      { error: "Tệp ghi âm vượt quá giới hạn dung lượng cho phép." },
      { status: 413 }
    );
  }
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Vui lòng đăng nhập để chấm bài Speaking." },
      { status: 401, headers: { "Cache-Control": "private, no-store" } }
    );
  }
  const clientKey = getRequestClientKey(req, user.id);
  const rate = await checkRateLimit(clientKey, 15, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Vui lòng chờ ${rate.retryAfterSec} giây trước khi chấm tiếp.` },
      { status: 429 }
    );
  }

  let parsedData: z.infer<typeof evaluateSpeakingSchema>;
  try {
    const result = await readJsonBody(req, MAX_FUNCTION_BODY);
    if (!result.ok) return result.response;
    const body = result.data;
    const parsed = evaluateSpeakingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu bài nói không hợp lệ." },
        { status: 400 }
      );
    }
    const { audioBase64, transcriptHint } = parsed.data;
    if (!audioBase64 && (!transcriptHint || transcriptHint.length < 15)) {
      return NextResponse.json(
        { error: "Vui lòng ghi âm, tải tệp âm thanh hoặc nhập câu trả lời tối thiểu 15 ký tự." },
        { status: 400 }
      );
    }
    parsedData = parsed.data;
  } catch {
    return NextResponse.json({ error: "Dữ liệu bài nói không hợp lệ." }, { status: 400 });
  }

  const reservation = await reserveUsageLimit({
    user,
    feature: "speaking_eval",
    rawFeatureName: "speaking:evaluate",
    skill: "speaking",
    model: getActiveAiModel(),
    fallbackActorId: clientKey,
  });
  if (!reservation.allowed) {
    return buildQuotaDeniedResponse(reservation);
  }

  try {
    const {
      part,
      promptText,
      durationSec,
      audioBase64,
      audioMimeType,
      transcriptHint,
      pronunciationAssessment: providedMetrics,
    } = parsedData;

    let azureAssessment: AzurePronunciationAssessment | null = null;
    if (audioBase64) {
      if (audioMimeType === "audio/wav") {
        if (!isAzureSpeechConfigured() && !transcriptHint) {
          await releaseAiQuotaRecord(reservation.reservationId).catch(() => {});
          return NextResponse.json(
            {
              error:
                "Dịch vụ chấm phát âm Onie tạm thời chưa sẵn sàng. Vui lòng nhập transcript hoặc thử lại sau (không bị trừ lượt dùng Onie).",
              quotaDeducted: false,
            },
            { status: 503, headers: { "Cache-Control": "private, no-store" } }
          );
        }
        const remainingMs = deadlineMs - Date.now();
        if (remainingMs <= 0) throw aiDeadlineError();
        const signal = AbortSignal.timeout(remainingMs);
        azureAssessment = await assessPronunciationWithAzure(
          Buffer.from(audioBase64, "base64"),
          undefined,
          signal
        );
        if (signal.aborted || Date.now() >= deadlineMs) throw aiDeadlineError();
        if (!azureAssessment && !transcriptHint) {
          await releaseAiQuotaRecord(reservation.reservationId).catch(() => {});
          return NextResponse.json(
            {
              error:
                "Chưa nghe rõ lời nói tiếng Anh trong bản ghi. Hãy kiểm tra micro, nói to rõ hơn hoặc nhập transcript để chấm (không bị trừ lượt dùng Onie).",
              quotaDeducted: false,
            },
            { status: 422, headers: { "Cache-Control": "private, no-store" } }
          );
        }
      } else if (!transcriptHint) {
        await releaseAiQuotaRecord(reservation.reservationId).catch(() => {});
        return NextResponse.json(
          {
            error:
              "Không thể giải mã tệp âm thanh sang chuẩn PCM WAV để chấm phát âm. Vui lòng thu âm trực tiếp, tải tệp WAV/MP3/M4A hợp lệ hoặc nhập transcript (không bị trừ lượt dùng Onie).",
            quotaDeducted: false,
          },
          { status: 415, headers: { "Cache-Control": "private, no-store" } }
        );
      }
    }

    const resolvedTranscript = (azureAssessment?.transcript || transcriptHint || "").trim();
    const safePrompt = sanitizeUserDataForPrompt(promptText, 1500);
    const safeTranscript = sanitizeUserDataForPrompt(resolvedTranscript, 4000);

    // Build structured Azure Speech pronunciationAssessment payload for DeepSeek
    const flaggedFromAzure = azureAssessment
      ? azureAssessment.words
          .filter((w) => w.accuracyScore < 75 || (w.errorType && w.errorType !== "none"))
          .sort((a, b) => a.accuracyScore - b.accuracyScore)
          .slice(0, 12)
          .map((w) => ({
            word: w.word,
            accuracyScore: w.accuracyScore,
            ipa: w.ipa ?? null,
            errorType: w.errorType ?? "none",
          }))
      : providedMetrics?.flaggedWords ?? [];

    const effectivePronunciationMetrics = azureAssessment
      ? {
          source: "onie_speech",
          accuracyScore: azureAssessment.accuracyScore,
          fluencyScore: azureAssessment.fluencyScore,
          completenessScore: azureAssessment.completenessScore,
          prosodyScore: azureAssessment.prosodyScore,
          calibratedPronunciationBand: azureAssessment.pronunciationBand,
          flaggedMispronouncedWords: flaggedFromAzure,
        }
      : providedMetrics
      ? {
          source: "onie_speech",
          accuracyScore: providedMetrics.accuracyScore,
          fluencyScore: providedMetrics.fluencyScore,
          completenessScore: providedMetrics.completenessScore,
          prosodyScore: providedMetrics.prosodyScore,
          calibratedPronunciationBand:
            providedMetrics.pronunciationBand ??
            azureScoreToIeltsBand(
              providedMetrics.prosodyScore !== null
                ? providedMetrics.accuracyScore * 0.45 +
                    providedMetrics.fluencyScore * 0.25 +
                    providedMetrics.prosodyScore * 0.3
                : providedMetrics.accuracyScore * 0.65 + providedMetrics.fluencyScore * 0.35
            ),
          flaggedMispronouncedWords: flaggedFromAzure,
        }
      : null;

    const speechTelemetryBlock = effectivePronunciationMetrics
      ? `Onie Speech pronunciationAssessment (GROUND TRUTH — base Pronunciation score & feedback strictly on these metrics; do NOT invent mispronounced words outside flaggedMispronouncedWords; refer to the engine strictly as "Onie"):\n${JSON.stringify(effectivePronunciationMetrics, null, 2)}`
      : `Onie Speech pronunciationAssessment: null (text-only submission without audio recording — do NOT invent pronunciation errors or add type="pronunciation" items in key_mistakes; clearly note in criteria.pronunciation.comment_vi that this is a text-based reference estimate).`;

    const aiRes = await generateStructuredAi({
      deadlineMs,
      feature: "speaking:evaluate",
      skill: "speaking",
      userId: user?.id ?? clientKey,
      reservationId: reservation.reservationId,
      systemPrompt: SPEAKING_EVALUATE_SYSTEM_PROMPT,
      skipJsonSchemaHint: true,
      userPrompt: `Speaking Part: ${formatPartLabel(part)}\nDuration: ${durationSec}s\nQuestion Prompt:\n${safePrompt}\n\nStudent Transcript:\n${safeTranscript}\n\n${speechTelemetryBlock}`,
      schema: speakingEvaluateAiSchema,
      jsonSchemaHint: "",
      temperature: 0.4,
      maxOutputTokens: 1400,
      mockFallback: () =>
        buildMockSpeakingAiOutput(
          part,
          resolvedTranscript,
          effectivePronunciationMetrics?.calibratedPronunciationBand
        ),
    });

    const ai = aiRes.data;
    const fcBand = ai.criteria.fluency_coherence.band;
    const lrBand = ai.criteria.lexical_resource.band;
    const graBand = ai.criteria.grammatical_range_accuracy.band;
    const pronBand =
      effectivePronunciationMetrics?.calibratedPronunciationBand ?? ai.criteria.pronunciation.band;
    const overallBand = calculateCriterionBand(fcBand, lrBand, graBand, pronBand).band;

    const referenceNoteVi = effectivePronunciationMetrics
      ? `Chấm phát âm thật bằng Onie (Accuracy ${effectivePronunciationMetrics.accuracyScore}% · Fluency ${effectivePronunciationMetrics.fluencyScore}% · Completeness ${effectivePronunciationMetrics.completenessScore}%${effectivePronunciationMetrics.prosodyScore !== null ? ` · Prosody ${effectivePronunciationMetrics.prosodyScore}%` : ""}).`
      : "Điểm Phát âm là điểm tham khảo ước lượng từ văn bản (chưa có tệp ghi âm để đo Onie).";

    const mappedMistakes = ai.key_mistakes.map((m) => ({
      original: m.original,
      improved: m.improved,
      type: m.type,
      explanationVi: m.explanation_vi,
    }));

    const mappedHighlightPhrases = ai.upgraded_answer.highlight_phrases.map((p) => ({
      phrase: p.phrase,
      meaningVi: p.meaning_vi,
    }));

    const isBand8Plus = overallBand >= 8.0;
    const upgradedFullText = isBand8Plus ? "" : ai.upgraded_answer.full_text;

    const finalEvaluation: SpeakingEvaluation = {
      transcript: resolvedTranscript,
      overallBand,
      isReferenceScore: true,
      criteria: {
        fluencyCoherence: {
          band: fcBand,
          feedbackVi: ai.criteria.fluency_coherence.comment_vi,
        },
        lexicalResource: {
          band: lrBand,
          feedbackVi: ai.criteria.lexical_resource.comment_vi,
        },
        grammaticalRange: {
          band: graBand,
          feedbackVi: ai.criteria.grammatical_range_accuracy.comment_vi,
        },
        pronunciation: {
          band: pronBand,
          feedbackVi: ai.criteria.pronunciation.comment_vi,
          referenceNoteVi,
        },
      },
      strengthsVi: [ai.criteria.fluency_coherence.comment_vi],
      improvementsVi:
        mappedMistakes.length > 0
          ? mappedMistakes.map((m) => `${m.original} → ${m.improved}: ${m.explanationVi}`)
          : [ai.next_step_tip_vi],
      improvedAnswer: upgradedFullText,
      keyMistakes: mappedMistakes,
      upgradedAnswer: {
        targetBand: ai.upgraded_answer.target_band,
        fullText: upgradedFullText,
        highlightPhrases: mappedHighlightPhrases,
      },
      nextStepTipVi: ai.next_step_tip_vi,
      ...(azureAssessment
        ? {
            pronunciationDetails: {
              engine: "azure" as const,
              accuracyScore: azureAssessment.accuracyScore,
              fluencyScore: azureAssessment.fluencyScore,
              completenessScore: azureAssessment.completenessScore,
              prosodyScore: azureAssessment.prosodyScore,
              words: azureAssessment.words,
            },
          }
        : {}),
    };

    // Persist real AI evaluations ONLY and refresh usage in parallel
    const [submission, usage] = await Promise.all([
      aiRes.mocked
        ? Promise.resolve({
            id: `mock-speaking-${Date.now()}`,
            user_id: user?.id ?? "guest",
            part,
            prompt_text: promptText,
            audio_duration_sec: durationSec,
            transcript: resolvedTranscript,
            overall_band: overallBand,
            evaluation: finalEvaluation,
            is_public: false,
            created_at: new Date().toISOString(),
          })
        : saveSpeakingSubmission({
            userId: user?.id ?? null,
            part,
            promptText,
            durationSec,
            evaluation: finalEvaluation,
          }),
      checkUsageLimit(user, "speaking_eval", clientKey),
    ]);

    return NextResponse.json({
      ok: true,
      submission,
      structuredResult: {
        ...ai,
        overall_band: overallBand,
        criteria: {
          ...ai.criteria,
          pronunciation: {
            ...ai.criteria.pronunciation,
            band: pronBand,
          },
        },
      },
      usage: await studyUsage(usage, { userId: user.id, reservationId: reservation.reservationId, mocked: aiRes.mocked }),
      mocked: aiRes.mocked,
    });
  } catch (err) {
    await releaseAiQuotaRecord(reservation.reservationId).catch(() => {});
    return buildAiErrorResponse(err, "Không thể chấm bài Speaking lúc này.");
  }
}
