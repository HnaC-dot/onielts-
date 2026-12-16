import { NextResponse } from "next/server";
import { z } from "zod";
import { verifySameOrigin } from "@/lib/admin-auth";
import { getCurrentUser } from "@/lib/auth";
import { isValidUuid } from "@/lib/db";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";
import { readJsonBody } from "@/lib/request-json";
import { readStore, updateStore } from "@/lib/store";
import {
  createSupabaseServerClient,
  isSupabaseConfigured,
} from "@/lib/supabase/server";
import {
  YOUTUBE_VIDEO_ID_REGEX,
  type DictationProgressData,
} from "@/lib/youtube-dictation";

export const dynamic = "force-dynamic";

interface StoredDictationProgressRow {
  user_id: string;
  video_id: string;
  video_title: string;
  channel_name: string;
  current_index: number;
  completed_indices: number[];
  notes: Record<string, string>;
  updated_at: string;
}

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
};

const putProgressSchema = z.object({
  videoId: z.string().regex(YOUTUBE_VIDEO_ID_REGEX),
  videoTitle: z.string().max(300).optional().default(""),
  channelName: z.string().max(160).optional().default(""),
  currentIndex: z.number().int().min(0).max(10_000).default(0),
  completedIndices: z
    .array(z.number().int().min(0).max(10_000))
    .max(5_000)
    .default([]),
  notes: z
    .record(z.string().max(12), z.string().max(2_000))
    .refine((obj) => Object.keys(obj).length <= 500, "Too many notes")
    .default({}),
});

function isMissingProgressTableError(
  error: { code?: string; message?: string } | null
): boolean {
  if (!error) return false;
  if (error.code === "42P01" || error.code === "PGRST205") return true;
  const msg = (error.message ?? "").toLowerCase();
  if (
    msg.includes("youtube_dictation_progress") &&
    (msg.includes("does not exist") || msg.includes("could not find the table"))
  ) {
    return true;
  }
  // Missing SQL GRANT on youtube_dictation_progress (before migration 0027 is applied).
  // Strictly excludes RLS policy denials (e.g. locked accounts via active_account_required).
  if (
    error.code === "42501" &&
    msg.includes("permission denied") &&
    !msg.includes("row-level security")
  ) {
    return true;
  }
  return false;
}

function isRlsPolicyDeniedError(
  error: { code?: string; message?: string } | null
): boolean {
  if (!error) return false;
  const msg = (error.message ?? "").toLowerCase();
  return error.code === "42501" && msg.includes("row-level security");
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const videoId = (searchParams.get("videoId") ?? "").trim();
  if (!YOUTUBE_VIDEO_ID_REGEX.test(videoId)) {
    return NextResponse.json(
      { ok: false, error: "Invalid videoId" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { ok: true, authenticated: false, progress: null },
      { headers: NO_STORE_HEADERS }
    );
  }

  if (!isSupabaseConfigured()) {
    const store = readStore();
    const rows = (
      store as unknown as {
        youtube_dictation_progress?: StoredDictationProgressRow[];
      }
    ).youtube_dictation_progress ?? [];
    const found = rows.find(
      (p) => p.user_id === user.id && p.video_id === videoId
    );
    const progress: DictationProgressData | null = found
      ? {
          videoId: found.video_id,
          videoTitle: found.video_title,
          channelName: found.channel_name,
          currentIndex: found.current_index,
          completedIndices: found.completed_indices,
          notes: found.notes,
          updatedAt: found.updated_at,
        }
      : null;
    return NextResponse.json(
      { ok: true, authenticated: true, progress },
      { headers: NO_STORE_HEADERS }
    );
  }

  if (!isValidUuid(user.id)) {
    return NextResponse.json(
      { ok: true, authenticated: true, progress: null },
      { headers: NO_STORE_HEADERS }
    );
  }

  const sb = await createSupabaseServerClient();
  if (!sb) {
    return NextResponse.json(
      { ok: true, authenticated: true, progress: null },
      { headers: NO_STORE_HEADERS }
    );
  }

  const { data, error } = await sb
    .from("youtube_dictation_progress")
    .select(
      "video_id, video_title, channel_name, current_index, completed_indices, notes, updated_at"
    )
    .eq("user_id", user.id)
    .eq("video_id", videoId)
    .maybeSingle();

  if (error) {
    if (isMissingProgressTableError(error)) {
      if (error.code === "42501") {
        console.warn("[dictation.progress] GET table grant missing — apply migration 0027", {
          code: error.code,
          message: error.message,
        });
      }
      return NextResponse.json(
        { ok: true, authenticated: true, progress: null, tablePending: true },
        { headers: NO_STORE_HEADERS }
      );
    }
    if (isRlsPolicyDeniedError(error)) {
      return NextResponse.json(
        { ok: false, error: "Tài khoản không có quyền truy cập tiến độ lúc này." },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }
    console.error("[dictation.progress] GET failed", {
      code: error.code ?? null,
      message: error.message,
    });
    return NextResponse.json(
      { ok: false, error: "Không thể tải tiến độ nghe chép lúc này." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }

  const progress: DictationProgressData | null = data
    ? {
        videoId: String(data.video_id),
        videoTitle: String(data.video_title ?? ""),
        channelName: String(data.channel_name ?? ""),
        currentIndex: Number(data.current_index ?? 0),
        completedIndices: Array.isArray(data.completed_indices)
          ? (data.completed_indices as number[])
          : [],
        notes:
          data.notes && typeof data.notes === "object"
            ? (data.notes as Record<string, string>)
            : {},
        updatedAt: String(data.updated_at ?? new Date().toISOString()),
      }
    : null;

  return NextResponse.json(
    { ok: true, authenticated: true, progress },
    { headers: NO_STORE_HEADERS }
  );
}

export async function PUT(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json(
      { ok: false, error: "CSRF origin mismatch." },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, authenticated: false, error: "Vui lòng đăng nhập để đồng bộ tiến độ." },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  const clientKey = getRequestClientKey(req);
  const rl = await checkRateLimit(`yt-progress:${user.id}:${clientKey}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: "Lưu quá nhanh, thử lại sau ít giây." },
      { status: 429, headers: NO_STORE_HEADERS }
    );
  }

  const parsedJson = await readJsonBody(req);
  if (!parsedJson.ok) return parsedJson.response;

  const validated = putProgressSchema.safeParse(parsedJson.data);
  if (!validated.success) {
    return NextResponse.json(
      { ok: false, error: "Dữ liệu tiến độ không hợp lệ." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const payload = validated.data;
  const dedupCompleted = Array.from(new Set(payload.completedIndices)).sort(
    (a, b) => a - b
  );
  const nowIso = new Date().toISOString();

  if (!isSupabaseConfigured()) {
    updateStore((store) => {
      const localStore = store as unknown as {
        youtube_dictation_progress?: StoredDictationProgressRow[];
      };
      const list = [...(localStore.youtube_dictation_progress ?? [])];
      const nextItem: StoredDictationProgressRow = {
        user_id: user.id,
        video_id: payload.videoId,
        video_title: payload.videoTitle,
        channel_name: payload.channelName,
        current_index: payload.currentIndex,
        completed_indices: dedupCompleted,
        notes: payload.notes,
        updated_at: nowIso,
      };
      const idx = list.findIndex(
        (item) => item.user_id === user.id && item.video_id === payload.videoId
      );
      if (idx >= 0) {
        list[idx] = nextItem;
      } else {
        list.push(nextItem);
      }
      localStore.youtube_dictation_progress = list;
    });

    return NextResponse.json(
      {
        ok: true,
        progress: {
          videoId: payload.videoId,
          videoTitle: payload.videoTitle,
          channelName: payload.channelName,
          currentIndex: payload.currentIndex,
          completedIndices: dedupCompleted,
          notes: payload.notes,
          updatedAt: nowIso,
        },
      },
      { headers: NO_STORE_HEADERS }
    );
  }

  if (!isValidUuid(user.id)) {
    return NextResponse.json(
      { ok: false, error: "Phiên đăng nhập không hợp lệ để lưu tiến độ." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const sb = await createSupabaseServerClient();
  if (!sb) {
    return NextResponse.json(
      { ok: false, error: "Không thể kết nối cơ sở dữ liệu." },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const { error } = await sb.from("youtube_dictation_progress").upsert(
    {
      user_id: user.id,
      video_id: payload.videoId,
      video_title: payload.videoTitle,
      channel_name: payload.channelName,
      current_index: payload.currentIndex,
      completed_indices: dedupCompleted,
      notes: payload.notes,
      updated_at: nowIso,
    },
    { onConflict: "user_id,video_id" }
  );

  if (error) {
    if (isMissingProgressTableError(error)) {
      if (error.code === "42501") {
        console.warn("[dictation.progress] PUT table grant missing — apply migration 0027", {
          code: error.code,
          message: error.message,
        });
      }
      return NextResponse.json(
        { ok: true, tablePending: true },
        { headers: NO_STORE_HEADERS }
      );
    }
    if (isRlsPolicyDeniedError(error)) {
      return NextResponse.json(
        { ok: false, error: "Tài khoản không có quyền lưu tiến độ lúc này." },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }
    console.error("[dictation.progress] PUT failed", {
      code: error.code ?? null,
      message: error.message,
    });
    return NextResponse.json(
      { ok: false, error: "Không thể lưu tiến độ nghe chép lúc này." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      progress: {
        videoId: payload.videoId,
        videoTitle: payload.videoTitle,
        channelName: payload.channelName,
        currentIndex: payload.currentIndex,
        completedIndices: dedupCompleted,
        notes: payload.notes,
        updatedAt: nowIso,
      },
    },
    { headers: NO_STORE_HEADERS }
  );
}
