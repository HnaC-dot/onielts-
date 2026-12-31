import { NextResponse } from "next/server";
import { z } from "zod";
import { verifySameOrigin } from "@/lib/admin-auth";
import { getCurrentUser } from "@/lib/auth";
import {
  CAMBRIDGE_TEST_SLUG_REGEX,
  type CambridgeDictationProgressData,
  type CambridgeProgressSummaryItem,
} from "@/lib/cambridge-dictation";
import { isValidUuid } from "@/lib/db";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";
import { readJsonBody } from "@/lib/request-json";
import { readStore, updateStore } from "@/lib/store";
import {
  createSupabaseServerClient,
  isSupabaseConfigured,
} from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

interface StoredCambridgeProgressRow {
  user_id: string;
  test_slug: string;
  part_number: number;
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
  testSlug: z.string().regex(CAMBRIDGE_TEST_SLUG_REGEX),
  partNumber: z.number().int().min(1).max(4),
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

function mergeCambridgeProgress(
  existing: {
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
      current_index: incoming.currentIndex,
      completed_indices: dedupIncomingCompleted,
      notes: incoming.notes,
      revision: 1,
    };
  }

  const mergedCompleted = Array.from(
    new Set([...(existing.completed_indices ?? []), ...dedupIncomingCompleted])
  ).sort((a, b) => a - b);

  const mergedNotes: Record<string, string> = { ...(existing.notes ?? {}) };
  for (const [k, v] of Object.entries(incoming.notes)) {
    if (
      v.trim().length > 0 ||
      (incoming.baseRevision !== undefined && incoming.baseRevision >= existing.revision)
    ) {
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
    msg.includes("cambridge_dictation_progress") &&
    (msg.includes("does not exist") || msg.includes("could not find the table"))
  ) {
    return true;
  }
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
  const summaryMode = searchParams.get("summary") === "1";

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      summaryMode
        ? { ok: true, authenticated: false, items: [] }
        : { ok: true, authenticated: false, progress: null },
      { headers: NO_STORE_HEADERS }
    );
  }

  // Summary mode: returns compact completion counts for all Cambridge parts practiced by the user
  if (summaryMode) {
    if (!isSupabaseConfigured()) {
      const store = readStore();
      const rows =
        (
          store as unknown as {
            cambridge_dictation_progress?: StoredCambridgeProgressRow[];
          }
        ).cambridge_dictation_progress ?? [];
      const items: CambridgeProgressSummaryItem[] = rows
        .filter((r) => r.user_id === user.id)
        .map((r) => ({
          testSlug: r.test_slug,
          partNumber: r.part_number,
          completedCount: r.completed_indices.length,
          currentIndex: r.current_index,
          updatedAt: r.updated_at,
        }));
      return NextResponse.json(
        { ok: true, authenticated: true, items },
        { headers: NO_STORE_HEADERS }
      );
    }

    if (!isValidUuid(user.id)) {
      return NextResponse.json(
        { ok: true, authenticated: true, items: [] },
        { headers: NO_STORE_HEADERS }
      );
    }

    try {
      const sb = await createSupabaseServerClient();
      if (!sb) {
        return NextResponse.json(
          { ok: true, authenticated: true, items: [] },
          { headers: NO_STORE_HEADERS }
        );
      }
      const { data, error } = await sb
        .from("cambridge_dictation_progress")
        .select("test_slug, part_number, current_index, completed_indices, updated_at")
        .eq("user_id", user.id)
        .order("updated_at", { ascending: false })
        .limit(250);

      if (error) {
        if (isMissingProgressTableError(error)) {
          return NextResponse.json(
            { ok: true, authenticated: true, items: [], tablePending: true },
            { headers: NO_STORE_HEADERS }
          );
        }
        return NextResponse.json(
          { ok: false, error: "Could not load progress summary" },
          { status: 500, headers: NO_STORE_HEADERS }
        );
      }

      const items: CambridgeProgressSummaryItem[] = (data ?? []).map((row) => ({
        testSlug: String(row.test_slug),
        partNumber: Number(row.part_number),
        completedCount: Array.isArray(row.completed_indices)
          ? row.completed_indices.length
          : 0,
        currentIndex: Number(row.current_index ?? 0),
        updatedAt: String(row.updated_at ?? new Date().toISOString()),
      }));

      return NextResponse.json(
        { ok: true, authenticated: true, items },
        { headers: NO_STORE_HEADERS }
      );
    } catch {
      return NextResponse.json(
        { ok: false, error: "Could not load progress summary" },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }
  }

  // Single-part mode
  const testSlug = (searchParams.get("slug") ?? "").trim();
  const partNumber = Number(searchParams.get("part") ?? "1");
  if (
    !CAMBRIDGE_TEST_SLUG_REGEX.test(testSlug) ||
    !Number.isInteger(partNumber) ||
    partNumber < 1 ||
    partNumber > 4
  ) {
    return NextResponse.json(
      { ok: false, error: "Invalid slug or part parameter" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  if (!isSupabaseConfigured()) {
    const store = readStore();
    const rows =
      (
        store as unknown as {
          cambridge_dictation_progress?: StoredCambridgeProgressRow[];
        }
      ).cambridge_dictation_progress ?? [];
    const found = rows.find(
      (r) =>
        r.user_id === user.id &&
        r.test_slug === testSlug &&
        r.part_number === partNumber
    );
    const progress: CambridgeDictationProgressData | null = found
      ? {
          testSlug: found.test_slug,
          partNumber: found.part_number,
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

  try {
    const sb = await createSupabaseServerClient();
    if (!sb) {
      return NextResponse.json(
        { ok: true, authenticated: true, progress: null },
        { headers: NO_STORE_HEADERS }
      );
    }

    const { data, error } = await sb
      .from("cambridge_dictation_progress")
      .select(
        "test_slug, part_number, current_index, completed_indices, notes, updated_at, revision"
      )
      .eq("user_id", user.id)
      .eq("test_slug", testSlug)
      .eq("part_number", partNumber)
      .maybeSingle();

    if (error) {
      if (isMissingProgressTableError(error)) {
        return NextResponse.json(
          { ok: true, authenticated: true, progress: null, tablePending: true },
          { headers: NO_STORE_HEADERS }
        );
      }
      return NextResponse.json(
        { ok: false, error: "Could not load dictation progress" },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }

    const progress: CambridgeDictationProgressData | null = data
      ? {
          testSlug: String(data.test_slug),
          partNumber: Number(data.part_number),
          currentIndex: Number(data.current_index ?? 0),
          completedIndices: Array.isArray(data.completed_indices)
            ? data.completed_indices.map(Number)
            : [],
          notes:
            data.notes && typeof data.notes === "object"
              ? (data.notes as Record<string, string>)
              : {},
          updatedAt: String(data.updated_at ?? new Date().toISOString()),
          revision: typeof data.revision === "number" ? data.revision : 1,
        }
      : null;

    return NextResponse.json(
      { ok: true, authenticated: true, progress },
      { headers: NO_STORE_HEADERS }
    );
  } catch {
    return NextResponse.json(
      { ok: false, error: "Could not load dictation progress" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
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
      { ok: false, error: "Unauthorized" },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  const rl = await checkRateLimit(
    `cambridge-dictation-progress:${user.id}:${getRequestClientKey(req)}`,
    60,
    60_000
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: "Too many progress updates. Please wait a moment." },
      {
        status: 429,
        headers: {
          ...NO_STORE_HEADERS,
          "Retry-After": String(Math.max(1, rl.retryAfterSec)),
        },
      }
    );
  }

  const bodyResult = await readJsonBody(req, 64_000);
  if (!bodyResult.ok) {
    return bodyResult.response;
  }

  const parsed = putProgressSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Invalid progress payload" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const payload = parsed.data;
  const dedupCompleted = Array.from(new Set(payload.completedIndices)).sort(
    (a, b) => a - b
  );
  const nowIso = new Date().toISOString();

  if (!isSupabaseConfigured()) {
    let savedRow: StoredCambridgeProgressRow | null = null;
    updateStore((store) => {
      const target = store as unknown as {
        cambridge_dictation_progress?: StoredCambridgeProgressRow[];
      };
      if (!Array.isArray(target.cambridge_dictation_progress)) {
        target.cambridge_dictation_progress = [];
      }
      const existingIdx = target.cambridge_dictation_progress.findIndex(
        (r) =>
          r.user_id === user.id &&
          r.test_slug === payload.testSlug &&
          r.part_number === payload.partNumber
      );
      const existing =
        existingIdx >= 0 ? target.cambridge_dictation_progress[existingIdx] : null;
      const merged = mergeCambridgeProgress(
        existing
          ? {
              current_index: existing.current_index,
              completed_indices: existing.completed_indices,
              notes: existing.notes,
              revision: existing.revision ?? 1,
            }
          : null,
        payload,
        dedupCompleted
      );
      savedRow = {
        user_id: user.id,
        test_slug: payload.testSlug,
        part_number: payload.partNumber,
        current_index: merged.current_index,
        completed_indices: merged.completed_indices,
        notes: merged.notes,
        revision: merged.revision,
        updated_at: nowIso,
      };
      if (existingIdx >= 0) {
        target.cambridge_dictation_progress[existingIdx] = savedRow;
      } else {
        target.cambridge_dictation_progress.push(savedRow);
      }
    });

    const finalRow = savedRow as StoredCambridgeProgressRow | null;
    return NextResponse.json(
      {
        ok: true,
        progress: finalRow
          ? {
              testSlug: finalRow.test_slug,
              partNumber: finalRow.part_number,
              currentIndex: finalRow.current_index,
              completedIndices: finalRow.completed_indices,
              notes: finalRow.notes,
              updatedAt: finalRow.updated_at,
              revision: finalRow.revision ?? 1,
            }
          : null,
      },
      { headers: NO_STORE_HEADERS }
    );
  }

  if (!isValidUuid(user.id)) {
    return NextResponse.json(
      { ok: true, skipped: true },
      { headers: NO_STORE_HEADERS }
    );
  }

  try {
    const sb = await createSupabaseServerClient();
    if (!sb) {
      return NextResponse.json(
        { ok: false, error: "Database unavailable" },
        { status: 503, headers: NO_STORE_HEADERS }
      );
    }

    const { data: existing, error: fetchError } = await sb
      .from("cambridge_dictation_progress")
      .select("current_index, completed_indices, notes, revision")
      .eq("user_id", user.id)
      .eq("test_slug", payload.testSlug)
      .eq("part_number", payload.partNumber)
      .maybeSingle();

    if (fetchError) {
      if (isMissingProgressTableError(fetchError)) {
        return NextResponse.json(
          { ok: true, tablePending: true },
          { headers: NO_STORE_HEADERS }
        );
      }
      if (isRlsPolicyDeniedError(fetchError)) {
        return NextResponse.json(
          { ok: false, error: "Account is locked or unauthorized" },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      }
      return NextResponse.json(
        { ok: false, error: "Could not read existing progress" },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }

    const merged = mergeCambridgeProgress(
      existing
        ? {
            current_index: Number(existing.current_index ?? 0),
            completed_indices: Array.isArray(existing.completed_indices)
              ? existing.completed_indices.map(Number)
              : [],
            notes:
              existing.notes && typeof existing.notes === "object"
                ? (existing.notes as Record<string, string>)
                : {},
            revision: typeof existing.revision === "number" ? existing.revision : 1,
          }
        : null,
      payload,
      dedupCompleted
    );

    const { data: upserted, error: upsertError } = await sb
      .from("cambridge_dictation_progress")
      .upsert(
        {
          user_id: user.id,
          test_slug: payload.testSlug,
          part_number: payload.partNumber,
          current_index: merged.current_index,
          completed_indices: merged.completed_indices,
          notes: merged.notes,
          revision: merged.revision,
          updated_at: nowIso,
        },
        { onConflict: "user_id,test_slug,part_number" }
      )
      .select(
        "test_slug, part_number, current_index, completed_indices, notes, updated_at, revision"
      )
      .single();

    if (upsertError) {
      if (isMissingProgressTableError(upsertError)) {
        return NextResponse.json(
          { ok: true, tablePending: true },
          { headers: NO_STORE_HEADERS }
        );
      }
      if (isRlsPolicyDeniedError(upsertError)) {
        return NextResponse.json(
          { ok: false, error: "Account is locked or unauthorized" },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      }
      return NextResponse.json(
        { ok: false, error: "Could not save dictation progress" },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }

    const progress: CambridgeDictationProgressData = {
      testSlug: String(upserted.test_slug),
      partNumber: Number(upserted.part_number),
      currentIndex: Number(upserted.current_index ?? 0),
      completedIndices: Array.isArray(upserted.completed_indices)
        ? upserted.completed_indices.map(Number)
        : [],
      notes:
        upserted.notes && typeof upserted.notes === "object"
          ? (upserted.notes as Record<string, string>)
          : {},
      updatedAt: String(upserted.updated_at ?? nowIso),
      revision: typeof upserted.revision === "number" ? upserted.revision : merged.revision,
    };

    return NextResponse.json(
      { ok: true, progress },
      { headers: NO_STORE_HEADERS }
    );
  } catch {
    return NextResponse.json(
      { ok: false, error: "Could not save dictation progress" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
