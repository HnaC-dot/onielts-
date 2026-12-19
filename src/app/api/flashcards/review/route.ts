import { NextResponse } from "next/server";
import { z } from "zod";
import { verifySameOrigin } from "@/lib/admin-auth";
import { getCurrentUser } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/supabase/server";
import { deleteFlashcardItem, reviewFlashcardItem } from "@/lib/db";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";
import { readJsonBody } from "@/lib/request-json";
import { logError } from "@/lib/logger";

const legacyReviewSchema = z.object({
  cardId: z.string().min(1).max(100),
  quality: z.union([z.literal(1), z.literal(3), z.literal(4), z.literal(5)]),
});

const vocabLoopReviewSchema = z.object({
  cardId: z.string().min(1).max(100),
  rating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  exerciseLevel: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).default(1),
  responseMs: z.number().int().min(0).max(300_000).optional().default(0),
  usedHint: z.boolean().optional().default(false),
  speedRecallBonus: z.boolean().optional().default(false),
  reviewEventId: z.string().trim().min(6).max(100).optional(),
});

const deleteSchema = z.object({
  cardId: z.string().min(1).max(100),
});

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json(
      { error: "Nguồn yêu cầu không hợp lệ." },
      { status: 403 }
    );
  }

  const user = await getCurrentUser();
  if (isSupabaseConfigured() && !user) {
    return NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 });
  }

  const rate = await checkRateLimit(
    `fc-review:${getRequestClientKey(req, user?.id)}`,
    80,
    60_000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: `Bạn thao tác quá nhanh. Vui lòng thử lại sau ${rate.retryAfterSec} giây.`,
      },
      { status: 429 }
    );
  }

  try {
    const jsonResult = await readJsonBody(req);
    if (!jsonResult.ok) return jsonResult.response;
    const body = jsonResult.data;

    // 1. New VocabLoop FSRS review payload
    const fsrsParsed = vocabLoopReviewSchema.safeParse(body);
    if (fsrsParsed.success) {
      const { submitVocabLoopReview } = await import("@/lib/vocabloop-db");
      const result = await submitVocabLoopReview(user?.id ?? null, fsrsParsed.data);
      if (!result) {
        return NextResponse.json(
          { error: "Không tìm thấy thẻ Flashcard." },
          { status: 404 }
        );
      }
      return NextResponse.json({
        ok: true,
        card: result.card,
        stats: result.stats,
        shieldUsed: result.shieldUsed,
        xpAwarded: result.xpAwarded,
        idempotent: Boolean(result.idempotent),
      });
    }

    // 2. Legacy SM-2 quality payload (100% backward compatible)
    const legacyParsed = legacyReviewSchema.safeParse(body);
    if (!legacyParsed.success) {
      return NextResponse.json(
        { error: "Dữ liệu ôn tập không hợp lệ." },
        { status: 400 }
      );
    }

    const updated = await reviewFlashcardItem(
      user?.id ?? null,
      legacyParsed.data.cardId,
      legacyParsed.data.quality
    );

    if (!updated) {
      return NextResponse.json(
        { error: "Không tìm thấy thẻ Flashcard." },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true, card: updated });
  } catch (err) {
    logError("flashcards.review_failed", err);
    return NextResponse.json({ error: "Lỗi cập nhật lịch ôn tập." }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json(
      { error: "Nguồn yêu cầu không hợp lệ." },
      { status: 403 }
    );
  }

  const user = await getCurrentUser();
  if (isSupabaseConfigured() && !user) {
    return NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 });
  }

  const rate = await checkRateLimit(
    `fc-delete:${getRequestClientKey(req, user?.id)}`,
    30,
    60_000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: `Bạn thao tác quá nhanh. Vui lòng thử lại sau ${rate.retryAfterSec} giây.`,
      },
      { status: 429 }
    );
  }

  try {
    const jsonResult = await readJsonBody(req);
    if (!jsonResult.ok) return jsonResult.response;
    const parsed = deleteSchema.safeParse(jsonResult.data);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid cardId" }, { status: 400 });
    }

    const removed = await deleteFlashcardItem(
      user?.id ?? null,
      user?.role === "admin",
      parsed.data.cardId
    );
    if (!removed) {
      return NextResponse.json(
        { ok: false, error: "Không tìm thấy thẻ hoặc bạn không có quyền xóa thẻ này." },
        { status: 404 }
      );
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Lỗi xóa thẻ." }, { status: 500 });
  }
}
