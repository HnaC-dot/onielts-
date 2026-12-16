import { NextResponse } from "next/server";
import { z } from "zod";
import { verifySameOrigin } from "@/lib/admin-auth";
import { getCurrentUser } from "@/lib/auth";
import { bumpUserStreak } from "@/lib/db";
import { getDailyWarmupForDate, gradeDailyWarmup } from "@/lib/daily-warmup";
import { computeNextStreak } from "@/lib/progress-shared";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";
import { readJsonBody } from "@/lib/request-json";
import { getVietnamDateString } from "@/lib/utils";

export const dynamic = "force-dynamic";

const submitWarmupSchema = z.object({
  answers: z.record(z.string().min(1).max(40), z.string().trim().min(1).max(80)),
});

export async function GET() {
  const vnToday = getVietnamDateString();
  const set = getDailyWarmupForDate(vnToday);

  return NextResponse.json(
    {
      vnDate: set.vnDate,
      puzzleNumber: set.puzzleNumber,
      questions: set.questions.map((q) => ({
        id: q.id,
        category: q.category,
        badgeVi: q.badgeVi,
        badgeEn: q.badgeEn,
        context: q.context,
        promptVi: q.promptVi,
        promptEn: q.promptEn,
        options: q.options,
      })),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Invalid origin." }, { status: 403 });
  }

  const rate = await checkRateLimit(
    `daily-warmup:${getRequestClientKey(req)}`,
    30,
    60_000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many submissions. Please try again shortly." },
      { status: 429 }
    );
  }

  const jsonResult = await readJsonBody(req, 4_096);
  if (!jsonResult.ok) return jsonResult.response;

  const parsed = submitWarmupSchema.safeParse(jsonResult.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid warmup answers payload." },
      { status: 400 }
    );
  }

  const vnToday = getVietnamDateString();
  const result = gradeDailyWarmup(vnToday, parsed.data.answers);

  const user = await getCurrentUser();
  let streakSaved = false;
  let streakCount: number | null = null;

  if (user) {
    await bumpUserStreak(user.id, vnToday);
    streakSaved = true;
    streakCount = computeNextStreak(
      user.last_active_date,
      Number(user.streak_count ?? 0),
      vnToday
    ).streakCount;
  }

  return NextResponse.json(
    {
      ok: true,
      result,
      streakSaved,
      streakCount,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
