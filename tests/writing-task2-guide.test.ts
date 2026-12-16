import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/components/exam/annotation-surface", () => ({
  AnnotationSurface: ({ children }: { children: React.ReactNode }) =>
    React.createElement("div", { "data-annotation": "true" }, children),
}));

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn<() => Promise<{ id: string; role: string; isPremium: boolean } | null>>(
    async () => ({
      id: "learner-wt2-1",
      role: "learner",
      isPremium: false,
    })
  ),
}));

vi.mock("@/lib/admin-auth", () => ({ verifySameOrigin: () => true }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: () => mocks.getCurrentUser() }));
vi.mock("@/lib/rate-limit", () => ({
  getRequestClientKey: () => "u:learner-wt2-1",
  checkRateLimit: async () => ({ allowed: true, retryAfterSec: 0 }),
}));
vi.mock("@/lib/writing-catalog", () => ({
  getWritingTestBySlug: async (slug: string) =>
    slug === "cambridge-20-writing-test-1"
      ? {
          slug,
          title: "Cambridge 20 Writing Test 1",
          tasks: [
            { partNumber: 1, promptParagraphs: ["The chart shows..."] },
            {
              partNumber: 2,
              promptParagraphs: [
                "Some people believe that governments should invest heavily in public transport rather than building new roads. To what extent do you agree or disagree?",
              ],
            },
          ],
        }
      : null,
}));

import { GET, POST } from "@/app/api/writing/task2-guide/route";
import { clearAiMemoryCacheForTests } from "@/lib/ai";
import { updateStore } from "@/lib/store";
import {
  writingTask2GuideSchema,
  type WritingTask2Guide,
} from "@/lib/writing-task2-guide";
import { WritingTask2GuideView } from "@/components/writing/WritingTask2GuideView";
import { WRITING_TASK2_SYSTEM_PROMPT } from "../prompts/writingTask2SystemPrompt";

function makeValidGuide(overrides?: Partial<WritingTask2Guide>): WritingTask2Guide {
  const intro =
    "Expanding urban populations have forced municipalities to choose between enlarging road networks and upgrading mass transit. While highway expansion can temporarily ease regional bottlenecks, directing public capital primarily toward rail and bus systems is far more sustainable.";
  const body1 =
    "Building wider roads appears attractive to commuters who rely on private vehicles for flexible door-to-door travel. In outer suburbs where rail stations are sparse, an extra motorway lane initially shaves minutes off peak journeys. Yet transport research consistently demonstrates that additional road capacity induces new car trips, filling freshly paved lanes within a few years. Worse still, tarmac expansion locks cities into higher carbon emissions and sprawling land use that become prohibitively expensive to reverse.";
  const body2 =
    "Channeling that same fiscal budget into high-frequency metro lines and dedicated bus corridors triggers a structural shift in urban mobility. When trains arrive every three minutes at predictable fares, middle-income households abandon second cars without needing punitive fuel taxes. Over time, denser foot traffic around transit hubs revitalises local retail while freeing municipal land from parking lots for parks and affordable housing. Consequently, public transit yields compounding economic and environmental returns that highways cannot match.";
  const conclusion =
    "Ultimately, although new motorways offer fleeting relief to suburban drivers, prioritising integrated mass transit delivers enduring urban efficiency and cleaner air. Cities that redirect infrastructure budgets toward rail and bus networks today will avoid perpetual gridlock in the decades ahead.";

  return {
    question_analysis: {
      question_type: "Opinion (Agree or Disagree)",
      signals_detected: "To what extent do you agree or disagree?",
      strategy_vi:
        "Chọn bố cục Balanced Depth: Thân bài 1 nhượng bộ lợi ích ngắn hạn của mở đường rồi phản biện; Thân bài 2 chứng minh tác động tích cực dài hạn của giao thông công cộng.",
      body_allocation: {
        body_1_role_vi:
          "Thừa nhận nhu cầu đi lại linh hoạt ở ngoại ô nhưng chỉ ra quy luật tắc nghẽn tái diễn khi mở thêm làn xe.",
        body_2_role_vi:
          "Chứng minh đầu tư giao thông công cộng tạo chuyển dịch cấu trúc đô thị và lợi ích kinh tế – môi trường bền vững.",
      },
    },
    introduction: {
      hook_sentence:
        "Expanding urban populations have forced municipalities to choose between enlarging road networks and upgrading mass transit.",
      thesis_statement:
        "While highway expansion can temporarily ease regional bottlenecks, directing public capital primarily toward rail and bus systems is far more sustainable.",
      full_paragraph: intro,
      thesis_formula_vi:
        "Dùng cấu trúc nhượng bộ 'While [mặt nhỏ], [lập trường chính] is far more sustainable' để thể hiện rõ quan điểm ngay Câu 2.",
    },
    body_1: {
      method_used: "Concession → Rebuttal",
      core_idea_vi:
        "Mở rộng đường bộ chỉ giảm ùn tắc nhất thời vì lưu lượng xe cá nhân mới sẽ nhanh chóng lấp đầy làn đường.",
      full_paragraph: body1,
      why_band_8_vi:
        "Mở đầu thừa nhận khách quan lợi ích ở vùng ngoại ô rồi chuyển hướng sắc bằng 'Yet' để bóc tách hiện tượng induced demand, không dùng cấu trúc PEEL máy móc.",
    },
    body_2: {
      method_used: "Cause → Effect → Wider Impact",
      core_idea_vi:
        "Đầu tư mạnh vào metro và xe buýt tần suất cao thay đổi hành vi đi lại và hồi sinh không gian kinh tế đô thị.",
      full_paragraph: body2,
      why_band_8_vi:
        "Đi thẳng từ cơ chế gốc (tần suất 3 phút/chuyến, giá ổn định) → kết quả trực tiếp (hộ gia đình bỏ xe thứ hai) → tác động rộng (tái phát triển thương mại và nhà ở), khác hẳn phương pháp Thân bài 1.",
    },
    conclusion: {
      restatement_sentence:
        "Ultimately, although new motorways offer fleeting relief to suburban drivers, prioritising integrated mass transit delivers enduring urban efficiency and cleaner air.",
      implication_sentence:
        "Cities that redirect infrastructure budgets toward rail and bus networks today will avoid perpetual gridlock in the decades ahead.",
      full_paragraph: conclusion,
      technique_note_vi:
        "Thay từ khóa Mở bài bằng các cụm danh từ tóm tắt ('fleeting relief', 'integrated mass transit', 'enduring urban efficiency').",
    },
    full_essay: [intro, body1, body2, conclusion].join("\n\n"),
    word_count: 280,
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  clearAiMemoryCacheForTests();
  vi.clearAllMocks();
  updateStore((store) => {
    store.writing_task2_guides = {};
    store.ai_usage_logs = store.ai_usage_logs.filter(
      (l) => !l.user_id.includes("learner-wt2-") && !(l.actor_key ?? "").includes("learner-wt2-")
    );
  });
});

describe("IELTS Writing Task 2 Band 8.5 Guide API, Zod Guard, Retry & DB Cache", () => {
  it("stores the complete proprietary System Prompt in prompts/writingTask2SystemPrompt.ts", () => {
    expect(WRITING_TASK2_SYSTEM_PROMPT).toContain("STEP 1: CLASSIFY QUESTION TYPE");
    expect(WRITING_TASK2_SYSTEM_PROMPT).toContain("STEP 2: BODY PARAGRAPH RULES (NO MECHANICAL PEEL)");
    expect(WRITING_TASK2_SYSTEM_PROMPT).toContain("STEP 3: CONCLUSION RULES (EXACTLY 2 SENTENCES)");
    expect(WRITING_TASK2_SYSTEM_PROMPT).toContain("Cause → Effect → Wider Impact");
    expect(WRITING_TASK2_SYSTEM_PROMPT).toContain("Concession → Rebuttal");
    expect(WRITING_TASK2_SYSTEM_PROMPT).toContain("Scenario → Generalisation");
    expect(WRITING_TASK2_SYSTEM_PROMPT).toContain("Problem → Solution → Result");
  });

  it("validates strictly with Zod and rejects duplicate body_1.method_used === body_2.method_used", () => {
    const valid = makeValidGuide();
    expect(writingTask2GuideSchema.safeParse(valid).success).toBe(true);

    // Normalizes ASCII -> into → cleanly
    const asciiArrows = makeValidGuide({
      body_1: { ...valid.body_1, method_used: "Concession -> Rebuttal" as never },
      body_2: { ...valid.body_2, method_used: "Cause -> Effect -> Wider Impact" as never },
    });
    const parsedAscii = writingTask2GuideSchema.safeParse(asciiArrows);
    expect(parsedAscii.success).toBe(true);
    if (parsedAscii.success) {
      expect(parsedAscii.data.body_1.method_used).toBe("Concession → Rebuttal");
      expect(parsedAscii.data.body_2.method_used).toBe("Cause → Effect → Wider Impact");
    }

    // Rejects duplicate methods across body_1 and body_2
    const duplicate = makeValidGuide({
      body_2: { ...valid.body_2, method_used: valid.body_1.method_used },
    });
    const parsedDup = writingTask2GuideSchema.safeParse(duplicate);
    expect(parsedDup.success).toBe(false);
    if (!parsedDup.success) {
      expect(parsedDup.error.issues[0]?.message).toContain("MUST BE DIFFERENT");
    }
  });

  it("calls deepseek-chat with temperature 0.45, auto-retries once on duplicate method, and caches in DB by slug", async () => {
    vi.stubEnv("DEEPSEEK_API_KEY", "sk-test-deepseek-wt2");
    const valid = makeValidGuide();
    const duplicate = makeValidGuide({
      body_2: { ...valid.body_2, method_used: valid.body_1.method_used },
    });

    const fetchMock = vi
      .fn()
      // Attempt 1: duplicate method triggers Zod failure -> auto-retry
      .mockResolvedValueOnce(
        Response.json({
          choices: [{ message: { content: JSON.stringify(duplicate) } }],
          usage: { prompt_tokens: 900, completion_tokens: 700, total_tokens: 1600 },
        })
      )
      // Attempt 2 (retry): returns 2 distinct methods -> succeeds & caches in DB
      .mockResolvedValueOnce(
        Response.json({
          choices: [{ message: { content: JSON.stringify(valid) } }],
          usage: { prompt_tokens: 950, completion_tokens: 720, total_tokens: 1670 },
        })
      );
    vi.stubGlobal("fetch", fetchMock);

    // 1st POST: generates with retry and saves to DB cache
    const res1 = await POST(
      new Request("https://onielts.vn/api/writing/task2-guide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ testSlug: "cambridge-20-writing-test-1" }),
      })
    );
    expect(res1.status).toBe(200);
    const body1 = (await res1.json()) as {
      ok: boolean;
      cached: boolean;
      cacheSlug: string;
      guide: WritingTask2Guide;
    };
    expect(body1.ok).toBe(true);
    expect(body1.cached).toBe(false);
    expect(body1.cacheSlug).toBe("cambridge-20-writing-test-1");
    expect(body1.guide.body_1.method_used).not.toBe(body1.guide.body_2.method_used);

    // Verify exact DeepSeek parameters: deepseek-chat, json_object, temperature 0.45, no thinking
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const req1Body = JSON.parse(String(fetchMock.mock.calls[0][1].body)) as Record<string, unknown>;
    expect(req1Body.model).toBe("deepseek-chat");
    expect(req1Body.temperature).toBe(0.45);
    expect(req1Body.response_format).toEqual({ type: "json_object" });
    expect(req1Body).not.toHaveProperty("thinking");
    expect(req1Body).not.toHaveProperty("reasoning_effort");

    // Verify 2nd attempt included Zod validation feedback about duplicate method
    const req2Body = JSON.parse(String(fetchMock.mock.calls[1][1].body)) as {
      messages: Array<{ role: string; content: string }>;
    };
    expect(req2Body.messages[1].content).toContain("MUST BE DIFFERENT");

    // 2nd POST with same testSlug MUST return DB cache with ZERO DeepSeek calls!
    const res2 = await POST(
      new Request("https://onielts.vn/api/writing/task2-guide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ testSlug: "cambridge-20-writing-test-1" }),
      })
    );
    expect(res2.status).toBe(200);
    const body2 = (await res2.json()) as { ok: boolean; cached: boolean; guide: WritingTask2Guide };
    expect(body2.ok).toBe(true);
    expect(body2.cached).toBe(true);
    expect(body2.guide.full_essay).toBe(valid.full_essay);
    expect(fetchMock).toHaveBeenCalledTimes(2); // Still 2! Zero new calls!

    // GET cache lookup also returns cached guide immediately
    const getRes = await GET(
      new Request("https://onielts.vn/api/writing/task2-guide?slug=cambridge-20-writing-test-1")
    );
    expect(getRes.status).toBe(200);
    const getBody = (await getRes.json()) as { cached: boolean; guide: WritingTask2Guide | null };
    expect(getBody.cached).toBe(true);
    expect(getBody.guide?.body_1.method_used).toBe("Concession → Rebuttal");
  });

  it("stops after max 1 retry (2 total calls) and fails closed (503) if DeepSeek repeats duplicate methods", async () => {
    vi.stubEnv("DEEPSEEK_API_KEY", "sk-test-deepseek-wt2");
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const valid = makeValidGuide();
    const duplicate = makeValidGuide({
      body_2: { ...valid.body_2, method_used: valid.body_1.method_used },
    });

    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        choices: [{ message: { content: JSON.stringify(duplicate) } }],
        usage: { prompt_tokens: 900, completion_tokens: 700, total_tokens: 1600 },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const res = await POST(
      new Request("https://onielts.vn/api/writing/task2-guide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: "Some people think remote work harms collaboration. Discuss both views and give your opinion.",
        }),
      })
    );
    expect(res.status).toBe(503);
    expect(fetchMock).toHaveBeenCalledTimes(2); // 1 initial + max 1 retry
    errSpy.mockRestore();
  });

  it("rejects unauthenticated requests with 401", async () => {
    mocks.getCurrentUser.mockResolvedValueOnce(null);
    const res = await POST(
      new Request("https://onielts.vn/api/writing/task2-guide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ testSlug: "cambridge-20-writing-test-1" }),
      })
    );
    expect(res.status).toBe(401);
  });

  it("renders all structured Writing Task 2 cards including method badges and Band 8.0+ boxes", () => {
    const html = renderToStaticMarkup(
      React.createElement(WritingTask2GuideView, {
        guide: makeValidGuide(),
        cached: true,
        cacheSlug: "cambridge-20-writing-test-1",
      })
    );

    expect(html).toContain("Phân tích dạng đề &amp; Bố cục");
    expect(html).toContain("Đã lưu sẵn");
    expect(html).not.toContain("cache DB");
    expect(html).toContain("Mở bài (Introduction)");
    expect(html).toContain("Chú thích khung tư duy Thesis");
    expect(html).toContain("Thân bài 1 (Body Paragraph 1)");
    expect(html).toContain("Concession → Rebuttal");
    expect(html).toContain("Thân bài 2 (Body Paragraph 2)");
    expect(html).toContain("Cause → Effect → Wider Impact");
    expect(html).toContain("Vì sao đạt Band 8.0+");
    expect(html).toContain("Kết bài 2 bước (Conclusion)");
    expect(html).toContain("Bài mẫu hoàn chỉnh (Band 8.0–8.5)");
  });
});
