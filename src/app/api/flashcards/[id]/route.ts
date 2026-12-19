import { NextResponse } from "next/server";
import { z } from "zod";
import { verifySameOrigin } from "@/lib/admin-auth";
import { getCurrentUser } from "@/lib/auth";
import { deleteFlashcardItem, updateFlashcardItem } from "@/lib/db";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";
import { readJsonBody } from "@/lib/request-json";
import { isSupabaseConfigured } from "@/lib/supabase/server";

const updateCardSchema = z.object({
  term: z.string().trim().min(1).max(120),
  phonetic: z.string().trim().max(120).optional().default(""),
  part_of_speech: z.string().trim().max(60).optional().default(""),
  definition_vi: z.string().trim().min(1).max(400),
  definition_en: z.string().trim().max(400).optional(),
  example_sentence: z.string().trim().max(500).optional().default(""),
  set_id: z.string().trim().max(100).optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json(
      { error: "Nguồn yêu cầu không hợp lệ." },
      { status: 403 }
    );
  }

  const user = await getCurrentUser();
  if (isSupabaseConfigured() && !user) {
    return NextResponse.json(
      { error: "Vui lòng đăng nhập để chỉnh sửa Flashcard." },
      { status: 401 }
    );
  }

  const rate = await checkRateLimit(
    `fc-edit:${getRequestClientKey(req, user?.id)}`,
    60,
    60_000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Bạn thao tác quá nhanh. Vui lòng thử lại sau ${rate.retryAfterSec} giây.` },
      { status: 429 }
    );
  }

  const { id } = await context.params;
  if (!id || id.length > 100) {
    return NextResponse.json({ error: "Mã thẻ không hợp lệ." }, { status: 400 });
  }

  const jsonResult = await readJsonBody(req);
  if (!jsonResult.ok) return jsonResult.response;

  const parsed = updateCardSchema.safeParse(jsonResult.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Vui lòng nhập đầy đủ từ vựng và nghĩa tiếng Việt." },
      { status: 400 }
    );
  }

  const card = await updateFlashcardItem(user?.id ?? null, id, parsed.data);
  if (!card) {
    return NextResponse.json(
      { error: "Không tìm thấy thẻ hoặc bạn không có quyền chỉnh sửa." },
      { status: 404 }
    );
  }

  return NextResponse.json({ ok: true, card });
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json(
      { error: "Nguồn yêu cầu không hợp lệ." },
      { status: 403 }
    );
  }

  const user = await getCurrentUser();
  if (isSupabaseConfigured() && !user) {
    return NextResponse.json(
      { error: "Vui lòng đăng nhập để xóa Flashcard." },
      { status: 401 }
    );
  }

  const rate = await checkRateLimit(
    `fc-delete:${getRequestClientKey(req, user?.id)}`,
    60,
    60_000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Bạn thao tác quá nhanh. Vui lòng thử lại sau ${rate.retryAfterSec} giây.` },
      { status: 429 }
    );
  }

  const { id } = await context.params;
  if (!id || id.length > 100) {
    return NextResponse.json({ error: "Mã thẻ không hợp lệ." }, { status: 400 });
  }

  const deleted = await deleteFlashcardItem(
    user?.id ?? null,
    user?.role === "admin",
    id
  );
  if (!deleted) {
    return NextResponse.json(
      { error: "Không tìm thấy thẻ hoặc bạn không có quyền xóa." },
      { status: 404 }
    );
  }

  return NextResponse.json({ ok: true });
}
