import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { verifySameOrigin } from "@/lib/admin-auth";
import { readJsonBody } from "@/lib/request-json";
import { recordMistakeDrillAttempt } from "@/lib/mistake-notebook-server";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const drillSchema = z.object({
  testId: z.string().trim().min(1).max(120),
  questionId: z.string().trim().min(1).max(120),
  userAnswer: z.string().max(300),
});

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json(
      { error: "Nguồn yêu cầu không hợp lệ." },
      { status: 403 }
    );
  }

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Vui lòng đăng nhập để luyện Sổ tay lỗi sai." },
      { status: 401 }
    );
  }

  const rate = await checkRateLimit(
    `mistakes-drill:${getRequestClientKey(req, user.id)}`,
    60,
    60_000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Bạn nộp đáp án quá nhanh. Thử lại sau ${rate.retryAfterSec} giây.` },
      { status: 429 }
    );
  }

  const jsonResult = await readJsonBody(req);
  if (!jsonResult.ok) return jsonResult.response;

  const parsed = drillSchema.safeParse(jsonResult.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Dữ liệu ôn tập câu sai không hợp lệ." },
      { status: 400 }
    );
  }

  const result = await recordMistakeDrillAttempt(user.id, parsed.data);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(result, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
