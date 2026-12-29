import { NextResponse } from "next/server";
import { z } from "zod";
import { verifySameOrigin } from "@/lib/admin-auth";
import { getCurrentUser } from "@/lib/auth";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";
import { reserveUsageLimit } from "@/lib/usage-limits";
import { getGeneralAiTool } from "@/lib/ai-tools-config";
import {
  aiDeadline,
  buildGeneralToolMock,
  generateStructuredAi,
  generalToolOutputSchema,
  getActiveGeminiModel,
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
import { releaseAiQuotaRecord } from "@/lib/db";

export const maxDuration = 60;

const requestSchema = z.object({
  input: z.string().trim().min(3, "Vui lòng nhập ít nhất 3 ký tự.").max(5000),
  options: z
    .record(z.string().max(40), z.string().max(80))
    .refine((obj) => Object.keys(obj).length <= 10, "Quá nhiều tùy chọn.")
    .optional()
    .default({}),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Nguồn yêu cầu không hợp lệ." }, { status: 403 });
  }
  const { slug } = await context.params;
  const tool = getGeneralAiTool(slug);
  if (!tool) {
    return NextResponse.json({ error: "Không tìm thấy công cụ Onie." }, { status: 404 });
  }

  const user = await getCurrentUser();
  if (!user) {
    return buildAuthRequiredResponse("Vui lòng đăng nhập để sử dụng công cụ Onie này.");
  }
  const clientKey = getRequestClientKey(req, user.id);
  const rate = await checkRateLimit(`tool-ai:${clientKey}`, 20, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: `Bạn thao tác quá nhanh. Vui lòng thử lại sau ${rate.retryAfterSec} giây.`,
      },
      { status: 429 }
    );
  }

  let parsedData: z.infer<typeof requestSchema>;
  try {
    const body = await req.json();
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu đầu vào không hợp lệ." },
        { status: 400 }
      );
    }
    if (parsed.data.input.length > tool.maxChars) {
      return NextResponse.json(
        { error: `Văn bản vượt quá giới hạn ${tool.maxChars} ký tự.` },
        { status: 400 }
      );
    }
    parsedData = parsed.data;
  } catch {
    return NextResponse.json({ error: "Dữ liệu đầu vào không hợp lệ." }, { status: 400 });
  }

  if (detectOffTopicCodingAbuse(parsedData.input).blocked) {
    return buildOffTopicRefusalResponse();
  }

  const reservation = await reserveUsageLimit({
    user,
    feature: "general_tool",
    rawFeatureName: `tool:${tool.slug}`,
    skill: "general_tool",
    model: getActiveGeminiModel(),
    fallbackActorId: clientKey,
  });
  if (!reservation.allowed) {
    return buildQuotaDeniedResponse(reservation);
  }

  try {
    const safeInput = sanitizeUserDataForPrompt(parsedData.input, tool.maxChars);
    // Strict allowlist against configured tool options to prevent token amplification / prompt injection
    const allowedOptions: Record<string, string> = {};
    for (const optDef of tool.options) {
      const requested = parsedData.options[optDef.key];
      const validChoice = optDef.choices.find((c) => c.value === requested);
      allowedOptions[optDef.key] = validChoice ? validChoice.value : optDef.defaultValue;
    }
    const optionsSummary = Object.entries(allowedOptions)
      .map(([k, v]) => `${k}: ${v}`)
      .join(", ");

    const aiRes = await generateStructuredAi({
      feature: `tool:${tool.slug}`,
      skill: "general_tool",
      userId: user.id,
      reservationId: reservation.reservationId,
      deadlineMs: aiDeadline(maxDuration),
      systemPrompt: tool.systemPrompt,
      userPrompt: `Selected options: ${optionsSummary || "default"}\n\nLearner text:\n${safeInput}`,
      schema: generalToolOutputSchema,
      jsonSchemaHint: `{
  "resultText": "string (main processed output)",
  "notesVi": "string (concise explanation in Vietnamese)",
  "highlights": [{ "before": "string", "after": "string", "reasonVi": "string" }]
}`,
      cacheTtlMs: 10 * 60 * 1000,
      mockFallback: () => buildGeneralToolMock(tool.slug, parsedData.input, allowedOptions),
    });

    return NextResponse.json({
      ok: true,
      tool: tool.slug,
      output: aiRes.data,
      model: aiRes.model,
      cached: aiRes.cached,
      mocked: aiRes.mocked,
    });
  } catch (err) {
    await releaseAiQuotaRecord(reservation.reservationId).catch(() => {});
    return buildAiErrorResponse(err, "Đã xảy ra lỗi khi xử lý yêu cầu gửi Onie.");
  }
}
