import { NextResponse } from "next/server";
import { z } from "zod";
import { verifySameOrigin } from "@/lib/admin-auth";
import { getCurrentUser } from "@/lib/auth";
import {
  createFlashcardSet,
  deleteFlashcardSet,
  renameFlashcardSet,
} from "@/lib/db";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";
import { readJsonBody } from "@/lib/request-json";
import { isSupabaseConfigured } from "@/lib/supabase/server";

const createSetSchema = z.object({
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(300).optional().default(""),
});

const renameSetSchema = z.object({
  setId: z.string().trim().min(1).max(100),
  title: z.string().trim().min(1).max(120),
});

const deleteSetSchema = z.object({
  setId: z.string().trim().min(1).max(100),
});

async function requireAuthenticatedUser(req: Request, bucket: string) {
  if (!verifySameOrigin(req)) {
    return {
      error: NextResponse.json(
        { error: "Nguồn yêu cầu không hợp lệ." },
        { status: 403 }
      ),
    };
  }
  const user = await getCurrentUser();
  if (isSupabaseConfigured() && !user) {
    return {
      error: NextResponse.json(
        { error: "Vui lòng đăng nhập để quản lý bộ thẻ Flashcard." },
        { status: 401 }
      ),
    };
  }
  const rate = await checkRateLimit(
    `${bucket}:${getRequestClientKey(req, user?.id)}`,
    30,
    60_000
  );
  if (!rate.allowed) {
    return {
      error: NextResponse.json(
        { error: `Bạn thao tác quá nhanh. Vui lòng thử lại sau ${rate.retryAfterSec} giây.` },
        { status: 429 }
      ),
    };
  }
  return { user };
}

export async function POST(req: Request) {
  const auth = await requireAuthenticatedUser(req, "fc-set-create");
  if ("error" in auth) return auth.error;

  const jsonResult = await readJsonBody(req);
  if (!jsonResult.ok) return jsonResult.response;

  const parsed = createSetSchema.safeParse(jsonResult.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Vui lòng nhập tên bộ thẻ hợp lệ (1–120 ký tự)." },
      { status: 400 }
    );
  }

  const set = await createFlashcardSet(
    auth.user?.id ?? null,
    parsed.data.title,
    parsed.data.description || "Bộ thẻ tự tạo từ Ôn IELTS"
  );
  if (!set) {
    return NextResponse.json(
      { error: "Không thể tạo bộ thẻ lúc này." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, set }, { status: 201 });
}

export async function PATCH(req: Request) {
  const auth = await requireAuthenticatedUser(req, "fc-set-rename");
  if ("error" in auth) return auth.error;

  const jsonResult = await readJsonBody(req);
  if (!jsonResult.ok) return jsonResult.response;

  const parsed = renameSetSchema.safeParse(jsonResult.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Vui lòng nhập tên bộ thẻ mới hợp lệ." },
      { status: 400 }
    );
  }

  const set = await renameFlashcardSet(
    auth.user?.id ?? null,
    parsed.data.setId,
    parsed.data.title
  );
  if (!set) {
    return NextResponse.json(
      { error: "Không tìm thấy bộ thẻ hoặc bạn không có quyền đổi tên." },
      { status: 404 }
    );
  }

  return NextResponse.json({ ok: true, set });
}

export async function DELETE(req: Request) {
  const auth = await requireAuthenticatedUser(req, "fc-set-delete");
  if ("error" in auth) return auth.error;

  const jsonResult = await readJsonBody(req);
  if (!jsonResult.ok) return jsonResult.response;

  const parsed = deleteSetSchema.safeParse(jsonResult.data);
  if (!parsed.success) {
    return NextResponse.json({ error: "Mã bộ thẻ không hợp lệ." }, { status: 400 });
  }

  const deleted = await deleteFlashcardSet(
    auth.user?.id ?? null,
    auth.user?.role === "admin",
    parsed.data.setId
  );
  if (!deleted) {
    return NextResponse.json(
      { error: "Không tìm thấy bộ thẻ hoặc bạn không có quyền xóa." },
      { status: 404 }
    );
  }

  return NextResponse.json({ ok: true });
}
