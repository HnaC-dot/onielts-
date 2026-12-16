import { studyUsage } from "@/lib/study-offer";
import { readBoundedBody } from "@/lib/request-json";
import { logError } from "@/lib/logger";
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
  persistGradedSubmission,
  buildAiErrorResponse,
  buildAuthRequiredResponse,
  buildQuotaDeniedResponse,
} from "@/lib/ai-route-helpers";
import { calculateCriterionBand } from "@/lib/band-calculator";
import {
  assessPronunciationWithAzure,
  isAzureSpeechConfigured,
} from "@/lib/azure-speech";
import { releaseAiQuotaRecord, saveSpeakingSubmission } from "@/lib/db";
import { getSpeakingTestBySlug } from "@/lib/speaking-catalog";
import { countWords } from "@/lib/writing-diff";
import type { SpeakingQuestionGradingResult } from "@/lib/speaking.types";

export const maxDuration = 60;

// Keep raw multipart payload well within Vercel Serverless 4.5MB limit
const MAX_SPEAKING_AUDIO_BYTES = 3_500_000;

const MIME_TO_AUDIO: Record<string, string> = {
  "audio/webm": "audio/webm",
  "video/webm": "audio/webm",
  "audio/mp4": "audio/mp4",
  "video/mp4": "audio/mp4",
  "audio/x-m4a": "audio/mp4",
  "audio/m4a": "audio/mp4",
  "audio/mpeg": "audio/mpeg",
  "audio/mp3": "audio/mpeg",
  "audio/wav": "audio/wav",
  "audio/x-wav": "audio/wav",
  "audio/ogg": "audio/ogg",
  "audio/aac": "audio/aac",
  "audio/flac": "audio/flac",
};

const EXT_TO_AUDIO: Record<string, string> = {
  webm: "audio/webm",
  m4a: "audio/mp4",
  mp4: "audio/mp4",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  aac: "audio/aac",
  flac: "audio/flac",
};

const speakingCriterionSchema = z.object({
  score: z.number().min(0).max(9),
  comment: z.string().min(8),
});

const speakingSubmitAiSchema = z.object({
  polishedTranscript: z.string().max(5000),
  vocabularyComplexity: z.string().min(2).max(60),
  vocabularyRepetition: z.enum(["Low", "Moderate", "High"]),
  criteria: z.object({
    pronunciation: speakingCriterionSchema,
    taskResponse: speakingCriterionSchema,
    fluencyCoherence: speakingCriterionSchema,
    lexicalResource: speakingCriterionSchema,
    grammaticalRangeAccuracy: speakingCriterionSchema,
  }),
});

function roundHalfBand(raw: number): number {
  return Math.round(Math.min(9, Math.max(0, raw)) * 2) / 2;
}

function resolveAudioMime(file: File): string | null {
  const mimeBase = file.type.split(";")[0]?.trim().toLowerCase() ?? "";
  if (mimeBase && MIME_TO_AUDIO[mimeBase]) {
    return MIME_TO_AUDIO[mimeBase];
  }
  const ext = file.name?.split(".").pop()?.trim().toLowerCase() ?? "";
  if (ext && EXT_TO_AUDIO[ext]) {
    return EXT_TO_AUDIO[ext];
  }
  return null;
}

export async function POST(req: Request) {
  const deadlineMs = aiDeadline(maxDuration);
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Nguồn yêu cầu không hợp lệ." }, { status: 403 });
  }

  const contentLength = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_SPEAKING_AUDIO_BYTES + 64_000) {
    return NextResponse.json(
      { error: "Tệp ghi âm tối đa 3,5 MB. Bạn có thể ghi ngắn hơn hoặc nén sang M4A/MP3." },
      { status: 413 }
    );
  }

  const user = await getCurrentUser();
  if (!user) {
    return buildAuthRequiredResponse("Vui lòng đăng nhập để nộp bản ghi và chấm Speaking với Onie.");
  }

  const clientKey = getRequestClientKey(req, user.id);
  const rate = await checkRateLimit(`speaking-cbt-submit:${clientKey}`, 10, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Vui lòng chờ ${rate.retryAfterSec} giây trước khi nộp câu tiếp theo.` },
      { status: 429 }
    );
  }

  const upload = await readBoundedBody(req, MAX_SPEAKING_AUDIO_BYTES + 64_000);
  if (!upload.ok) return upload.response;
  const form = await upload.body.formData().catch(() => null);
  const audioFile = form?.get("audio");
  const testSlug = String(form?.get("testSlug") ?? "").trim();
  const questionNumber = Number.parseInt(String(form?.get("questionNumber") ?? ""), 10);
  const speakingTimeRaw = Number(form?.get("speakingTimeSeconds") ?? 0);

  if (
    !testSlug ||
    !Number.isInteger(questionNumber) ||
    questionNumber <= 0 ||
    !(audioFile instanceof File) ||
    audioFile.size <= 0
  ) {
    return NextResponse.json(
      { error: "Vui lòng gửi bản ghi âm hợp lệ cùng thông tin câu hỏi." },
      { status: 400 }
    );
  }

  if (audioFile.size > MAX_SPEAKING_AUDIO_BYTES) {
    return NextResponse.json(
      { error: "Tệp ghi âm vượt quá 3,5 MB. Vui lòng ghi ngắn hơn hoặc nén tệp audio." },
      { status: 413 }
    );
  }

  const audioMime = resolveAudioMime(audioFile);
  if (!audioMime) {
    return NextResponse.json(
      { error: "Định dạng âm thanh chưa được hỗ trợ. Vui lòng dùng WebM, M4A, MP4, MP3 hoặc WAV." },
      { status: 415 }
    );
  }

  const test = await getSpeakingTestBySlug(testSlug);
  if (!test) {
    return NextResponse.json({ error: "Không tìm thấy đề thi Speaking này." }, { status: 404 });
  }

  const question = test.parts
    .flatMap((part) => part.questions)
    .find((q) => q.questionNumber === questionNumber);
  if (!question) {
    return NextResponse.json({ error: "Không tìm thấy câu hỏi này trong đề Speaking." }, { status: 404 });
  }

  const speakingTimeSeconds = Math.max(
    1,
    Math.min(300, Math.round(Number.isFinite(speakingTimeRaw) && speakingTimeRaw > 0 ? speakingTimeRaw : 10))
  );

  const reservation = await reserveUsageLimit({
    user,
    feature: "speaking_eval",
    rawFeatureName: "speaking:cbt_submit",
    skill: "speaking",
    model: getActiveAiModel(),
    fallbackActorId: clientKey,
  });
  if (!reservation.allowed) {
    return buildQuotaDeniedResponse(reservation);
  }

  try {
    if (!isAzureSpeechConfigured()) {
      await releaseAiQuotaRecord(reservation.reservationId).catch(error => logError("ai.release_failed", error));
      return NextResponse.json(
        {
          error:
            "Dịch vụ chấm phát âm Onie tạm thời chưa sẵn sàng. Vui lòng thử lại sau — lượt sử dụng của bạn không bị trừ.",
          quotaDeducted: false,
        },
        { status: 503, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    if (audioMime !== "audio/wav") {
      await releaseAiQuotaRecord(reservation.reservationId).catch(error => logError("ai.release_failed", error));
      return NextResponse.json(
        {
          error:
            "Không thể giải mã tệp âm thanh sang chuẩn PCM WAV để chấm phát âm. Vui lòng thu âm trực tiếp hoặc tải tệp WAV/MP3/M4A hợp lệ (không bị trừ lượt dùng Onie).",
          quotaDeducted: false,
        },
        { status: 415, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const audioBuffer = Buffer.from(await audioFile.arrayBuffer());
    const partCode: "part_1" | "part_2" | "part_3" =
      question.partNumber === 1 ? "part_1" : question.partNumber === 2 ? "part_2" : "part_3";
    const promptText = question.promptParagraphs.join("\n");

    // Transcribe and run real acoustic Pronunciation Assessment via Azure AI Speech
    const remainingMs = deadlineMs - Date.now();
    if (remainingMs <= 0) throw aiDeadlineError();
    const signal = AbortSignal.timeout(remainingMs);
    const azureAssessment = await assessPronunciationWithAzure(audioBuffer, undefined, signal);
    if (signal.aborted || Date.now() >= deadlineMs) throw aiDeadlineError();
    if (!azureAssessment || countWords(azureAssessment.transcript) < 3) {
      await releaseAiQuotaRecord(reservation.reservationId).catch(error => logError("ai.release_failed", error));
      return NextResponse.json(
        {
          error:
            "Chưa nghe rõ lời nói tiếng Anh trong bản ghi. Hãy kiểm tra micro, nói to rõ hơn rồi thu lại nhé (không bị trừ lượt dùng Onie).",
          quotaDeducted: false,
        },
        { status: 422, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const speechTelemetry = `\n\nReal Onie Speech Pronunciation Assessment (GROUND TRUTH acoustic data):\n- Verified Transcript: ${sanitizeUserDataForPrompt(azureAssessment.transcript, 5000)}\n- Accuracy: ${azureAssessment.accuracyScore}/100 | Fluency: ${azureAssessment.fluencyScore}/100${azureAssessment.prosodyScore !== null ? ` | Prosody: ${azureAssessment.prosodyScore}/100` : ""} | Calibrated Pronunciation Band: ${azureAssessment.pronunciationBand.toFixed(1)}\n- Weakest words & IPA: ${azureAssessment.weakSummary.length > 0 ? azureAssessment.weakSummary.join("; ") : "None flagged (all >= 75/100)"}`;

    const aiRes = await generateStructuredAi({
      deadlineMs,
      feature: "speaking:cbt_submit",
      skill: "speaking",
      userId: user.id,
      reservationId: reservation.reservationId,
      temperature: 0.25,
      maxOutputTokens: 900,
      systemPrompt: `You are Onie, a certified IELTS Speaking Examiner evaluating a Vietnamese learner's recorded answer (${partCode}) using the verified Onie speech transcript and acoustic pronunciation metrics provided.
Rules (BE CONCISE AND SHARP to respond fast):
1. Write \`polishedTranscript\`: a cleaner, grammatically accurate, natural spoken version keeping the learner's exact ideas (same length, natural spoken English).
2. Score 5 criteria strictly in 0.5 increments (0.0 to 9.0): pronunciation (align with Onie Calibrated Band and reference the Onie Accuracy/Fluency/Prosody & weakest words), taskResponse, fluencyCoherence, lexicalResource, grammaticalRangeAccuracy.
3. Keep EVERY Vietnamese \`comment\` strictly to 1–2 concise sentences (max ~30 words) grounded in concrete words/errors from the learner's speech. Do NOT pad or repeat ideas. NEVER mention third-party vendor names — refer to the scoring system only as "Onie".`,
      userPrompt: `IELTS Speaking Part ${question.partNumber} (Question ${question.questionNumber}, duration ${speakingTimeSeconds}s)\nQuestion Prompt:\n${sanitizeUserDataForPrompt(promptText, 1200)}${speechTelemetry}`,
      schema: speakingSubmitAiSchema,
      jsonSchemaHint: `{
  "polishedTranscript": "string (natural polished spoken version keeping learner's ideas)",
  "vocabularyComplexity": "B1 - Intermediate" | "B2 - Upper Intermediate" | "C1 - Advanced" | "C2 - Proficient",
  "vocabularyRepetition": "Low" | "Moderate" | "High",
  "criteria": {
    "pronunciation": { "score": number, "comment": "1-2 concise Vietnamese sentences (<=30 words, ghi nhận xét theo chỉ số Onie, tuyệt đối không nêu tên hãng thứ ba)" },
    "taskResponse": { "score": number, "comment": "1-2 concise Vietnamese sentences (<=30 words)" },
    "fluencyCoherence": { "score": number, "comment": "1-2 concise Vietnamese sentences (<=30 words)" },
    "lexicalResource": { "score": number, "comment": "1-2 concise Vietnamese sentences (<=30 words)" },
    "grammaticalRangeAccuracy": { "score": number, "comment": "1-2 concise Vietnamese sentences (<=30 words)" }
  }
}`,
      mockFallback: () => ({
        polishedTranscript:
          "I find this topic genuinely interesting because it connects closely to my daily routine and helps me unwind after a busy day.",
        vocabularyComplexity: "B2 - Upper Intermediate",
        vocabularyRepetition: "Moderate" as const,
        criteria: {
          pronunciation: {
            score: azureAssessment.pronunciationBand,
            comment: "Phát âm tương đối rõ ràng, chú ý âm cuối và trọng âm câu theo các từ được đánh dấu.",
          },
          taskResponse: {
            score: 6.5,
            comment: "Trả lời đúng trọng tâm câu hỏi; nên mở rộng thêm 1 ví dụ cụ thể.",
          },
          fluencyCoherence: {
            score: 6.5,
            comment: "Mạch nói ổn định; có thể bổ sung từ nối tự nhiên để kéo dài câu trả lời.",
          },
          lexicalResource: {
            score: 6.5,
            comment: "Từ vựng rõ ý; nâng cấp thêm collocations tự nhiên để đạt 7.0+.",
          },
          grammaticalRangeAccuracy: {
            score: 6.5,
            comment: "Câu đơn và câu phức cơ bản rõ nghĩa; chú ý kiểm soát thì động từ.",
          },
        },
      }),
    });

    const actualTranscript = azureAssessment.transcript.trim();
    const wordCount = countWords(actualTranscript);

    const pronScore = azureAssessment.pronunciationBand;
    const trScore = roundHalfBand(aiRes.data.criteria.taskResponse.score);
    const fcScore = roundHalfBand(aiRes.data.criteria.fluencyCoherence.score);
    const lrScore = roundHalfBand(aiRes.data.criteria.lexicalResource.score);
    const graScore = roundHalfBand(aiRes.data.criteria.grammaticalRangeAccuracy.score);
    // Official IELTS Speaking Band averages FC, LR, GRA, Pronunciation
    const overallBand = calculateCriterionBand(fcScore, lrScore, graScore, pronScore).band;
    const accuracyPercent = azureAssessment.accuracyScore;
    const polishedTranscript = aiRes.data.polishedTranscript.trim() || actualTranscript;

    const actualTranscriptWords = azureAssessment.words;

    const onieMetricsNote = `Chấm phát âm thật bằng Onie (Accuracy ${azureAssessment.accuracyScore}% · Fluency ${azureAssessment.fluencyScore}%${azureAssessment.prosodyScore !== null ? ` · Prosody ${azureAssessment.prosodyScore}%` : ""}).`;

    const result: SpeakingQuestionGradingResult = {
      questionNumber: question.questionNumber,
      overallBand,
      speakingTimeSeconds,
      wordCount,
      pronunciation: {
        accuracyPercent,
        fluencyScore: azureAssessment.fluencyScore,
        prosodyScore: azureAssessment.prosodyScore,
        engine: "azure",
        polishedTranscript,
        actualTranscriptWords,
        maleAudioUrl: null,
        femaleAudioUrl: null,
      },
      summaryMetrics: {
        vocabularyComplexity: aiRes.data.vocabularyComplexity,
        vocabularyRepetition: aiRes.data.vocabularyRepetition,
      },
      criteria: {
        pronunciation: {
          score: pronScore,
          comment: aiRes.data.criteria.pronunciation.comment,
        },
        taskResponse: {
          score: trScore,
          comment: aiRes.data.criteria.taskResponse.comment,
        },
        fluencyCoherence: {
          score: fcScore,
          comment: aiRes.data.criteria.fluencyCoherence.comment,
        },
        lexicalResource: {
          score: lrScore,
          comment: aiRes.data.criteria.lexicalResource.comment,
        },
        grammaticalRangeAccuracy: {
          score: graScore,
          comment: aiRes.data.criteria.grammaticalRangeAccuracy.comment,
        },
      },
      samples: question.samples,
    };

    const [usage, receipt] = await Promise.all([
      checkUsageLimit(user, "speaking_eval", clientKey).catch(err => {
        logError("speaking.usage_refresh_failed", err);
        return null;
      }),
      persistGradedSubmission("speaking", aiRes.mocked, async () => [
        await saveSpeakingSubmission({
          userId: user.id,
          part: partCode,
          promptText: `${test.title} — Q${question.questionNumber}: ${promptText}`.slice(0, 1500),
          durationSec: speakingTimeSeconds,
          evaluation: {
            transcript: actualTranscript,
            overallBand,
            isReferenceScore: true,
            criteria: {
              fluencyCoherence: {
                band: fcScore,
                feedbackVi: result.criteria.fluencyCoherence.comment,
              },
              lexicalResource: {
                band: lrScore,
                feedbackVi: result.criteria.lexicalResource.comment,
              },
              grammaticalRange: {
                band: graScore,
                feedbackVi: result.criteria.grammaticalRangeAccuracy.comment,
              },
              pronunciation: {
                band: pronScore,
                feedbackVi: result.criteria.pronunciation.comment,
                referenceNoteVi: onieMetricsNote,
              },
            },
            strengthsVi: [result.criteria.taskResponse.comment],
            improvementsVi: [result.criteria.lexicalResource.comment],
            improvedAnswer: polishedTranscript,
            testSlug: test.slug,
            pronunciationDetails: {
              engine: "azure" as const,
              accuracyScore: azureAssessment.accuracyScore,
              fluencyScore: azureAssessment.fluencyScore,
              completenessScore: azureAssessment.completenessScore,
              prosodyScore: azureAssessment.prosodyScore,
              words: azureAssessment.words,
            },
          },
        }),
      ]),
    ]);

    return NextResponse.json(
      {
        ok: true,
        result,
        ...receipt,
        usage: await studyUsage(usage, { userId: user.id, reservationId: reservation.reservationId, mocked: aiRes.mocked }),
        mocked: aiRes.mocked,
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    await releaseAiQuotaRecord(reservation.reservationId).catch(error => logError("ai.release_failed", error));
    return buildAiErrorResponse(
      err,
      "Không thể phân tích giọng nói lúc này. Bản ghi âm của bạn vẫn được giữ nguyên."
    );
  }
}
