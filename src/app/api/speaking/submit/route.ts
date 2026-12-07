import { NextResponse } from "next/server";
import { z } from "zod";
import { verifySameOrigin } from "@/lib/admin-auth";
import { getCurrentUser } from "@/lib/auth";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";
import { checkUsageLimit, reserveUsageLimit } from "@/lib/usage-limits";
import {
  generateStructuredAi,
  getActiveGeminiModel,
  sanitizeUserDataForPrompt,
} from "@/lib/ai";
import {
  buildAiErrorResponse,
  buildAuthRequiredResponse,
  buildQuotaDeniedResponse,
} from "@/lib/ai-route-helpers";
import { calculateCriterionBand } from "@/lib/band-calculator";
import { assessPronunciationWithAzure } from "@/lib/azure-speech";
import { releaseAiQuotaRecord, saveSpeakingSubmission } from "@/lib/db";
import { getSpeakingTestBySlug } from "@/lib/speaking-catalog";
import { countWords } from "@/lib/writing-diff";
import type {
  SpeakingQuestionGradingResult,
  WordPronunciationToken,
} from "@/lib/speaking.types";

export const maxDuration = 60;

// Keep raw multipart payload well within Vercel Serverless 4.5MB limit
const MAX_SPEAKING_AUDIO_BYTES = 3_500_000;

const MIME_TO_GEMINI: Record<string, string> = {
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

const EXT_TO_GEMINI: Record<string, string> = {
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
  comment: z.string().min(10),
});

const flaggedWordSchema = z.object({
  word: z.string().min(1).max(60),
  ipa: z.string().max(80).optional(),
  accuracyScore: z.number().min(0).max(100),
  errorType: z
    .enum(["none", "mispronunciation", "omission", "insertion"])
    .optional()
    .default("mispronunciation"),
  feedback: z.string().max(260),
});

const speakingSubmitAiSchema = z.object({
  hasClearSpeech: z.boolean(),
  actualTranscript: z.string().max(6000),
  polishedTranscript: z.string().max(6000),
  accuracyPercent: z.number().min(0).max(100),
  vocabularyComplexity: z.string().min(2).max(60),
  vocabularyRepetition: z.enum(["Low", "Moderate", "High"]),
  flaggedWords: z.array(flaggedWordSchema).max(20).optional().default([]),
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

function resolveGeminiAudioMime(file: File): string | null {
  const mimeBase = file.type.split(";")[0]?.trim().toLowerCase() ?? "";
  if (mimeBase && MIME_TO_GEMINI[mimeBase]) {
    return MIME_TO_GEMINI[mimeBase];
  }
  const ext = file.name?.split(".").pop()?.trim().toLowerCase() ?? "";
  if (ext && EXT_TO_GEMINI[ext]) {
    return EXT_TO_GEMINI[ext];
  }
  return null;
}

function buildTranscriptWordTokens(
  actualTranscript: string,
  accuracyPercent: number,
  flaggedWords: z.infer<typeof flaggedWordSchema>[]
): WordPronunciationToken[] {
  const flaggedByWord = new Map<string, z.infer<typeof flaggedWordSchema>>();
  for (const item of flaggedWords) {
    const key = item.word.toLowerCase().replace(/[^a-z']/g, "");
    if (key && !flaggedByWord.has(key)) {
      flaggedByWord.set(key, item);
    }
  }

  const baseScore = Math.min(96, Math.max(80, Math.round(accuracyPercent + 6)));
  const words = actualTranscript.trim().split(/\s+/).filter(Boolean);

  return words.map((rawWord) => {
    const clean = rawWord.toLowerCase().replace(/[^a-z']/g, "");
    const flagged = clean ? flaggedByWord.get(clean) : undefined;
    if (flagged) {
      return {
        word: rawWord,
        accuracyScore: Math.min(100, Math.max(0, Math.round(flagged.accuracyScore))),
        ipa: flagged.ipa || undefined,
        errorType: flagged.errorType ?? "mispronunciation",
        feedback: flagged.feedback,
      };
    }
    return {
      word: rawWord,
      accuracyScore: baseScore,
      errorType: "none",
      feedback: "Phát âm rõ ràng và dễ hiểu trong câu trả lời của bạn.",
    };
  });
}

export async function POST(req: Request) {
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
    return buildAuthRequiredResponse("Vui lòng đăng nhập để nộp bản ghi và chấm Speaking AI.");
  }

  const clientKey = getRequestClientKey(req, user.id);
  const rate = await checkRateLimit(`speaking-cbt-submit:${clientKey}`, 10, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Vui lòng chờ ${rate.retryAfterSec} giây trước khi nộp câu tiếp theo.` },
      { status: 429 }
    );
  }

  const form = await req.formData().catch(() => null);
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

  const geminiMime = resolveGeminiAudioMime(audioFile);
  if (!geminiMime) {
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
    model: getActiveGeminiModel(),
    fallbackActorId: clientKey,
  });
  if (!reservation.allowed) {
    return buildQuotaDeniedResponse(reservation);
  }

  try {
    const audioBuffer = Buffer.from(await audioFile.arrayBuffer());
    const audioBase64 = audioBuffer.toString("base64");
    const partCode: "part_1" | "part_2" | "part_3" =
      question.partNumber === 1 ? "part_1" : question.partNumber === 2 ? "part_2" : "part_3";
    const promptText = question.promptParagraphs.join("\n");

    // Run real acoustic Pronunciation Assessment via Azure AI Speech when WAV PCM is provided
    const azureAssessment =
      geminiMime === "audio/wav" ? await assessPronunciationWithAzure(audioBuffer) : null;

    const azureTelemetry = azureAssessment
      ? `\n\nReal Azure AI Speech Pronunciation Assessment (GROUND TRUTH acoustic data):\n- Verified Transcript: ${sanitizeUserDataForPrompt(azureAssessment.transcript, 5000)}\n- Accuracy: ${azureAssessment.accuracyScore}/100 | Fluency: ${azureAssessment.fluencyScore}/100${azureAssessment.prosodyScore !== null ? ` | Prosody: ${azureAssessment.prosodyScore}/100` : ""} | Calibrated Pronunciation Band: ${azureAssessment.pronunciationBand.toFixed(1)}\n- Weakest words & IPA: ${azureAssessment.weakSummary.length > 0 ? azureAssessment.weakSummary.join("; ") : "None flagged (all >= 75/100)"}`
      : "";

    const aiRes = await generateStructuredAi({
      feature: "speaking:cbt_submit",
      skill: "speaking",
      userId: user.id,
      reservationId: reservation.reservationId,
      maxOutputTokens: 3072,
      inlineMedia: {
        mimeType: geminiMime,
        base64Data: audioBase64,
      },
      systemPrompt: `You are a certified IELTS Speaking Examiner evaluating a Vietnamese learner's authentic recorded audio answer (${partCode}).
Listen carefully to the attached audio and follow these strict rules:
1. Transcribe verbatim what the learner actually spoke in actualTranscript${azureAssessment ? " (prefer the verified Azure transcript provided unless obviously garbled)" : ""}. If the audio is silent, noise-only, or contains fewer than 3 intelligible English words, set hasClearSpeech to false and leave actualTranscript empty — NEVER fabricate a transcript.
2. Write polishedTranscript: a cleaner, grammatically accurate, natural spoken version retaining the learner's own ideas and facts.
3. Score 5 criteria strictly in 0.5 increments (0.0 to 9.0): pronunciation${azureAssessment ? " (base your Vietnamese pronunciation comment directly on the real Azure Speech Accuracy/Fluency/Prosody metrics and weakest words provided)" : ' (note clearly in Vietnamese comment that Pronunciation is an AI reference estimate — "điểm tham khảo")'}, taskResponse, fluencyCoherence, lexicalResource, grammaticalRangeAccuracy. Ground every Vietnamese comment in concrete evidence from the learner's actual speech.
4. Estimate pronunciation accuracyPercent (0-100) and return up to 10 flaggedWords actually spoken by the learner that had noticeable pronunciation, stress, or final-consonant issues (include exact word from actualTranscript, IPA, accuracyScore 0-79, errorType, and concise Vietnamese mouth/pronunciation tip).`,
      userPrompt: `IELTS Speaking Part ${question.partNumber} (Question ${question.questionNumber}, duration ${speakingTimeSeconds}s)\nQuestion Prompt:\n${sanitizeUserDataForPrompt(promptText, 1500)}${azureTelemetry}`,
      schema: speakingSubmitAiSchema,
      jsonSchemaHint: `{
  "hasClearSpeech": true,
  "actualTranscript": "string (verbatim English transcript from audio)",
  "polishedTranscript": "string (natural polished version keeping learner's ideas)",
  "accuracyPercent": number,
  "vocabularyComplexity": "B1 - Intermediate" | "B2 - Upper Intermediate" | "C1 - Advanced" | "C2 - Proficient",
  "vocabularyRepetition": "Low" | "Moderate" | "High",
  "flaggedWords": [{ "word": "string", "ipa": "/.../", "accuracyScore": number, "errorType": "mispronunciation" | "omission" | "insertion", "feedback": "Vietnamese tip" }],
  "criteria": {
    "pronunciation": { "score": number, "comment": "Vietnamese (nêu rõ điểm tham khảo AI)" },
    "taskResponse": { "score": number, "comment": "Vietnamese" },
    "fluencyCoherence": { "score": number, "comment": "Vietnamese" },
    "lexicalResource": { "score": number, "comment": "Vietnamese" },
    "grammaticalRangeAccuracy": { "score": number, "comment": "Vietnamese" }
  }
}`,
      mockFallback: () => ({
        hasClearSpeech: true,
        actualTranscript:
          "I think this topic is quite interesting for me because it relates to my daily routine and helps me relax after work.",
        polishedTranscript:
          "I find this topic genuinely interesting because it connects closely to my daily routine and helps me unwind after a busy day.",
        accuracyPercent: 78,
        vocabularyComplexity: "B2 - Upper Intermediate",
        vocabularyRepetition: "Moderate" as const,
        flaggedWords: [],
        criteria: {
          pronunciation: {
            score: 6.5,
            comment: "Điểm tham khảo ước lượng từ AI: phát âm tương đối rõ ràng, chú ý âm cuối và trọng âm câu.",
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

    const actualTranscript = (
      azureAssessment?.transcript || aiRes.data.actualTranscript
    ).trim();
    const wordCount = countWords(actualTranscript);
    if ((!aiRes.data.hasClearSpeech && !azureAssessment) || wordCount < 3) {
      await releaseAiQuotaRecord(reservation.reservationId).catch(() => {});
      return NextResponse.json(
        {
          error:
            "Chưa nghe rõ lời nói tiếng Anh trong bản ghi. Hãy kiểm tra micro, nói to rõ hơn rồi thu lại nhé (không bị trừ lượt AI).",
          quotaDeducted: false,
        },
        { status: 422, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const pronScore = azureAssessment
      ? azureAssessment.pronunciationBand
      : roundHalfBand(aiRes.data.criteria.pronunciation.score);
    const trScore = roundHalfBand(aiRes.data.criteria.taskResponse.score);
    const fcScore = roundHalfBand(aiRes.data.criteria.fluencyCoherence.score);
    const lrScore = roundHalfBand(aiRes.data.criteria.lexicalResource.score);
    const graScore = roundHalfBand(aiRes.data.criteria.grammaticalRangeAccuracy.score);
    // Official IELTS Speaking Band averages FC, LR, GRA, Pronunciation
    const overallBand = calculateCriterionBand(fcScore, lrScore, graScore, pronScore).band;
    const accuracyPercent = azureAssessment
      ? azureAssessment.accuracyScore
      : Math.min(100, Math.max(0, Math.round(aiRes.data.accuracyPercent)));
    const polishedTranscript = aiRes.data.polishedTranscript.trim() || actualTranscript;

    const actualTranscriptWords = azureAssessment
      ? azureAssessment.words
      : buildTranscriptWordTokens(
          actualTranscript,
          accuracyPercent,
          aiRes.data.flaggedWords
        );

    const azureMetricsNote = azureAssessment
      ? `Chấm phát âm thật bằng Azure AI Speech (Accuracy ${azureAssessment.accuracyScore}% · Fluency ${azureAssessment.fluencyScore}%${azureAssessment.prosodyScore !== null ? ` · Prosody ${azureAssessment.prosodyScore}%` : ""}).`
      : "Điểm Phát âm là điểm tham khảo ước lượng từ AI, không thay thế giám khảo IELTS chính thức.";

    const result: SpeakingQuestionGradingResult = {
      questionNumber: question.questionNumber,
      overallBand,
      speakingTimeSeconds,
      wordCount,
      pronunciation: {
        accuracyPercent,
        fluencyScore: azureAssessment?.fluencyScore,
        prosodyScore: azureAssessment?.prosodyScore,
        engine: azureAssessment ? "azure" : "gemini",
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

    if (!aiRes.mocked) {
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
              referenceNoteVi: azureMetricsNote,
            },
          },
          strengthsVi: [result.criteria.taskResponse.comment],
          improvementsVi: [result.criteria.lexicalResource.comment],
          improvedAnswer: polishedTranscript,
          ...(azureAssessment
            ? {
                pronunciationDetails: {
                  engine: "azure" as const,
                  accuracyScore: azureAssessment.accuracyScore,
                  fluencyScore: azureAssessment.fluencyScore,
                  prosodyScore: azureAssessment.prosodyScore,
                  words: azureAssessment.words,
                },
              }
            : {}),
        },
      }).catch(() => {});
    }

    return NextResponse.json(
      {
        ok: true,
        result,
        usage: await checkUsageLimit(user, "speaking_eval", clientKey),
        mocked: aiRes.mocked,
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    await releaseAiQuotaRecord(reservation.reservationId).catch(() => {});
    return buildAiErrorResponse(
      err,
      "Không thể phân tích giọng nói lúc này. Bản ghi âm của bạn vẫn được giữ nguyên."
    );
  }
}
