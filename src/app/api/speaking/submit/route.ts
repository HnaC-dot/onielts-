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
import {
  findSpeakingSubmissionBySubmissionId,
  releaseAiQuotaRecord,
  saveSpeakingSubmission,
} from "@/lib/db";
import { runIdempotentAiSubmit } from "@/lib/ai-submit-idempotency";
import { getSpeakingTestBySlug } from "@/lib/speaking-catalog";
import { countWords } from "@/lib/writing-diff";
import type { SpeakingQuestionGradingResult, SpeakingQuestion } from "@/lib/speaking.types";
import type { SpeakingSubmission } from "@/lib/types";

export const maxDuration = 60;

// Fits full 120s 16 kHz mono PCM WAV (3,840,044 bytes) while keeping MAX + 64 KB = 4,000,000 bytes (POST-030)
const MAX_SPEAKING_AUDIO_BYTES = 3_936_000;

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
  strengthsVi: z.array(z.string().trim().min(4).max(260)).min(1).max(3).optional(),
  improvementsVi: z.array(z.string().trim().min(4).max(260)).min(1).max(3).optional(),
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

function reconstructSpeakingResultFromSaved(
  saved: SpeakingSubmission,
  question: SpeakingQuestion
): SpeakingQuestionGradingResult {
  const ev = saved.evaluation;
  const wordCount = countWords(saved.transcript);
  return {
    questionNumber: question.questionNumber,
    overallBand: roundHalfBand(saved.overall_band),
    speakingTimeSeconds: saved.audio_duration_sec,
    wordCount,
    pronunciation: {
      accuracyPercent: ev.pronunciationDetails?.accuracyScore ?? 0,
      fluencyScore: ev.pronunciationDetails?.fluencyScore ?? 0,
      prosodyScore: ev.pronunciationDetails?.prosodyScore ?? null,
      engine: ev.pronunciationDetails?.engine ?? "azure",
      polishedTranscript: ev.improvedAnswer || saved.transcript,
      actualTranscriptWords: (ev.pronunciationDetails?.words ?? []).map((w) => ({
        word: w.word,
        status:
          w.accuracyScore >= 80 && (!w.errorType || w.errorType === "none")
            ? "correct"
            : w.accuracyScore >= 60
            ? "partial"
            : "mispronounced",
        accuracyScore: w.accuracyScore,
        ipa: w.ipa,
        feedback: w.feedback,
      })),
      maleAudioUrl: null,
      femaleAudioUrl: null,
    },
    summaryMetrics: {
      vocabularyComplexity: saved.overall_band >= 6.5 ? "B2 - Upper Intermediate" : "B1 - Intermediate",
      vocabularyRepetition: "Moderate",
    },
    criteria: {
      pronunciation: {
        score: ev.criteria.pronunciation.band,
        comment: ev.criteria.pronunciation.feedbackVi,
      },
      taskResponse: {
        score: ev.criteria.fluencyCoherence.band,
        comment: ev.strengthsVi?.[0] || ev.criteria.fluencyCoherence.feedbackVi,
      },
      fluencyCoherence: {
        score: ev.criteria.fluencyCoherence.band,
        comment: ev.criteria.fluencyCoherence.feedbackVi,
      },
      lexicalResource: {
        score: ev.criteria.lexicalResource.band,
        comment: ev.criteria.lexicalResource.feedbackVi,
      },
      grammaticalRangeAccuracy: {
        score: ev.criteria.grammaticalRange.band,
        comment: ev.criteria.grammaticalRange.feedbackVi,
      },
    },
    samples: question.samples,
  };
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
  const rawSubmissionId = String(form?.get("submissionId") ?? "").trim();
  const submissionId =
    rawSubmissionId.length >= 8 && rawSubmissionId.length <= 120 ? rawSubmissionId : null;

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

  const { outcome } = await runIdempotentAiSubmit(
    "speaking",
    user.id,
    submissionId,
    async () => {
      if (submissionId) {
        const existing = await findSpeakingSubmissionBySubmissionId(user.id, submissionId);
        if (existing) {
          const result = reconstructSpeakingResultFromSaved(existing, question);
          const usage = await checkUsageLimit(user, "speaking_eval", clientKey).catch(() => null);
          return {
            status: 200,
            body: {
              ok: true,
              result,
              persisted: true,
              submissionId: existing.id,
              idempotent: true,
              quotaDeducted: false,
              usage: await studyUsage(usage, { userId: user.id, reservationId: null, mocked: false }),
              mocked: false,
            },
          };
        }
      }

      const reservation = await reserveUsageLimit({
        user,
        feature: "speaking_eval",
        rawFeatureName: "speaking:cbt_submit",
        skill: "speaking",
        model: getActiveAiModel(),
        fallbackActorId: clientKey,
      });
      if (!reservation.allowed) {
        const deniedRes = await buildQuotaDeniedResponse(reservation);
        return {
          status: deniedRes.status,
          body: (await deniedRes.json()) as Record<string, unknown>,
        };
      }

      try {
        if (!isAzureSpeechConfigured()) {
          await releaseAiQuotaRecord(reservation.reservationId).catch(error => logError("ai.release_failed", error));
          return {
            status: 503,
            body: {
              error:
                "Dịch vụ chấm phát âm Onie tạm thời chưa sẵn sàng. Vui lòng thử lại sau — lượt sử dụng của bạn không bị trừ.",
              quotaDeducted: false,
            },
          };
        }

        if (audioMime !== "audio/wav") {
          await releaseAiQuotaRecord(reservation.reservationId).catch(error => logError("ai.release_failed", error));
          return {
            status: 415,
            body: {
              error:
                "Không thể giải mã tệp âm thanh sang chuẩn PCM WAV để chấm phát âm. Vui lòng thu âm trực tiếp hoặc tải tệp WAV/MP3/M4A hợp lệ (không bị trừ lượt dùng Onie).",
              quotaDeducted: false,
            },
          };
        }

        const audioBuffer = Buffer.from(await audioFile.arrayBuffer());
        const partCode: "part_1" | "part_2" | "part_3" =
          question.partNumber === 1 ? "part_1" : question.partNumber === 2 ? "part_2" : "part_3";
        const promptText = question.promptParagraphs.join("\n");

        // Transcribe (Groq Whisper Pass-1 when configured) and run real acoustic Pronunciation Assessment via Azure AI Speech
        const remainingMs = deadlineMs - Date.now();
        if (remainingMs <= 0) throw aiDeadlineError();
        const signal = AbortSignal.timeout(remainingMs);
        const azureAssessment = await assessPronunciationWithAzure(
          audioBuffer,
          { questionPrompt: promptText },
          signal
        );
        if (signal.aborted || Date.now() >= deadlineMs) throw aiDeadlineError();
        if (!azureAssessment || countWords(azureAssessment.transcript) < 3) {
          await releaseAiQuotaRecord(reservation.reservationId).catch(error => logError("ai.release_failed", error));
          return {
            status: 422,
            body: {
              error:
                "Chưa nghe rõ lời nói tiếng Anh trong bản ghi. Hãy kiểm tra micro, nói to rõ hơn rồi thu lại nhé (không bị trừ lượt dùng Onie).",
              quotaDeducted: false,
            },
          };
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
1. Account for Vietnamese-accented speech-recognition noise: if a short phrase in the raw transcript is phonetically close to an obvious topic word but makes no literal sense (e.g. "scam Twitter card" / "queen R code" / "ocra" for "scan a QR code" on a shopping/payment question, or "red person" for "bread person" on a bread question), treat it as an articulation/pronunciation clarity issue (missing final consonants /n/, /s/, /d/ or consonant clusters) rather than claiming the learner intentionally chose absurd unrelated vocabulary.
2. Write \`polishedTranscript\`: reconstruct the learner's intended ideas into a cleaner, grammatically accurate, natural spoken version of similar length (NEVER keep nonsensical speech-recognition artifacts in \`polishedTranscript\`).
3. Score 5 criteria strictly in 0.5 increments (0.0 to 9.0). IMPORTANT: The learner's acoustic Pronunciation band is ALREADY LOCKED at ${azureAssessment.pronunciationBand.toFixed(1)} by Onie acoustic grading — you MUST set \`criteria.pronunciation.score\` to ${azureAssessment.pronunciationBand.toFixed(1)} and write \`criteria.pronunciation.comment\` consistent with Band ${azureAssessment.pronunciationBand.toFixed(1)} and the Onie Accuracy/Prosody/weakest words telemetry (mentioning unclear consonants/endings if words were misheard).
4. Provide 1–2 concrete Vietnamese items in \`strengthsVi\` (what the learner did well) and 1–2 actionable Vietnamese items in \`improvementsVi\` (what to improve next).
5. Keep EVERY Vietnamese \`comment\` strictly to 1–2 concise sentences (max ~30 words) grounded in concrete words/errors from the learner's speech. Do NOT pad or repeat ideas. NEVER mention third-party vendor names — refer to the scoring system only as "Onie".`,
      userPrompt: `IELTS Speaking Part ${question.partNumber} (Question ${question.questionNumber}, duration ${speakingTimeSeconds}s)\nQuestion Prompt:\n${sanitizeUserDataForPrompt(promptText, 1200)}${speechTelemetry}`,
      schema: speakingSubmitAiSchema,
      jsonSchemaHint: `{
  "polishedTranscript": "string (natural polished spoken version keeping learner's ideas)",
  "vocabularyComplexity": "B1 - Intermediate" | "B2 - Upper Intermediate" | "C1 - Advanced" | "C2 - Proficient",
  "vocabularyRepetition": "Low" | "Moderate" | "High",
  "strengthsVi": ["1-2 concise Vietnamese strengths grounded in this answer"],
  "improvementsVi": ["1-2 concise Vietnamese actionable improvements"],
  "criteria": {
    "pronunciation": { "score": ${azureAssessment.pronunciationBand.toFixed(1)}, "comment": "1-2 concise Vietnamese sentences consistent with Band ${azureAssessment.pronunciationBand.toFixed(1)} (<=30 words, tuyệt đối không nêu tên hãng thứ ba)" },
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
        strengthsVi: ["Trả lời đúng trọng tâm câu hỏi và giữ mạch nói ổn định."],
        improvementsVi: ["Mở rộng thêm ví dụ cụ thể và chú ý âm cuối của các từ được đánh dấu."],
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
          submissionId,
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
            strengthsVi:
              aiRes.data.strengthsVi && aiRes.data.strengthsVi.length > 0
                ? aiRes.data.strengthsVi
                : [result.criteria.fluencyCoherence.comment],
            improvementsVi:
              aiRes.data.improvementsVi && aiRes.data.improvementsVi.length > 0
                ? aiRes.data.improvementsVi
                : [result.criteria.pronunciation.comment],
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

        return {
          status: 200,
          body: {
            ok: true,
            result,
            ...receipt,
            usage: await studyUsage(usage, { userId: user.id, reservationId: reservation.reservationId, mocked: aiRes.mocked }),
            mocked: aiRes.mocked,
          },
        };
      } catch (err) {
        await releaseAiQuotaRecord(reservation.reservationId).catch(error => logError("ai.release_failed", error));
        const errRes = buildAiErrorResponse(
          err,
          "Không thể phân tích giọng nói lúc này. Bản ghi âm của bạn vẫn được giữ nguyên."
        );
        return {
          status: errRes.status,
          body: (await errRes.json()) as Record<string, unknown>,
        };
      }
    }
  );

  return NextResponse.json(outcome.body, {
    status: outcome.status,
    headers: { "Cache-Control": "private, no-store" },
  });
}
