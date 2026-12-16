import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { verifySameOrigin } from "@/lib/admin-auth";
import { readJsonBody } from "@/lib/request-json";
import { updateOwnProfile } from "@/lib/db";
import { getUserProgressSummary } from "@/lib/progress-analytics";
import { getUserStudyPlan } from "@/lib/study-plan-server";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const updateStudyPlanSchema = z.object({
  target_band: z
    .number()
    .min(4.0, "Mục tiêu tối thiểu là Band 4.0.")
    .max(9.0, "Mục tiêu tối đa là Band 9.0.")
    .refine((v) => Math.round(v * 2) === v * 2, "Mục tiêu phải theo bước 0.5."),
  current_band: z
    .number()
    .min(0)
    .max(9)
    .nullable()
    .optional(),
  target_exam_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày dự kiến thi không hợp lệ (YYYY-MM-DD).")
    .nullable()
    .optional(),
  daily_study_minutes: z
    .number()
    .int()
    .min(15, "Thời gian học tối thiểu 15 phút/ngày.")
    .max(240, "Thời gian học tối đa 240 phút/ngày."),
});

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Vui lòng đăng nhập để xem lộ trình học." },
      { status: 401 }
    );
  }

  const rate = await checkRateLimit(
    `study-plan-get:${getRequestClientKey(req, user.id)}`,
    30,
    60_000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Vui lòng thử lại sau ${rate.retryAfterSec} giây.` },
      { status: 429 }
    );
  }

  const summary = await getUserProgressSummary(user).catch(() => null);
  const plan = await getUserStudyPlan(user, summary);
  return NextResponse.json(
    { ok: true, plan },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}

export async function PATCH(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json(
      { error: "Yêu cầu không hợp lệ (CSRF origin mismatch)." },
      { status: 403 }
    );
  }

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Vui lòng đăng nhập để lưu lộ trình học." },
      { status: 401 }
    );
  }

  const rate = await checkRateLimit(
    `study-plan-patch:${getRequestClientKey(req, user.id)}`,
    20,
    60_000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Bạn thao tác quá nhanh. Vui lòng thử lại sau ${rate.retryAfterSec} giây.` },
      { status: 429 }
    );
  }

  const jsonResult = await readJsonBody(req);
  if (!jsonResult.ok) return jsonResult.response;

  const parsed = updateStudyPlanSchema.safeParse(jsonResult.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Thông tin lộ trình không hợp lệ." },
      { status: 400 }
    );
  }

  const onboardedAt = new Date().toISOString();
  const updated = await updateOwnProfile(user.id, {
    full_name: user.full_name || "Học viên Ôn IELTS",
    target_band: parsed.data.target_band,
    current_band:
      parsed.data.current_band !== undefined
        ? parsed.data.current_band
        : user.current_band,
    target_exam_date:
      parsed.data.target_exam_date !== undefined
        ? parsed.data.target_exam_date
        : user.target_exam_date ?? null,
    daily_study_minutes: parsed.data.daily_study_minutes,
    study_plan_onboarded_at: onboardedAt,
  });

  if (!updated) {
    return NextResponse.json(
      { error: "Không thể lưu lộ trình học tập." },
      { status: 500 }
    );
  }

  const nextUser = {
    ...user,
    ...updated,
    target_exam_date: parsed.data.target_exam_date ?? updated.target_exam_date ?? null,
    daily_study_minutes: parsed.data.daily_study_minutes,
    study_plan_onboarded_at: updated.study_plan_onboarded_at ?? onboardedAt,
  };
  const summary = await getUserProgressSummary(nextUser).catch(() => null);
  const plan = await getUserStudyPlan(nextUser, summary);

  return NextResponse.json(
    { ok: true, plan },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}
