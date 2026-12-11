import { afterEach, describe, expect, it, vi } from "vitest";
import { existsSync } from "node:fs";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  finalize: vi.fn(async () => undefined),
  release: vi.fn(async () => undefined),
  insertUsage: vi.fn(async () => undefined),
  getDailyCost: vi.fn(async () => 0),
  getCurrentUser: vi.fn<() => Promise<{ id: string; role: string } | null>>(async () => ({
    id: "learner-pilot-1",
    role: "learner",
  })),
}));
vi.mock("@/lib/admin-auth", () => ({ verifySameOrigin: () => true }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: () => mocks.getCurrentUser() }));
vi.mock("@/lib/db", () => ({
  finalizeAiQuotaRecord: mocks.finalize,
  releaseAiQuotaRecord: mocks.release,
  insertAiUsageLog: mocks.insertUsage,
  getDailyAiCostUsdSince: mocks.getDailyCost,
}));
vi.mock("@/lib/rate-limit", () => ({
  getRequestClientKey: () => "test",
  checkRateLimit: async () => ({ allowed: true }),
}));
vi.mock("@/lib/usage-limits", () => ({
  reserveUsageLimit: async () => ({ allowed: true, reservationId: "reservation" }),
}));
vi.mock("@/lib/speaking-catalog", () => ({
  getSpeakingTestBySlug: async () => ({
    parts: [
      {
        questions: [
          { questionNumber: 1, partNumber: 1, promptParagraphs: ["Do you enjoy music?"] },
        ],
      },
    ],
  }),
}));

import { POST } from "../src/app/api/speaking/pilot-feedback/route";
import { clearAiMemoryCacheForTests } from "../src/lib/ai";
import { wrapPcmAsWav } from "../src/lib/azure-speech";
import { getSpeakingPilotAudioUrl, SPEAKING_PILOT_SLUG } from "../src/lib/speaking-pilot";
import questions from "../src/lib/speaking-cam21-test4-audio.json";

const feedback = {
  strengthVi: "Có lý do rõ.",
  improvementVi: "Thêm một ví dụ.",
  naturalAnswer: "I listen to it every day.",
};
const transcript = "I like music because it helps me relax.";

function makeSampleWav(): Uint8Array<ArrayBuffer> {
  // 1 second of 16kHz 16-bit mono PCM WAV
  const pcm = Buffer.alloc(16000 * 2);
  const wav = wrapPcmAsWav(pcm, 16000);
  const out = new Uint8Array(new ArrayBuffer(wav.length));
  out.set(wav);
  return out;
}

function submission(number = 1) {
  const form = new FormData();
  form.set("questionNumber", String(number));
  form.set("audio", new File([makeSampleWav()], "test.wav", { type: "audio/wav" }));
  return new Request("https://example.test/api/speaking/pilot-feedback", {
    method: "POST",
    body: form,
  });
}

function makeAzureSuccessResponse() {
  return Response.json({
    RecognitionStatus: "Success",
    NBest: [
      {
        Display: transcript,
        AccuracyScore: 86,
        FluencyScore: 84,
        ProsodyScore: 82,
        CompletenessScore: 100,
        PronScore: 85,
        Words: [
          { Word: "I", AccuracyScore: 92 },
          { Word: "like", AccuracyScore: 88 },
          { Word: "music", AccuracyScore: 84 },
        ],
      },
    ],
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  clearAiMemoryCacheForTests();
  vi.clearAllMocks();
});

describe("Cambridge 21 Speaking Test 4 pilot (Azure Speech + DeepSeek)", () => {
  it("only plays stored audio when the slug and exact question match", () => {
    expect(Object.keys(questions)).toHaveLength(11);
    for (const [number, prompt] of Object.entries(questions)) {
      const url = getSpeakingPilotAudioUrl(SPEAKING_PILOT_SLUG, Number(number), prompt);
      expect(url).toBe(`/audio/speaking/v1/cambridge-21-test-4/q${number}.m4a`);
      expect(existsSync(`public${url}`)).toBe(true);
    }
    expect(getSpeakingPilotAudioUrl("another-test", 1, questions["1"])).toBeUndefined();
    expect(getSpeakingPilotAudioUrl(SPEAKING_PILOT_SLUG, 1, ["Changed prompt"])).toBeUndefined();
  });

  it("transcribes audio via Azure Speech and sends the transcript with the stored prompt to DeepSeek", async () => {
    vi.stubEnv("AZURE_SPEECH_KEY", "test-azure-key");
    vi.stubEnv("AZURE_SPEECH_REGION", "southeastasia");
    vi.stubEnv("DEEPSEEK_API_KEY", "sk-test-deepseek");

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(makeAzureSuccessResponse())
      .mockResolvedValueOnce(
        Response.json({
          choices: [{ message: { content: JSON.stringify(feedback) } }],
          usage: { prompt_tokens: 120, completion_tokens: 60, total_tokens: 180 },
        })
      );
    vi.stubGlobal("fetch", fetchMock);

    const result = await POST(submission());
    expect(result.status).toBe(200);
    expect(await result.json()).toEqual({ ...feedback, transcript });
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/stt\.speech\.microsoft\.com/);
    expect(String(fetchMock.mock.calls[1][0])).toMatch(/api\.deepseek\.com\/chat\/completions/);
    const deepSeekBody = JSON.parse(String(fetchMock.mock.calls[1][1].body)) as {
      model: string;
      messages: Array<{ role: string; content: string }>;
    };
    expect(deepSeekBody.model).toBe("deepseek-chat");
    expect(deepSeekBody.messages[1].content).toContain("Do you enjoy music?");
    expect(deepSeekBody.messages[1].content).toContain(transcript);
    expect(mocks.finalize).toHaveBeenCalledOnce();
    expect(mocks.release).not.toHaveBeenCalled();
  });

  it("rejects unauthenticated requests with 401", async () => {
    vi.stubEnv("AZURE_SPEECH_KEY", "test-azure-key");
    vi.stubEnv("AZURE_SPEECH_REGION", "southeastasia");
    vi.stubEnv("DEEPSEEK_API_KEY", "sk-test-deepseek");
    mocks.getCurrentUser.mockResolvedValueOnce(null);
    const result = await POST(submission());
    expect(result.status).toBe(401);
  });

  it("reports missing configuration and provider errors without fabricating feedback", async () => {
    vi.stubEnv("AZURE_SPEECH_KEY", "");
    vi.stubEnv("DEEPSEEK_API_KEY", "");
    expect((await POST(submission())).status).toBe(503);

    vi.stubEnv("AZURE_SPEECH_KEY", "test-azure-key");
    vi.stubEnv("AZURE_SPEECH_REGION", "southeastasia");
    vi.stubEnv("DEEPSEEK_API_KEY", "sk-test-deepseek");
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(makeAzureSuccessResponse())
      .mockResolvedValue(new Response("Rate limit", { status: 429 }));
    vi.stubGlobal("fetch", fetchMock);

    expect((await POST(submission(99))).status).toBe(404);
    expect((await POST(submission())).status).toBe(503);
    expect(mocks.release).toHaveBeenCalledWith("reservation");
    errSpy.mockRestore();
  });
});
