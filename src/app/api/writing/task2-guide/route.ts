import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { verifySameOrigin } from "@/lib/admin-auth";
import { getCurrentUser } from "@/lib/auth";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";
import { checkUsageLimit, reserveUsageLimit } from "@/lib/usage-limits";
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
import {
  buildOffTopicRefusalResponse,
  detectOffTopicCodingAbuse,
} from "@/lib/ai-domain-guard";
import {
  getCachedWritingTask2Guide,
  releaseAiQuotaRecord,
  saveCachedWritingTask2Guide,
} from "@/lib/db";
import { getWritingTestBySlug } from "@/lib/writing-catalog";
import { countWords } from "@/lib/writing-diff";
import {
  writingTask2GuideSchema,
  type WritingTask2Guide,
} from "@/lib/writing-task2-guide";
import { WRITING_TASK2_SYSTEM_PROMPT } from "../../../../../prompts/writingTask2SystemPrompt";

export const maxDuration = 60;

const requestSchema = z
  .object({
    testSlug: z.string().trim().min(2).max(160).optional(),
    promptId: z.string().trim().min(2).max(120).optional(),
    prompt: z
      .string()
      .trim()
      .min(10, "Vui lòng nhập đề bài Writing Task 2 cụ thể hơn (tối thiểu 10 ký tự).")
      .max(2000)
      .optional(),
  })
  .refine((data) => Boolean(data.testSlug || data.prompt), {
    message: "Vui lòng cung cấp mã đề (testSlug) hoặc nội dung đề bài Task 2.",
  });

function buildCustomPromptSlug(promptText: string, promptId?: string): string {
  const normalized = promptText.trim().toLowerCase().replace(/\s+/g, " ");
  const hash = crypto.createHash("sha256").update(normalized).digest("hex").slice(0, 16);
  if (promptId) {
    const safeId = promptId
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80);
    if (safeId.length >= 2) {
      return `${safeId}--${hash.slice(0, 8)}`;
    }
  }
  return `custom-${hash}`;
}

function buildMockWritingTask2Guide(promptText: string): WritingTask2Guide {
  const hook =
    "Rapid technological integration in contemporary classrooms has sparked intense debate over whether digital tools strengthen or undermine academic development.";
  const thesis =
    "While excessive screen dependence carries genuine risks to sustained concentration, the advantages of well-governed educational technology clearly outweigh its drawbacks by personalising feedback and widening access to expert instruction.";
  const body1 =
    "Unstructured exposure to digital devices can steadily erode deep reading habits among younger learners. When assignments are completed alongside constant notifications, students fragment their attention across competing stimuli rather than wrestling with complex texts. Over time, this habit weakens working memory and lowers tolerance for sustained analytical effort in timed examinations. Left unchecked, schools risk producing graduates who locate information rapidly yet struggle to evaluate its credibility independently.";
  const body2 =
    "A rural secondary student preparing for university entrance exams without access to private tuition illustrates what targeted digital platforms can achieve. Through adaptive writing diagnostics and instant pronunciation feedback, such learners receive the iterative coaching once reserved for affluent urban households. Scaled across national school systems, well-designed software narrows regional achievement gaps while freeing teachers from routine grading to focus on seminar discussion and mentoring. The resulting productivity gains benefit both individual mobility and long-term workforce readiness.";
  const restatement =
    "Ultimately, although unguided screen habits threaten cognitive stamina, the systemic equity and instructional efficiency delivered by purposeful classroom technology prove far more consequential.";
  const implication =
    "If schools pair digital platforms with clear boundaries on device use, future generations will gain broader educational opportunity without sacrificing independent thought.";
  const intro = `${hook} ${thesis}`;
  const conclusion = `${restatement} ${implication}`;
  const fullEssay = [intro, body1, body2, conclusion].join("\n\n");

  return {
    question_analysis: {
      question_type: "Advantages – Disadvantages (Variant B: Outweigh)",
      signals_detected: promptText.slice(0, 120),
      strategy_vi:
        "Thừa nhận ngắn gọn nhược điểm thực tế ở Thân bài 1 rồi chứng minh lợi ích mang tầm vóc hệ thống và dài hạn vượt trội hơn ở Thân bài 2.",
      body_allocation: {
        body_1_role_vi:
          "Nhượng bộ mặt hạn chế đáng kể nhất: suy giảm khả năng tập trung sâu khi dùng thiết bị thiếu định hướng.",
        body_2_role_vi:
          "Chứng minh bên thắng thế: thu hẹp bất bình đẳng giáo dục và giải phóng thời gian giảng dạy ở quy mô toàn hệ thống.",
      },
    },
    introduction: {
      hook_sentence: hook,
      thesis_statement: thesis,
      full_paragraph: intro,
      thesis_formula_vi:
        "Dùng cấu trúc nhượng bộ 'While [nhược điểm], the advantages clearly outweigh its drawbacks by [2 cơ chế chính]' để chốt lập trường ngay câu 2.",
    },
    body_1: {
      method_used: "Cause → Effect → Wider Impact",
      core_idea_vi:
        "Việc sử dụng thiết bị thiếu kiểm soát làm phân mảnh sự chú ý, lâu dài làm suy yếu năng lực tư duy phản biện độc lập.",
      full_paragraph: body1,
      why_band_8_vi:
        "Đi thẳng từ cơ chế gốc (thông báo làm phân mảnh chú ý) → hệ quả trực tiếp (giảm trí nhớ làm việc) → tác động dài hạn (sinh viên khó thẩm định thông tin), hoàn toàn không dùng công thức PEEL máy móc hay từ nối 'Firstly/For example'.",
    },
    body_2: {
      method_used: "Scenario → Generalisation",
      core_idea_vi:
        "Công nghệ học tập có định hướng mở rộng cơ hội tiếp cận phản hồi cá nhân hóa ở quy mô quốc gia và nâng chất lượng nguồn nhân lực.",
      full_paragraph: body2,
      why_band_8_vi:
        "Mở câu 1 bằng bối cảnh thực tế cụ thể (học sinh vùng nông thôn không có điều kiện học thêm) mà không viết 'For example', sau đó mở rộng lên quy luật hệ thống giáo dục quốc gia — tạo sự đa dạng hoàn toàn so với Thân bài 1.",
    },
    conclusion: {
      restatement_sentence: restatement,
      implication_sentence: implication,
      full_paragraph: conclusion,
      technique_note_vi:
        "Paraphrase Mở bài bằng các cụm danh từ tóm tắt ('unguided screen habits', 'cognitive stamina', 'systemic equity and instructional efficiency') thay vì lặp lại từ khóa gốc.",
    },
    full_essay: fullEssay,
    word_count: countWords(fullEssay),
  };
}

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return buildAuthRequiredResponse(
      "Vui lòng đăng nhập để xem bài hướng dẫn Writing Task 2."
    );
  }

  const { searchParams } = new URL(req.url);
  const rawSlug = (searchParams.get("slug") || searchParams.get("testSlug") || "").trim();
  if (!rawSlug || rawSlug.length > 160) {
    return NextResponse.json(
      { error: "Thiếu mã đề bài (slug) hợp lệ." },
      { status: 400 }
    );
  }

  const cachedRecord = await getCachedWritingTask2Guide(rawSlug);
  return NextResponse.json(
    {
      ok: true,
      cached: Boolean(cachedRecord),
      cacheSlug: cachedRecord?.slug ?? rawSlug.toLowerCase(),
      guide: cachedRecord?.guide ?? null,
    },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Nguồn yêu cầu không hợp lệ." }, { status: 403 });
  }

  const user = await getCurrentUser();
  if (!user) {
    return buildAuthRequiredResponse(
      "Vui lòng đăng nhập để tạo hướng dẫn & bài mẫu Writing Task 2 Band 8.5."
    );
  }

  const clientKey = getRequestClientKey(req, user.id);
  const rate = await checkRateLimit(`writing-task2-guide:${clientKey}`, 15, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Vui lòng chờ ${rate.retryAfterSec} giây trước khi thử tiếp.` },
      { status: 429 }
    );
  }

  let parsedData: z.infer<typeof requestSchema>;
  try {
    const body = await req.json();
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu đề bài không hợp lệ." },
        { status: 400 }
      );
    }
    parsedData = parsed.data;
  } catch {
    return NextResponse.json({ error: "Dữ liệu đề bài không hợp lệ." }, { status: 400 });
  }

  let cacheSlug: string;
  let promptText: string;

  if (parsedData.testSlug) {
    const test = await getWritingTestBySlug(parsedData.testSlug);
    const task2 = test?.tasks.find((t) => t.partNumber === 2);
    if (!test || !task2) {
      return NextResponse.json(
        { error: "Không tìm thấy đề Writing Task 2 tương ứng." },
        { status: 404 }
      );
    }
    cacheSlug = test.slug;
    promptText = task2.promptParagraphs.join("\n").trim();
  } else {
    promptText = parsedData.prompt!.trim();
    if (detectOffTopicCodingAbuse(promptText).blocked) {
      return buildOffTopicRefusalResponse();
    }
    cacheSlug = buildCustomPromptSlug(promptText, parsedData.promptId);
  }

  // 1. Check persistent database cache first — zero DeepSeek API calls & zero quota cost on hit!
  const cachedRecord = await getCachedWritingTask2Guide(cacheSlug);
  if (cachedRecord) {
    return NextResponse.json(
      {
        ok: true,
        guide: cachedRecord.guide,
        cached: true,
        cacheSlug,
        model: cachedRecord.model,
        usage: await checkUsageLimit(user, "generator", clientKey),
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  }

  // 2. Reserve quota before calling DeepSeek (deepseek-chat, non-thinking, temperature 0.45)
  const reservation = await reserveUsageLimit({
    user,
    feature: "generator",
    rawFeatureName: "writing:task2_guide",
    skill: "writing",
    model: getActiveAiModel(),
    fallbackActorId: clientKey,
  });
  if (!reservation.allowed) {
    return buildQuotaDeniedResponse(reservation);
  }

  try {
    const aiRes = await generateStructuredAi({
      feature: "writing:task2_guide",
      skill: "writing",
      userId: user.id,
      reservationId: reservation.reservationId,
      deadlineMs: aiDeadline(maxDuration),
      systemPrompt: WRITING_TASK2_SYSTEM_PROMPT,
      skipJsonSchemaHint: true,
      userPrompt: `IELTS Writing Task 2 Prompt:\n${sanitizeUserDataForPrompt(promptText, 2000)}\n\nGenerate the structured Band 8.0–8.5 breakdown and model essay as strict JSON. Remember: body_1.method_used and body_2.method_used MUST be TWO DIFFERENT methods from the 4 allowed methods.`,
      schema: writingTask2GuideSchema,
      jsonSchemaHint: "",
      temperature: 0.45,
      maxOutputTokens: 3200,
      timeoutMs: 45_000,
      mockFallback: () => buildMockWritingTask2Guide(promptText),
    });

    const normalizedGuide: WritingTask2Guide = {
      ...aiRes.data,
      word_count: countWords(aiRes.data.full_essay) || aiRes.data.word_count,
    };

    if (!aiRes.mocked) {
      await saveCachedWritingTask2Guide({
        slug: cacheSlug,
        promptText,
        guide: normalizedGuide,
        model: aiRes.model,
      }).catch(() => {});
    }

    return NextResponse.json(
      {
        ok: true,
        guide: normalizedGuide,
        cached: false,
        cacheSlug,
        model: aiRes.model,
        mocked: aiRes.mocked,
        usage: await checkUsageLimit(user, "generator", clientKey),
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    await releaseAiQuotaRecord(reservation.reservationId).catch(() => {});
    return buildAiErrorResponse(
      err,
      "Không thể tạo bài hướng dẫn & bài mẫu Writing Task 2 lúc này."
    );
  }
}
