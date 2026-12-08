import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(async () => ({
    id: "learner-guard-1",
    role: "learner",
    isPremium: false,
  })),
}));

vi.mock("@/lib/admin-auth", () => ({ verifySameOrigin: () => true }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: () => mocks.getCurrentUser() }));
vi.mock("@/lib/rate-limit", () => ({
  getRequestClientKey: () => "u:learner-guard-1",
  checkRateLimit: async () => ({ allowed: true, retryAfterSec: 0 }),
}));

import { POST as mentorChatPost } from "@/app/api/mentor/chat/route";
import {
  detectOffTopicCodingAbuse,
  OFF_TOPIC_CODING_ERROR_VI,
} from "@/lib/ai-domain-guard";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("Onie IELTS-Only Domain Lock & Anti-Coding-Abuse Guard", () => {
  it("blocks coding prompts and pasted source code with zero LLM spend", () => {
    const blockedSamples = [
      "Viết giúp mình đoạn code Python sắp xếp mảng tăng dần",
      "Fix bug giúp mình lỗi React component này",
      "Write a JavaScript function to sort an array",
      "def solve(nums):\n    return sorted(nums)",
      "const fetchData = async () => { console.log('hi'); }",
      "SELECT * FROM users WHERE role = 'admin'",
      "```python\nprint('hello')\n```",
      "Giải bài tập toán tích phân này giúp mình với",
    ];

    for (const sample of blockedSamples) {
      expect(detectOffTopicCodingAbuse(sample).blocked, sample).toBe(true);
    }
  });

  it("allows legitimate IELTS prompts and essays about technology, AI, and programming education", () => {
    const allowedSamples = [
      "Artificial intelligence is increasingly used in classrooms and universities. Do the benefits outweigh the drawbacks?",
      "Some people think children should learn computer programming at primary school. To what extent do you agree or disagree?",
      "Mình đang ở Band 5.5, muốn luyện IELTS lên 7.0 trong 3 tháng, đặc biệt yếu Speaking và Writing.",
      "In my opinion, software engineers play a pivotal role in modernizing public services and urban infrastructure.",
      "Can you paraphrase this sentence about technology improving workplace productivity?",
    ];

    for (const sample of allowedSamples) {
      expect(detectOffTopicCodingAbuse(sample).blocked, sample).toBe(false);
    }
  });

  it("rejects coding requests in POST /api/mentor/chat with HTTP 400 and ZERO DeepSeek fetch calls", async () => {
    vi.stubEnv("DEEPSEEK_API_KEY", "sk-test-guard");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const res = await mentorChatPost(
      new Request("https://onielts.vn/api/mentor/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: "Viết giúp mình code Python crawling dữ liệu web",
          history: [],
        }),
      })
    );

    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string; offTopicBlocked: boolean };
    expect(body.offTopicBlocked).toBe(true);
    expect(body.error).toBe(OFF_TOPIC_CODING_ERROR_VI);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("enforces global STRICT DOMAIN LOCK inside src/lib/ai.ts", () => {
    const aiSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/lib/ai.ts"),
      "utf-8"
    );
    expect(aiSource).toContain("STRICT DOMAIN LOCK");
    expect(aiSource).toContain("NEVER output source code");
  });
});
