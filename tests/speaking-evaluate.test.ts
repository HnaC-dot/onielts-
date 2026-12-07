import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next-intl", () => ({ useLocale: () => "vi" }));
vi.mock("@/components/exam/annotation-surface", () => ({
  AnnotationSurface: ({ children }: { children: React.ReactNode }) =>
    React.createElement("div", { "data-annotation": "true" }, children),
}));

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn<() => Promise<{ id: string; role: string; isPremium: boolean } | null>>(
    async () => ({
      id: "learner-spk-eval-1",
      role: "learner",
      isPremium: false,
    })
  ),
}));

vi.mock("@/lib/admin-auth", () => ({ verifySameOrigin: () => true }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: () => mocks.getCurrentUser() }));
vi.mock("@/lib/rate-limit", () => ({
  getRequestClientKey: () => "u:learner-spk-eval-1",
  checkRateLimit: async () => ({ allowed: true, retryAfterSec: 0 }),
}));

import { POST } from "@/app/api/speaking/evaluate/route";
import { clearAiMemoryCacheForTests } from "@/lib/ai";
import { wrapPcmAsWav } from "@/lib/azure-speech";
import { updateStore } from "@/lib/store";
import {
  speakingEvaluateAiSchema,
  type SpeakingEvaluateAiOutput,
} from "@/lib/speaking-evaluate-schema";
import { SpeakingCheckerClient } from "@/components/speaking-checker-client";
import { SPEAKING_EVALUATE_SYSTEM_PROMPT } from "../prompts/speakingEvaluateSystemPrompt";

function makeValidAiOutput(): SpeakingEvaluateAiOutput {
  return {
    overall_band: 6.5,
    criteria: {
      fluency_coherence: {
        band: 6.5,
        comment_vi: "Trả lời trôi chảy ý chính nhưng còn lặp cấu trúc 'I like' khi mở rộng lý do.",
      },
      lexical_resource: {
        band: 6.5,
        comment_vi: "Từ vựng rõ nghĩa, có thể nâng cấp sang cụm tự nhiên hơn như 'unwind' hay 'catch up with'.",
      },
      grammatical_range_accuracy: {
        band: 6.0,
        comment_vi: "Có lỗi chia động từ ở thì hiện tại đơn ('it help me') và câu còn khá ngắn.",
      },
      pronunciation: {
        band: 6.5,
        comment_vi: "Dựa trên Azure (Accuracy 78%, Fluency 82%, Prosody 76%): cần luyện lại từ 'comfortable' (58/100).",
      },
    },
    key_mistakes: [
      {
        original: "it help me relax very much",
        improved: "it really helps me unwind",
        type: "grammar",
        explanation_vi: "Chủ ngữ số ít 'it' cần chia động từ 'helps' và 'unwind' tự nhiên hơn 'relax very much'.",
      },
      {
        original: "comfortable",
        improved: "comfortable /ˈkʌmftəbəl/",
        type: "pronunciation",
        explanation_vi: "Từ này bị Azure chấm 58/100; chú ý đọc gọn 3 âm tiết thay vì 4 âm tiết.",
      },
    ],
    upgraded_answer: {
      target_band: "8.0+",
      full_text:
        "I usually spend my Sunday afternoons hanging out at quiet neighborhood cafés with a couple of close friends. It really helps me unwind after a hectic week, and I love catching up over a good cup of coffee.",
      highlight_phrases: [
        { phrase: "unwind after a hectic week", meaning_vi: "thư giãn sau một tuần bận rộn" },
        { phrase: "catching up over a good cup of coffee", meaning_vi: "trò chuyện hỏi thăm nhau bên tách cà phê" },
      ],
    },
    next_step_tip_vi:
      "Lần nói tới, hãy luyện bật rõ âm cuối /s/ ở động từ ngôi thứ 3 số ít và đọc chậm lại từ 'comfortable' trước khi tăng tốc.",
  };
}

function makeSampleWavBase64(): string {
  const pcm = Buffer.alloc(16000 * 2);
  return wrapPcmAsWav(pcm, 16000).toString("base64");
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  clearAiMemoryCacheForTests();
  vi.clearAllMocks();
  updateStore((store) => {
    store.speaking_submissions = store.speaking_submissions.filter(
      (s) => !s.user_id.includes("learner-spk-eval-")
    );
    store.ai_usage_logs = store.ai_usage_logs.filter(
      (l) => !l.user_id.includes("learner-spk-eval-") && !(l.actor_key ?? "").includes("learner-spk-eval-")
    );
  });
});

describe("Speaking Evaluate API (/api/speaking/evaluate) + Azure Telemetry + DeepSeek", () => {
  it("stores Speaking Evaluate System Prompt in prompts/speakingEvaluateSystemPrompt.ts and validates strictly with Zod", () => {
    expect(SPEAKING_EVALUATE_SYSTEM_PROMPT).toContain("Azure Speech");
    expect(SPEAKING_EVALUATE_SYSTEM_PROMPT).toContain("NEVER invent pronunciation errors");
    expect(SPEAKING_EVALUATE_SYSTEM_PROMPT).toContain("key_mistakes");
    expect(SPEAKING_EVALUATE_SYSTEM_PROMPT).toContain("upgraded_answer");
    expect(SPEAKING_EVALUATE_SYSTEM_PROMPT).toContain("next_step_tip_vi");

    const valid = makeValidAiOutput();
    expect(speakingEvaluateAiSchema.safeParse(valid).success).toBe(true);

    const invalid = { ...valid, next_step_tip_vi: "" };
    expect(speakingEvaluateAiSchema.safeParse(invalid).success).toBe(false);

    // Band 8.0+ allows empty full_text (vocabulary/phrase polish only)
    const band8NoRewrite = {
      ...valid,
      overall_band: 8.0,
      upgraded_answer: { ...valid.upgraded_answer, full_text: "" },
    };
    expect(speakingEvaluateAiSchema.safeParse(band8NoRewrite).success).toBe(true);

    // Below Band 8.0 still requires a real upgraded answer
    const band65NoRewrite = {
      ...valid,
      overall_band: 6.5,
      upgraded_answer: { ...valid.upgraded_answer, full_text: "" },
    };
    expect(speakingEvaluateAiSchema.safeParse(band65NoRewrite).success).toBe(false);
  });

  it("sends Azure transcript + pronunciationAssessment to deepseek-chat (temperature 0.4) and retries once on schema error", async () => {
    vi.stubEnv("AZURE_SPEECH_KEY", "test-azure-key");
    vi.stubEnv("AZURE_SPEECH_REGION", "southeastasia");
    vi.stubEnv("DEEPSEEK_API_KEY", "sk-test-deepseek-spk");

    const azureTranscript =
      "I like going to a comfortable coffee shop on weekends because it help me relax very much.";
    const validAi = makeValidAiOutput();

    const fetchMock = vi
      .fn()
      // 1. Azure Speech Pronunciation Assessment
      .mockResolvedValueOnce(
        Response.json({
          RecognitionStatus: "Success",
          NBest: [
            {
              Display: azureTranscript,
              AccuracyScore: 78,
              FluencyScore: 82,
              CompletenessScore: 98,
              ProsodyScore: 76,
              PronScore: 79,
              Words: [
                { Word: "I", AccuracyScore: 95 },
                { Word: "like", AccuracyScore: 90 },
                {
                  Word: "comfortable",
                  AccuracyScore: 58,
                  ErrorType: "Mispronunciation",
                  Phonemes: [{ Phoneme: "k", AccuracyScore: 90 }, { Phoneme: "ʌ", AccuracyScore: 52 }],
                },
                { Word: "coffee", AccuracyScore: 88 },
              ],
            },
          ],
        })
      )
      // 2. DeepSeek attempt 1: malformed schema -> triggers 1 automatic retry
      .mockResolvedValueOnce(
        Response.json({
          choices: [{ message: { content: JSON.stringify({ overall_band: 6.5 }) } }],
          usage: { prompt_tokens: 400, completion_tokens: 20, total_tokens: 420 },
        })
      )
      // 3. DeepSeek attempt 2 (retry): valid schema
      .mockResolvedValueOnce(
        Response.json({
          choices: [{ message: { content: JSON.stringify(validAi) } }],
          usage: { prompt_tokens: 450, completion_tokens: 340, total_tokens: 790 },
        })
      );
    vi.stubGlobal("fetch", fetchMock);

    const res = await POST(
      new Request("https://onielts.vn/api/speaking/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          part: "part_1",
          promptText: "What do you usually enjoy doing on weekends?",
          durationSec: 25,
          audioBase64: makeSampleWavBase64(),
          audioMimeType: "audio/wav",
        }),
      })
    );

    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      ok: boolean;
      submission: {
        overall_band: number;
        evaluation: {
          transcript: string;
          keyMistakes: Array<{ original: string; improved: string; type: string; explanationVi: string }>;
          upgradedAnswer: {
            targetBand: string;
            fullText: string;
            highlightPhrases: Array<{ phrase: string; meaningVi: string }>;
          };
          nextStepTipVi: string;
          pronunciationDetails?: {
            accuracyScore: number;
            fluencyScore: number;
            completenessScore?: number;
            prosodyScore?: number | null;
          };
        };
      };
    };

    expect(data.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3); // 1 Azure + 2 DeepSeek (1 + 1 retry)
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/stt\.speech\.microsoft\.com/);
    expect(String(fetchMock.mock.calls[1][0])).toMatch(/api\.deepseek\.com\/chat\/completions/);

    const dsReq = JSON.parse(String(fetchMock.mock.calls[1][1].body)) as {
      model: string;
      temperature: number;
      response_format: { type: string };
      messages: Array<{ role: string; content: string }>;
    };
    expect(dsReq.model).toBe("deepseek-chat");
    expect(dsReq.temperature).toBe(0.4);
    expect(dsReq.response_format).toEqual({ type: "json_object" });
    expect(dsReq).not.toHaveProperty("thinking");
    // Verify BOTH transcript and Azure pronunciationAssessment metrics are in the user prompt
    expect(dsReq.messages[1].content).toContain(azureTranscript);
    expect(dsReq.messages[1].content).toContain("pronunciationAssessment");
    expect(dsReq.messages[1].content).toContain('"completenessScore": 98');
    expect(dsReq.messages[1].content).toContain('"word": "comfortable"');

    // Verify mapped response contains all 4 structured UI blocks
    expect(data.submission.evaluation.transcript).toBe(azureTranscript);
    expect(data.submission.evaluation.keyMistakes).toHaveLength(2);
    expect(data.submission.evaluation.upgradedAnswer.targetBand).toBe("8.0+");
    expect(data.submission.evaluation.upgradedAnswer.highlightPhrases).toHaveLength(2);
    expect(data.submission.evaluation.nextStepTipVi).toContain("comfortable");
    expect(data.submission.evaluation.pronunciationDetails?.completenessScore).toBe(98);
  });

  it("renders all 4 required Speaking result blocks in SpeakingCheckerClient", () => {
    const valid = makeValidAiOutput();
    const html = renderToStaticMarkup(
      React.createElement(SpeakingCheckerClient, {
        initialSubmissions: [
          {
            id: "sub-1",
            user_id: "u-1",
            part: "part_1",
            prompt_text: "What do you usually enjoy doing on weekends?",
            audio_duration_sec: 25,
            transcript: "I like going to a comfortable coffee shop on weekends.",
            overall_band: 6.5,
            is_public: false,
            created_at: new Date().toISOString(),
            evaluation: {
              transcript: "I like going to a comfortable coffee shop on weekends.",
              overallBand: 6.5,
              isReferenceScore: true,
              criteria: {
                fluencyCoherence: { band: 6.5, feedbackVi: valid.criteria.fluency_coherence.comment_vi },
                lexicalResource: { band: 6.5, feedbackVi: valid.criteria.lexical_resource.comment_vi },
                grammaticalRange: { band: 6.0, feedbackVi: valid.criteria.grammatical_range_accuracy.comment_vi },
                pronunciation: {
                  band: 6.5,
                  feedbackVi: valid.criteria.pronunciation.comment_vi,
                  referenceNoteVi: "Chấm phát âm thật bằng Azure AI Speech (Accuracy 78% · Fluency 82% · Completeness 98% · Prosody 76%).",
                },
              },
              strengthsVi: [],
              improvementsVi: [],
              improvedAnswer: valid.upgraded_answer.full_text,
              keyMistakes: valid.key_mistakes.map((m) => ({
                original: m.original,
                improved: m.improved,
                type: m.type,
                explanationVi: m.explanation_vi,
              })),
              upgradedAnswer: {
                targetBand: valid.upgraded_answer.target_band,
                fullText: valid.upgraded_answer.full_text,
                highlightPhrases: valid.upgraded_answer.highlight_phrases.map((p) => ({
                  phrase: p.phrase,
                  meaningVi: p.meaning_vi,
                })),
              },
              nextStepTipVi: valid.next_step_tip_vi,
              pronunciationDetails: {
                engine: "azure",
                accuracyScore: 78,
                fluencyScore: 82,
                completenessScore: 98,
                prosodyScore: 76,
                words: [{ word: "comfortable", accuracyScore: 58, ipa: "/kʌmftəbəl/" }],
              },
            },
          },
        ],
        initialUsage: {
          allowed: true,
          used: 1,
          limit: 2,
          remaining: 1,
          period: "monthly",
          isPremium: false,
        },
      })
    );

    expect(html).toContain("Fluency &amp; Coherence (FC)");
    expect(html).toContain("Lexical Resource (LR)");
    expect(html).toContain("Grammatical Range &amp; Accuracy (GRA)");
    expect(html).toContain("Pronunciation (Azure)");
    expect(html).toContain("Danh sách lỗi cần sửa");
    expect(html).toContain("it help me relax very much");
    expect(html).toContain("it really helps me unwind");
    expect(html).toContain("Bài nâng cấp Band 8.0+");
    expect(html).toContain("Cụm từ &amp; Idiom ăn điểm");
    expect(html).toContain("unwind after a hectic week");
    expect(html).toContain("Lời khuyên cải thiện cho lần nói tiếp theo");
  });
});
