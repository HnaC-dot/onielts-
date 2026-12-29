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
  revision?: number;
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
  baseRevision: z.number().int().min(0).max(1_000_000).optional(),
});

function mergeDictationProgress(
  existing: {
    video_title: string;
    channel_name: string;
    current_index: number;
    completed_indices: number[];
    notes: Record<string, string>;
    revision: number;
  } | null,
  incoming: z.infer<typeof putProgressSchema>,
  dedupIncomingCompleted: number[]
) {
  if (!existing) {
    return {
      video_title: incoming.videoTitle,
      channel_name: incoming.channelName,
      current_index: incoming.currentIndex,
      completed_indices: dedupIncomingCompleted,
      notes: incoming.notes,
      revision: 1,
    };
  }

  // Non-destructive union across concurrent tabs (MASTER-022):
  // - Never drop completed sentences recorded by another tab
  // - Merge notes by key so Tab A's note on cue 1 and Tab B's note on cue 2 both survive
  const mergedCompleted = Array.from(
    new Set([...(existing.completed_indices ?? []), ...dedupIncomingCompleted])
  ).sort((a, b) => a - b);

  const mergedNotes: Record<string, string> = { ...(existing.notes ?? {}) };
  for (const [k, v] of Object.entries(incoming.notes)) {
    if (v.trim().length > 0 || (incoming.baseRevision !== undefined && incoming.baseRevision >= existing.revision)) {
      if (v.trim().length === 0) {
        delete mergedNotes[k];
      } else {
        mergedNotes[k] = v;
      }
    }
  }

  const nextIndex =
    incoming.baseRevision !== undefined && incoming.baseRevision < existing.revision
      ? Math.max(existing.current_index, incoming.currentIndex)
      : incoming.currentIndex;

  return {
    video_title: incoming.videoTitle || existing.video_title,
    channel_name: incoming.channelName || existing.channel_name,
    current_index: nextIndex,
    completed_indices: mergedCompleted,
    notes: mergedNotes,
    revision: existing.revision + 1,
  };
}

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
          revision: found.revision ?? 1,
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
      "video_id, video_title, channel_name, current_index, completed_indices, notes, updated_at, revision"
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
        revision: Number((data as { revision?: unknown }).revision ?? 1),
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
    const mergedItem = updateStore((store) => {
      const localStore = store as unknown as {
        youtube_dictation_progress?: StoredDictationProgressRow[];
      };
      const list = [...(localStore.youtube_dictation_progress ?? [])];
      const idx = list.findIndex(
        (item) => item.user_id === user.id && item.video_id === payload.videoId
      );
      const prev = idx >= 0 ? list[idx] : null;
      const merged = mergeDictationProgress(
        prev
          ? {
              video_title: prev.video_title,
              channel_name: prev.channel_name,
              current_index: prev.current_index,
              completed_indices: prev.completed_indices,
              notes: prev.notes,
              revision: prev.revision ?? 1,
            }
          : null,
        payload,
        dedupCompleted
      );
      const nextItem: StoredDictationProgressRow = {
        user_id: user.id,
        video_id: payload.videoId,
        video_title: merged.video_title,
        channel_name: merged.channel_name,
        current_index: merged.current_index,
        completed_indices: merged.completed_indices,
        notes: merged.notes,
        updated_at: nowIso,
        revision: merged.revision,
      };
      if (idx >= 0) {
        list[idx] = nextItem;
      } else {
        list.push(nextItem);
      }
      localStore.youtube_dictation_progress = list;
      return nextItem;
    });

    return NextResponse.json(
      {
        ok: true,
        progress: {
          videoId: mergedItem.video_id,
          videoTitle: mergedItem.video_title,
          channelName: mergedItem.channel_name,
          currentIndex: mergedItem.current_index,
          completedIndices: mergedItem.completed_indices,
          notes: mergedItem.notes,
          updatedAt: mergedItem.updated_at,
          revision: mergedItem.revision ?? 1,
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

  // Read existing server row first so concurrent tabs merge completedIndices & notes non-destructively.
  let merged = mergeDictationProgress(null, payload, dedupCompleted);
  let writeError: { code?: string; message?: string } | null = null;
  let hasRevisionColumn = true;
  let saved = false;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const existingRes = await sb
      .from("youtube_dictation_progress")
      .select(
        hasRevisionColumn
          ? "video_title, channel_name, current_index, completed_indices, notes, revision"
          : "video_title, channel_name, current_index, completed_indices, notes"
      )
      .eq("user_id", user.id)
      .eq("video_id", payload.videoId)
      .maybeSingle();

    if (existingRes.error) {
      if (existingRes.error.code === "42703" && hasRevisionColumn) {
        hasRevisionColumn = false;
        continue;
      }
      writeError = existingRes.error;
      break;
    }

    const existingRow = existingRes.data as
      | {
          video_title?: string | null;
          channel_name?: string | null;
          current_index?: number | null;
          completed_indices?: number[] | null;
          notes?: Record<string, string> | null;
          revision?: number | null;
        }
      | null;

    merged = mergeDictationProgress(
      existingRow
        ? {
            video_title: String(existingRow.video_title ?? ""),
            channel_name: String(existingRow.channel_name ?? ""),
            current_index: Number(existingRow.current_index ?? 0),
            completed_indices: Array.isArray(existingRow.completed_indices)
              ? existingRow.completed_indices
              : [],
            notes:
              existingRow.notes && typeof existingRow.notes === "object"
                ? existingRow.notes
                : {},
            revision: Number(existingRow.revision ?? 1),
          }
        : null,
      payload,
      dedupCompleted
    );

    if (existingRow && hasRevisionColumn) {
      const expectedRev = Number(existingRow.revision ?? 1);
      const { data: updatedRows, error: updErr } = await sb
        .from("youtube_dictation_progress")
        .update({
          video_title: merged.video_title,
          channel_name: merged.channel_name,
          current_index: merged.current_index,
          completed_indices: merged.completed_indices,
          notes: merged.notes,
          updated_at: nowIso,
          revision: merged.revision,
        })
        .eq("user_id", user.id)
        .eq("video_id", payload.videoId)
        .eq("revision", expectedRev)
        .select("revision");

      if (updErr) {
        writeError = updErr;
        break;
      }
      if (Array.isArray(updatedRows) && updatedRows.length > 0) {
        writeError = null;
        saved = true;
        break;
      }
      // Another tab updated concurrently — retry loop to merge with latest row
      continue;
    }

    const upsertRow: Record<string, unknown> = {
      user_id: user.id,
      video_id: payload.videoId,
      video_title: merged.video_title,
      channel_name: merged.channel_name,
      current_index: merged.current_index,
      completed_indices: merged.completed_indices,
      notes: merged.notes,
      updated_at: nowIso,
    };
    if (hasRevisionColumn) upsertRow.revision = merged.revision;

    const { error } = await sb
      .from("youtube_dictation_progress")
      .upsert(upsertRow, { onConflict: "user_id,video_id" });
    writeError = error;
    if (!error) saved = true;
    break;
  }

  const error = writeError;

  if (!error && !saved) {
    return NextResponse.json(
      {
        ok: false,
        conflict: true,
        error: "Tiến độ nghe chép vừa được cập nhật ở một tab khác. Vui lòng thử lưu lại.",
      },
      { status: 409, headers: NO_STORE_HEADERS }
    );
  }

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
        videoTitle: merged.video_title,
        channelName: merged.channel_name,
        currentIndex: merged.current_index,
        completedIndices: merged.completed_indices,
        notes: merged.notes,
        updatedAt: nowIso,
        revision: merged.revision,
      },
    },
    { headers: NO_STORE_HEADERS }
  );
}
