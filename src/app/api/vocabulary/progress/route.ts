import { NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/admin-auth";
import { getCurrentUser } from "@/lib/auth";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";
import { readJsonBody } from "@/lib/request-json";
import { isSupabaseConfigured } from "@/lib/supabase/server";
import {
  getVocabularyProgressForUser,
  saveVocabularyProgressForUser,
  vocabularyProgressSchema,
} from "@/lib/vocabulary-progress-server";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
};

export async function GET() {
  const user = await getCurrentUser();
  if (isSupabaseConfigured() && !user) {
    return NextResponse.json(
      { error: "Vui lòng đăng nhập để đồng bộ tiến độ từ vựng." },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }
  const uid = user?.id ?? (isSupabaseConfigured() ? null : "demo-free-001");
  const progress = await getVocabularyProgressForUser(uid);
  return NextResponse.json(
    { ok: true, progress },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}

export async function PUT(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json(
      { error: "Nguồn yêu cầu không hợp lệ." },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const user = await getCurrentUser();
    if (isSupabaseConfigured() && !user) {
      return NextResponse.json(
        { error: "Vui lòng đăng nhập để đồng bộ tiến độ từ vựng." },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    const rate = await checkRateLimit(
      `vocab-progress:${getRequestClientKey(req, user?.id)}`,
      20,
      60_000
    );
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: `Thao tác đồng bộ quá nhanh. Thử lại sau ${rate.retryAfterSec} giây.`,
        },
        { status: 429, headers: NO_STORE_HEADERS }
      );
    }

    const jsonResult = await readJsonBody(req);
    if (!jsonResult.ok) return jsonResult.response;

    const parsed = vocabularyProgressSchema.safeParse(jsonResult.data);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dữ liệu tiến độ từ vựng không hợp lệ." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const uid = user?.id ?? (isSupabaseConfigured() ? null : "demo-free-001");
    // POST-003: Prevent a stale browser tab belonging to Account A from overwriting
    // Account B's cloud vocabulary progress after a session switch.
    const expectedOwnerId = req.headers.get("x-expected-owner-id")?.trim();
    if (expectedOwnerId && uid && expectedOwnerId !== uid) {
      return NextResponse.json(
        { error: "Phiên đăng nhập đã thay đổi. Vui lòng tải lại trang trước khi đồng bộ." },
        { status: 409, headers: NO_STORE_HEADERS }
      );
    }
    const result = await saveVocabularyProgressForUser(uid, parsed.data);

    return NextResponse.json(
      {
        ok: true,
        progress: result.progress,
        synced: result.synced,
        ...(result.tableMissing ? { fallback: "local_only" } : {}),
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch {
    return NextResponse.json(
      { error: "Không thể đồng bộ tiến độ từ vựng lúc này." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
