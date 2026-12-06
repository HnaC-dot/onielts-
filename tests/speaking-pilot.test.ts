import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  finalize: vi.fn(),
  release: vi.fn(async () => undefined),
  getCurrentUser: vi.fn<() => Promise<{ id: string; role: string } | null>>(async () => ({
    id: "learner-pilot-1",
    role: "learner",
  })),
}));
vi.mock("@/lib/admin-auth", () => ({ verifySameOrigin: () => true }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: () => mocks.getCurrentUser() }));
vi.mock("@/lib/db", () => ({ finalizeAiQuotaRecord: mocks.finalize, releaseAiQuotaRecord: mocks.release }));
vi.mock("@/lib/ai-route-helpers", () => ({ buildQuotaDeniedResponse: () => new Response(null, { status: 429 }) }));
vi.mock("@/lib/rate-limit", () => ({ getRequestClientKey: () => "test", checkRateLimit: async () => ({ allowed: true }) }));
vi.mock("@/lib/usage-limits", () => ({ reserveUsageLimit: async () => ({ allowed: true, reservationId: "reservation" }) }));
vi.mock("@/lib/speaking-catalog", () => ({
  getSpeakingTestBySlug: async () => ({ parts: [{ questions: [{ questionNumber: 1, partNumber: 1, promptParagraphs: ["Do you enjoy music?"] }] }] }),
}));

import { POST } from "../src/app/api/speaking/pilot-feedback/route";
import { getSpeakingPilotAudioUrl, SPEAKING_PILOT_SLUG } from "../src/lib/speaking-pilot";
import questions from "../src/lib/speaking-cam21-test4-audio.json";
import { existsSync } from "node:fs";

const feedback = { strengthVi: "Có lý do rõ.", improvementVi: "Thêm một ví dụ.", naturalAnswer: "I listen to it every day." };
const transcript = "I like music because it helps me relax.";
function submission(number = 1) {
  const form = new FormData();
  form.set("questionNumber", String(number));
  form.set("audio", new File(["audio fixture"], "test.webm", { type: "audio/webm" }));
  return new Request("https://example.test/api/speaking/pilot-feedback", { method: "POST", body: form });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("Cambridge 21 Speaking Test 4 pilot", () => {
  it("only plays stored audio when the slug and exact question match", () => {
    expect(Object.keys(questions)).toHaveLength(11);
    for (const [number, prompt] of Object.entries(questions)) {
      const url = getSpeakingPilotAudioUrl(SPEAKING_PILOT_SLUG, Number(number), prompt);
      expect(url).toBe(`/audio/speaking/cambridge-21-test-4/q${number}.m4a`);
      expect(existsSync(`public${url}`)).toBe(true);
    }
    expect(getSpeakingPilotAudioUrl("another-test", 1, questions["1"])).toBeUndefined();
    expect(getSpeakingPilotAudioUrl(SPEAKING_PILOT_SLUG, 1, ["Changed prompt"])).toBeUndefined();
  });

  it("sends audio to Whisper and the resulting transcript with the stored prompt to the feedback model", async () => {
    vi.stubEnv("GROQ_API_KEY", "test-only");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({ text: transcript }))
      .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: JSON.stringify(feedback) } }] }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await POST(submission());
    expect(result.status).toBe(200);
    expect(await result.json()).toEqual({ ...feedback, transcript });
    expect(fetchMock.mock.calls[0][0]).toMatch(/groq\.com.*transcriptions/);
    expect(fetchMock.mock.calls[0][1].body.get("model")).toBe("whisper-large-v3-turbo");
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({
      model: "openai/gpt-oss-20b",
      messages: [expect.anything(), { role: "user", content: JSON.stringify({ part: 1, question: ["Do you enjoy music?"], transcript }) }],
    });
    expect(mocks.finalize).toHaveBeenCalledOnce();
    expect(mocks.release).not.toHaveBeenCalled();
  });

  it("rejects unauthenticated requests with 401", async () => {
    vi.stubEnv("GROQ_API_KEY", "test-only");
    mocks.getCurrentUser.mockResolvedValueOnce(null);
    const result = await POST(submission());
    expect(result.status).toBe(401);
  });

  it("reports missing configuration and provider limits without fabricating feedback", async () => {
    vi.stubEnv("GROQ_API_KEY", "");
    expect((await POST(submission())).status).toBe(503);
    vi.stubEnv("GROQ_API_KEY", "test-only");
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 429 }));
    vi.stubGlobal("fetch", fetchMock);
    expect((await POST(submission(99))).status).toBe(404);
    expect((await POST(submission())).status).toBe(429);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(mocks.release).toHaveBeenCalledWith("reservation");
  });
});
