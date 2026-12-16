import { countSpeakingQuestions } from "./speaking-exam-schema";
import "server-only";
import { revalidatePath, revalidateTag } from "next/cache";
import { invalidateServerCache } from "./server-ttl-cache";
import {
  createSupabaseAdminClient,
  isSupabaseConfigured,
} from "./supabase/server";
import { recordAuditLog } from "./admin-auth";
import {
  cmsTestFormSchema,
  validateTestForPublish,
  type CmsTestFormInput,
} from "./test-cms-shared";
import { slugifyVi } from "./seo";
import { sanitizeRichHtml } from "./sanitize";
import { invalidateSeoRedirectCache } from "./seo-redirects-edge";
import { readStore, updateStore } from "./store";
import {
  SEED_TEST_SLUGS,
  addDeletedSeedTestSlugs,
  isSeedTestSlug,
} from "./seed-test-tombstones";
import { readTestIndex } from "./test-index";
import { sortIeltsTestsForCatalog } from "./test-ordering";
import type { IeltsTest, SeoMeta, SessionUser, TestSection } from "./types";

function mapAdminTestRow(row: Record<string, unknown>): IeltsTest {
  const td = (row.test_data as Record<string, unknown> | null) ?? {};
  const sections = Array.isArray(td.sections) ? (td.sections as TestSection[]) : [];
  const counted = sections.reduce((sum, s) => sum + (s.questions?.length ?? 0), 0);
  return {
    id: String(row.id),
    slug: String(row.slug),
    skill: row.skill as IeltsTest["skill"],
    module: (row.module as IeltsTest["module"]) ?? "academic",
    title_vi: String(row.title_vi ?? ""),
    title_en: String(row.title_en ?? row.title_vi ?? ""),
    description_vi: String(row.description_vi ?? ""),
    description_en: String(row.description_en ?? ""),
    duration_minutes: Number(row.duration_minutes ?? 60),
    difficulty: (row.difficulty as IeltsTest["difficulty"]) ?? "band_6_7",
    questionCount: counted > 0 ? counted : Number(td.questionCount ?? 0),
    is_published: Boolean(row.is_published),
    is_daily_eligible: Boolean(row.is_daily_eligible),
    is_premium: Boolean(row.is_premium),
    seo_meta:
      row.seo_meta && typeof row.seo_meta === "object"
        ? (row.seo_meta as SeoMeta)
        : {},
    listening: td.listening as IeltsTest["listening"],
    sections,
    writingExam: (td.writingExam as IeltsTest["writingExam"]) ?? undefined,
    writingPrompt: (td.writingPrompt as IeltsTest["writingPrompt"]) ?? undefined,
    speakingExam: (td.speakingExam as IeltsTest["speakingExam"]) ?? undefined,
    speakingPrompts: (td.speakingPrompts as IeltsTest["speakingPrompts"]) ?? undefined,
    created_at: String(row.created_at ?? new Date().toISOString()),
  };
}

function revalidateTestRoutes(slugs: string[]) {
  invalidateServerCache("catalog:tests");
  invalidateServerCache("public_slug:");
  try {
    revalidateTag("catalog-tests", { expire: 0 });
    revalidatePath("/");
    revalidatePath("/tests");
    revalidatePath("/daily-exam");
    revalidatePath("/sitemap.xml");
    for (const s of slugs) {
      if (s) revalidatePath(`/tests/${s}`);
    }
  } catch {
    // ignore outside Next request context
  }
}

// The list needs publication diagnostics, not entire audio transcripts,
// answer keys or question bodies in the browser.
export function adminTestCard(test: IeltsTest) {
  const { id, slug, title_vi, skill, module, duration_minutes, difficulty,
    is_published, is_premium, is_daily_eligible } = test;
  const { canPublish, errors, questionCount } = validateTestForPublish(test);
  return { id, slug, title_vi, skill, module, duration_minutes, difficulty,
    is_published, is_premium, is_daily_eligible, check: { canPublish, errors, questionCount } };
}

export type AdminTestCard = ReturnType<typeof adminTestCard>;

export async function listAdminTests(options?: {
  q?: string;
  skill?: "" | "reading" | "listening" | "writing" | "speaking";
  module?: "" | "academic" | "general";
  published?: "" | "true" | "false";
  premium?: "" | "true" | "false";
  /** "sample" = built-in sample tests (FULL_SEED_TESTS slugs), "own" = everything else. */
  source?: "" | "sample" | "own";
  page?: number;
  pageSize?: number;
}): Promise<{
  items: IeltsTest[];
  total: number;
  page: number;
  pageSize: number;
  /** IDs (within `items`) that are built-in sample tests. */
  sampleIds: string[];
  /** Total built-in sample tests currently in the database (ignores filters). */
  sampleTotal: number;
}> {
  const page = Number.isSafeInteger(options?.page) ? Math.max(1, options!.page!) : 1;
  const pageSize = Number.isSafeInteger(options?.pageSize)
    ? Math.min(50, Math.max(5, options!.pageSize!)) : 15;
  const q = (options?.q ?? "").trim().toLowerCase();
  const { skill, module: mod, published, premium, source } = options ?? {};

  // Cambridge order depends on multilingual title parsing. Sort the narrow
  // index globally, then load validation content only for this page's IDs.
  if (isSupabaseConfigured()) {
    const db = createSupabaseAdminClient();
    if (!db) throw new Error("Admin database unavailable");
    const bool = (v?: string) => v === "true" ? true : v === "false" ? false : undefined;
    type Entry = Pick<IeltsTest, "id" | "slug" | "skill" | "title_vi" | "title_en" | "module" | "description_vi">;
    const [index, samples] = await Promise.all([
      readTestIndex<Entry>(db, "id,slug,title_vi,title_en,skill,module" + (q ? ",description_vi" : ""), {
        skill, module: mod, published: bool(published), premium: bool(premium), descending: true, search: q,
      }),
      db.from("ielts_tests").select("id", { head: true, count: "exact" }).in("slug", [...SEED_TEST_SLUGS]),
    ]);
    if (samples.error || samples.count == null) throw new Error("Sample count unavailable");
    const ordered = sortIeltsTestsForCatalog(index.filter(t => {
      if (source === "sample" && !isSeedTestSlug(t.slug)) return false;
      if (source === "own" && isSeedTestSlug(t.slug)) return false;
      return !q || [t.title_vi, t.title_en ?? t.title_vi, t.slug, t.skill, t.module, t.description_vi]
        .join(" ").toLowerCase().includes(q);
    }));
    const start = (page - 1) * pageSize;
    const ids = ordered.slice(start, start + pageSize).map(t => t.id);
    let items: IeltsTest[] = [];
    if (ids.length) {
      const { data, error } = await db.from("ielts_tests")
        .select("id,slug,skill,module,title_vi,title_en,description_vi,description_en,duration_minutes,difficulty,is_published,is_daily_eligible,is_premium,seo_meta,created_at,test_data")
        .in("id", ids).limit(ids.length);
      if (error || !data) throw new Error("Test page unavailable");
      const byId = new Map(data.map(row => [row.id, mapAdminTestRow(row)]));
      items = ids.flatMap(id => byId.get(id) ?? []);
    }
    return { items, total: ordered.length, page, pageSize, sampleTotal: samples.count,
      sampleIds: items.filter(t => isSeedTestSlug(t.slug)).map(t => t.id) };
  }

  const all = readStore().ielts_tests;
  const filtered = all.filter((t) => {
    if (skill && t.skill !== skill) return false;
    if (mod && t.module !== mod) return false;
    if (published === "true" && !t.is_published) return false;
    if (published === "false" && t.is_published) return false;
    if (premium === "true" && !t.is_premium) return false;
    if (premium === "false" && t.is_premium) return false;
    if (source === "sample" && !isSeedTestSlug(t.slug)) return false;
    if (source === "own" && isSeedTestSlug(t.slug)) return false;
    if (q) {
      const hay = `${t.title_vi} ${t.title_en} ${t.slug} ${t.skill} ${t.module} ${t.description_vi}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  // Cambridge 21 → 10 (Test 1 → 4) first; every other test keeps newest-first order.
  const ordered = sortIeltsTestsForCatalog(filtered);
  const start = (page - 1) * pageSize;
  const items = ordered.slice(start, start + pageSize);
  return {
    items,
    total: ordered.length,
    page,
    pageSize,
    sampleIds: items.filter((t) => isSeedTestSlug(t.slug)).map((t) => t.id),
    sampleTotal: all.filter((t) => isSeedTestSlug(t.slug)).length,
  };
}

/**
 * Bulk-manage the built-in sample tests ("đề mẫu") in one click.
 * - `unpublish`: hide them from learners (safe, keeps learners' attempt history).
 * - `delete`: tombstone every sample slug FIRST (so the auto-seeder never re-inserts them),
 *   then delete the rows. NOTE: FK `ON DELETE CASCADE` also removes attempts/daily-exam rows
 *   that point to these sample tests — the admin UI warns about this before confirming.
 * Tests whose slug is not a sample slug are never touched.
 */
export async function bulkManageSampleTests(
  action: "unpublish" | "delete",
  actor: Pick<SessionUser, "id" | "email" | "role">
): Promise<{ ok: true; affected: number } | { ok: false; status: number; error: string }> {
  const sampleSlugs = [...SEED_TEST_SLUGS];

  if (!isSupabaseConfigured()) {
    let affected = 0;
    let affectedSlugs: string[] = [];
    if (action === "delete") {
      const tomb = await addDeletedSeedTestSlugs(sampleSlugs, actor.id);
      if (!tomb.ok) return { ok: false, status: 500, error: tomb.error };
    }
    updateStore((store) => {
      const targets = store.ielts_tests.filter((t) => isSeedTestSlug(t.slug));
      affected = targets.length;
      affectedSlugs = targets.map((t) => t.slug);
      if (action === "delete") {
        store.ielts_tests = store.ielts_tests.filter((t) => !isSeedTestSlug(t.slug));
      } else {
        for (const t of targets) t.is_published = false;
      }
    });
    await recordAuditLog({
      actor,
      action: action === "delete" ? "delete_test" : "unpublish_test",
      entityType: "ielts_test",
      entityLabel: "Đề mẫu",
      summary:
        action === "delete"
          ? `Xóa ${affected} đề mẫu có sẵn`
          : `Ẩn ${affected} đề mẫu có sẵn khỏi trang học viên`,
    });
    revalidateTestRoutes(affectedSlugs);
    return { ok: true, affected };
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return { ok: false, status: 503, error: "Thiếu kết nối Supabase Admin." };
  }

  const { data: rows, error: readError } = await admin
    .from("ielts_tests")
    .select("id, slug")
    .in("slug", sampleSlugs);
  if (readError) return { ok: false, status: 500, error: readError.message };
  const targets = (rows ?? []) as Array<{ id: string; slug: string }>;
  const ids = targets.map((r) => String(r.id));

  if (action === "delete") {
    // Tombstone ALL sample slugs (not only the rows present) so none of them comes back.
    const tomb = await addDeletedSeedTestSlugs(sampleSlugs, actor.id);
    if (!tomb.ok) {
      return {
        ok: false,
        status: 500,
        error: `Không thể ghi nhớ danh sách đề mẫu đã xóa nên đã dừng (tránh đề tự xuất hiện lại): ${tomb.error}`,
      };
    }
    if (ids.length > 0) {
      const { error } = await admin.from("ielts_tests").delete().in("id", ids);
      if (error) return { ok: false, status: 500, error: error.message };
    }
  } else if (ids.length > 0) {
    const { error } = await admin
      .from("ielts_tests")
      .update({ is_published: false })
      .in("id", ids);
    if (error) return { ok: false, status: 500, error: error.message };
  }

  await recordAuditLog({
    actor,
    action: action === "delete" ? "delete_test" : "unpublish_test",
    entityType: "ielts_test",
    entityLabel: "Đề mẫu",
    summary:
      action === "delete"
        ? `Xóa ${ids.length} đề mẫu có sẵn`
        : `Ẩn ${ids.length} đề mẫu có sẵn khỏi trang học viên`,
  });
  revalidateTestRoutes(targets.map((r) => r.slug));
  return { ok: true, affected: ids.length };
}

export async function getAdminTestById(id: string): Promise<IeltsTest | null> {
  if (!isSupabaseConfigured()) {
    return readStore().ielts_tests.find((t) => t.id === id) ?? null;
  }
  const admin = createSupabaseAdminClient();
  if (!admin) return null;
  const { data } = await admin
    .from("ielts_tests")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  return data ? mapAdminTestRow(data as Record<string, unknown>) : null;
}

function sanitizePassageIfHtml(passage?: string): string | undefined {
  if (!passage) return undefined;
  if (/<(?:p|div|h[1-6]|blockquote|li|br|ul|ol|strong|em|b|i|script|style|iframe)\b/i.test(passage)) {
    return sanitizeRichHtml(passage);
  }
  return passage;
}

function normalizeTestPayload(data: CmsTestFormInput) {
  const sections: TestSection[] = data.sections.map((s) => ({
    id: s.id,
    title: s.title,
    instruction: s.instruction || undefined,
    passage: sanitizePassageIfHtml(s.passage),
    audioUrl: s.audioUrl || undefined,
    audioScript: s.audioScript || undefined,
    diagramLabel: s.diagramLabel || undefined,
    diagramSvgType: s.diagramSvgType || undefined,
    diagramImageUrl: s.diagramImageUrl || undefined,
    headingBank:
      s.headingBank && s.headingBank.length > 0 ? s.headingBank : undefined,
    groups: (() => {
      const explicit = (s.groups ?? [])
        .filter((g) => !g.isAutoGenerated)
        .map((g) => {
          const { isAutoGenerated: _omit, diagram, ...persisted } = g;
          void _omit;
          return diagram ? {
            ...persisted,
            diagram: {
              ...diagram,
              imageUrl: diagram.imageUrl || undefined,
              label: diagram.label || undefined,
              alt: diagram.alt || undefined,
              caption: diagram.caption || undefined,
              hotspots: diagram.hotspots?.length ? diagram.hotspots : undefined,
            },
          } : persisted;
        });
      return explicit.length > 0 ? explicit : undefined;
    })(),
    questions: s.questions.map((q) => ({
      id: q.id,
      number: q.number,
      type: q.type,
      prompt: q.prompt,
      options: q.options && q.options.length > 0 ? q.options : undefined,
      correctAnswers: q.correctAnswers.map((a) => a.trim()).filter(Boolean),
      explanation_vi: q.explanation_vi || "",
      explanation_en: q.explanation_en ?? "",
      sectionRef: q.sectionRef || undefined,
      groupId: q.groupId || undefined,
    })),
  }));

  const questionCount =
    data.skill === "reading" || data.skill === "listening"
      ? sections.reduce((sum, s) => sum + s.questions.length, 0)
      : data.skill === "writing"
      ? data.writingExam?.tasks.length ?? 1
      : data.speakingExam
      ? countSpeakingQuestions(data.speakingExam)
      : (data.speakingPrompts?.part1.length ?? 0) +
        1 +
        (data.speakingPrompts?.part3.length ?? 0);

  const firstAudio = sections.find((s) => s.audioUrl)?.audioUrl ?? null;

  return {
    slug: slugifyVi(data.slug),
    skill: data.skill,
    module: data.module,
    title_vi: data.title_vi,
    title_en: data.title_en || data.title_vi,
    description_vi: data.description_vi || "",
    description_en: data.description_en || data.description_vi || "",
    duration_minutes: data.duration_minutes,
    difficulty: data.difficulty,
    audio_url: firstAudio,
    is_published: data.is_published,
    is_daily_eligible: data.is_daily_eligible,
    is_premium: data.is_premium,
    seo_meta: data.seo_meta ?? {},
    test_data: {
      questionCount,
      sections,
      writingExam: data.skill === "writing" ? data.writingExam : undefined,
      writingPrompt: data.skill === "writing" ? data.writingPrompt : undefined,
      speakingExam: data.skill === "speaking" ? data.speakingExam : undefined,
      speakingPrompts:
        data.skill === "speaking" ? data.speakingPrompts : undefined,
    },
    questionCount,
    sections,
  };
}

export async function createCmsTest(
  rawInput: unknown,
  actor: Pick<SessionUser, "id" | "email" | "role">
): Promise<
  { ok: true; test: IeltsTest } | { ok: false; status: number; error: string; validationErrors?: string[] }
> {
  const parsed = cmsTestFormSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: parsed.error.issues[0]?.message || "Dữ liệu đề thi không hợp lệ.",
    };
  }

  const normalized = normalizeTestPayload(parsed.data);

  if (normalized.is_published) {
    const check = validateTestForPublish({
      skill: normalized.skill,
      sections: normalized.sections,
      writingExam: normalized.test_data.writingExam,
      writingPrompt: normalized.test_data.writingPrompt,
      speakingExam: normalized.test_data.speakingExam,
      speakingPrompts: normalized.test_data.speakingPrompts,
    });
    if (!check.canPublish) {
      return {
        ok: false,
        status: 400,
        error: `Không thể xuất bản vì chưa đạt điều kiện kiểm tra tự động: ${check.errors[0]}`,
        validationErrors: check.errors,
      };
    }
  }

  if (!isSupabaseConfigured()) {
    const dup = readStore().ielts_tests.find((t) => t.slug === normalized.slug);
    if (dup) {
      return { ok: false, status: 409, error: `Slug "${normalized.slug}" đã tồn tại.` };
    }
    const created: IeltsTest = {
      id: `test-${Date.now()}`,
      slug: normalized.slug,
      skill: normalized.skill,
      module: normalized.module,
      title_vi: normalized.title_vi,
      title_en: normalized.title_en,
      description_vi: normalized.description_vi,
      description_en: normalized.description_en,
      duration_minutes: normalized.duration_minutes,
      difficulty: normalized.difficulty,
      questionCount: normalized.questionCount,
      is_published: normalized.is_published,
      is_daily_eligible: normalized.is_daily_eligible,
      is_premium: normalized.is_premium,
      seo_meta: normalized.seo_meta,
      sections: normalized.sections,
      writingExam: normalized.test_data.writingExam,
      writingPrompt: normalized.test_data.writingPrompt,
      speakingExam: normalized.test_data.speakingExam,
      speakingPrompts: normalized.test_data.speakingPrompts,
      created_at: new Date().toISOString(),
    };
    updateStore((store) => {
      store.ielts_tests.unshift(created);
    });
    await recordAuditLog({
      actor,
      action: "create_test",
      entityType: "ielts_test",
      entityId: created.id,
      entityLabel: created.title_vi,
      summary: `Tạo đề ${created.skill.toUpperCase()} "${created.title_vi}" (${created.questionCount} câu, ${created.is_published ? "Đã đăng" : "Nháp"})`,
    });
    revalidateTestRoutes([created.slug]);
    return { ok: true, test: created };
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return { ok: false, status: 503, error: "Thiếu kết nối Supabase Admin." };
  }

  const { data: dup } = await admin
    .from("ielts_tests")
    .select("id")
    .eq("slug", normalized.slug)
    .maybeSingle();
  if (dup) {
    return {
      ok: false,
      status: 409,
      error: `Slug "${normalized.slug}" đã được sử dụng bởi đề thi khác.`,
    };
  }

  const { data, error } = await admin
    .from("ielts_tests")
    .insert({
      slug: normalized.slug,
      skill: normalized.skill,
      module: normalized.module,
      title_vi: normalized.title_vi,
      title_en: normalized.title_en,
      description_vi: normalized.description_vi,
      description_en: normalized.description_en,
      duration_minutes: normalized.duration_minutes,
      difficulty: normalized.difficulty,
      audio_url: normalized.audio_url,
      test_data: normalized.test_data,
      is_published: normalized.is_published,
      is_daily_eligible: normalized.is_daily_eligible,
      is_premium: normalized.is_premium,
      seo_meta: normalized.seo_meta,
      created_by: actor.id,
    })
    .select("*")
    .single();

  if (error || !data) {
    return {
      ok: false,
      status: 500,
      error: error?.message ?? "Không thể lưu đề thi mới.",
    };
  }

  const test = mapAdminTestRow(data as Record<string, unknown>);
  await recordAuditLog({
    actor,
    action: "create_test",
    entityType: "ielts_test",
    entityId: test.id,
    entityLabel: test.title_vi,
    summary: `Tạo đề ${test.skill.toUpperCase()} "${test.title_vi}" (${test.questionCount} câu, ${test.is_published ? "Đã đăng" : "Nháp"})`,
  });
  revalidateTestRoutes([test.slug]);
  return { ok: true, test };
}

export async function updateCmsTest(
  id: string,
  rawInput: unknown,
  actor: Pick<SessionUser, "id" | "email" | "role">
): Promise<
  | { ok: true; test: IeltsTest; redirectCreated?: { from: string; to: string } }
  | { ok: false; status: number; error: string; validationErrors?: string[] }
> {
  const parsed = cmsTestFormSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: parsed.error.issues[0]?.message || "Dữ liệu đề thi không hợp lệ.",
    };
  }

  const existing = await getAdminTestById(id);
  if (!existing) {
    return { ok: false, status: 404, error: "Không tìm thấy đề thi." };
  }

  if (existing.listening) {
    return { ok: false, status: 409, error: "Chỉnh sửa đề Listening phiên bản 1 trong /admin/tests/listening." };
  }
  const normalized = normalizeTestPayload({
    ...parsed.data,
    writingExam:
      parsed.data.writingExam ??
      (parsed.data.skill === "writing" ? existing.writingExam : undefined),
    speakingExam:
      parsed.data.speakingExam ??
      (parsed.data.skill === "speaking" ? existing.speakingExam : undefined),
  });

  if (normalized.is_published) {
    const check = validateTestForPublish({
      skill: normalized.skill,
      sections: normalized.sections,
      writingExam: normalized.test_data.writingExam,
      writingPrompt: normalized.test_data.writingPrompt,
      speakingExam: normalized.test_data.speakingExam,
      speakingPrompts: normalized.test_data.speakingPrompts,
    });
    if (!check.canPublish) {
      return {
        ok: false,
        status: 400,
        error: `Không thể xuất bản vì chưa đạt điều kiện kiểm tra tự động: ${check.errors[0]}`,
        validationErrors: check.errors,
      };
    }
  }

  let redirectCreated: { from: string; to: string } | undefined;

  if (!isSupabaseConfigured()) {
    const clash = readStore().ielts_tests.find(
      (t) => t.slug === normalized.slug && t.id !== id
    );
    if (clash) {
      return { ok: false, status: 409, error: `Slug "${normalized.slug}" đã tồn tại.` };
    }
    const updated: IeltsTest = {
      ...existing,
      slug: normalized.slug,
      skill: normalized.skill,
      module: normalized.module,
      title_vi: normalized.title_vi,
      title_en: normalized.title_en,
      description_vi: normalized.description_vi,
      description_en: normalized.description_en,
      duration_minutes: normalized.duration_minutes,
      difficulty: normalized.difficulty,
      questionCount: normalized.questionCount,
      is_published: normalized.is_published,
      is_daily_eligible: normalized.is_daily_eligible,
      is_premium: normalized.is_premium,
      seo_meta: normalized.seo_meta,
      sections: normalized.sections,
      writingExam: normalized.test_data.writingExam,
      writingPrompt: normalized.test_data.writingPrompt,
      speakingExam: normalized.test_data.speakingExam,
      speakingPrompts: normalized.test_data.speakingPrompts,
    };
    updateStore((store) => {
      const idx = store.ielts_tests.findIndex((t) => t.id === id);
      if (idx !== -1) store.ielts_tests[idx] = updated;
    });
    if (existing.slug !== updated.slug) {
      redirectCreated = { from: `/tests/${existing.slug}`, to: `/tests/${updated.slug}` };
    }
    await recordAuditLog({
      actor,
      action: "update_test",
      entityType: "ielts_test",
      entityId: updated.id,
      entityLabel: updated.title_vi,
      summary: `Cập nhật đề "${updated.title_vi}" (${updated.questionCount} câu, ${updated.is_published ? "Đã đăng" : "Nháp"})`,
    });
    revalidateTestRoutes([existing.slug, updated.slug]);
    return { ok: true, test: updated, redirectCreated };
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return { ok: false, status: 503, error: "Thiếu kết nối Supabase Admin." };
  }

  if (existing.slug !== normalized.slug) {
    const { data: dup } = await admin
      .from("ielts_tests")
      .select("id")
      .eq("slug", normalized.slug)
      .neq("id", id)
      .maybeSingle();
    if (dup) {
      return {
        ok: false,
        status: 409,
        error: `Slug "${normalized.slug}" đã tồn tại.`,
      };
    }
  }

  const { data, error } = await admin
    .from("ielts_tests")
    .update({
      slug: normalized.slug,
      skill: normalized.skill,
      module: normalized.module,
      title_vi: normalized.title_vi,
      title_en: normalized.title_en,
      description_vi: normalized.description_vi,
      description_en: normalized.description_en,
      duration_minutes: normalized.duration_minutes,
      difficulty: normalized.difficulty,
      audio_url: normalized.audio_url,
      test_data: normalized.test_data,
      is_published: normalized.is_published,
      is_daily_eligible: normalized.is_daily_eligible,
      is_premium: normalized.is_premium,
      seo_meta: normalized.seo_meta,
    })
    .eq("id", id)
    .select("*")
    .single();

  if (error || !data) {
    return {
      ok: false,
      status: 500,
      error: error?.message ?? "Không thể cập nhật đề thi.",
    };
  }

  if (existing.slug !== normalized.slug) {
    const sourcePath = `/tests/${existing.slug}`;
    const destPath = `/tests/${normalized.slug}`;
    await admin
      .from("seo_redirects")
      .upsert(
        {
          source_path: sourcePath,
          destination_path: destPath,
          status_code: 301,
          is_active: true,
          created_by: actor.id,
        },
        { onConflict: "source_path" }
      )
      .then(({ error: redErr }) => {
        if (!redErr) {
          redirectCreated = { from: sourcePath, to: destPath };
          invalidateSeoRedirectCache();
        }
      });
  }

  const test = mapAdminTestRow(data as Record<string, unknown>);
  await recordAuditLog({
    actor,
    action: "update_test",
    entityType: "ielts_test",
    entityId: test.id,
    entityLabel: test.title_vi,
    summary: `Cập nhật đề "${test.title_vi}" (${test.questionCount} câu, ${test.is_published ? "Đã đăng" : "Nháp"})${
      redirectCreated ? ` + Redirect 301 ${redirectCreated.from} → ${redirectCreated.to}` : ""
    }`,
  });
  revalidateTestRoutes([existing.slug, test.slug]);
  return { ok: true, test, redirectCreated };
}

export async function duplicateCmsTest(
  id: string,
  actor: Pick<SessionUser, "id" | "email" | "role">
): Promise<
  { ok: true; test: IeltsTest } | { ok: false; status: number; error: string }
> {
  const existing = await getAdminTestById(id);
  if (!existing) {
    return { ok: false, status: 404, error: "Không tìm thấy đề thi để nhân bản." };
  }

  if (existing.listening) {
    return {
      ok: false,
      status: 409,
      error:
        "Đề Listening phiên bản 1 cần nhân bản/chỉnh sửa bằng cách nhập lại JSON tại /admin/tests/listening để giữ đủ audio và transcript.",
    };
  }

  const suffix = Date.now().toString().slice(-4);
  const nextSlug = `${slugifyVi(existing.slug).slice(0, 75)}-ban-sao-${suffix}`;
  const usedQuestionIds = new Set<string>();
  const clonedSections = existing.sections.map((s, sIdx) => {
    const nextSectionId = `${nextSlug}-s${sIdx + 1}`;
    const questionIdMap = new Map<string, string>();
    const groupIdMap = new Map<string, string>();

    const nextQuestions = s.questions.map((q, qIdx) => {
      let nextQId = `${nextSlug}-q${q.number}`;
      if (usedQuestionIds.has(nextQId)) {
        nextQId = `${nextSlug}-s${sIdx + 1}-q${q.number}-${qIdx + 1}`;
      }
      usedQuestionIds.add(nextQId);
      questionIdMap.set(q.id, nextQId);
      return {
        ...q,
        id: nextQId,
      };
    });

    const nextGroups = s.groups?.map((g, gIdx) => {
      const nextGId = `${nextSectionId}-g${gIdx + 1}`;
      groupIdMap.set(g.id, nextGId);
      return {
        ...g,
        id: nextGId,
        questionIds: g.questionIds.map((oldId) => questionIdMap.get(oldId) ?? oldId),
        diagram: g.diagram
          ? {
              ...g.diagram,
              hotspots: g.diagram.hotspots?.map((spot) => ({
                ...spot,
                questionId: spot.questionId
                  ? (questionIdMap.get(spot.questionId) ?? spot.questionId)
                  : spot.questionId,
              })),
            }
          : undefined,
      };
    });

    return {
      ...s,
      id: nextSectionId,
      groups: nextGroups,
      questions: nextQuestions.map((q) => ({
        ...q,
        groupId: q.groupId ? (groupIdMap.get(q.groupId) ?? q.groupId) : q.groupId,
      })),
    };
  });

  return createCmsTest(
    {
      slug: nextSlug,
      skill: existing.skill,
      module: existing.module,
      title_vi: `${existing.title_vi} (Bản sao)`,
      title_en: `${existing.title_en} (Copy)`,
      description_vi: existing.description_vi,
      description_en: existing.description_en,
      duration_minutes: existing.duration_minutes,
      difficulty: existing.difficulty,
      is_published: false,
      is_daily_eligible: false,
      is_premium: Boolean(existing.is_premium),
      seo_meta: existing.seo_meta ?? {},
      sections: clonedSections,
      writingExam: existing.writingExam,
      writingPrompt: existing.writingPrompt,
      speakingExam: existing.speakingExam,
      speakingPrompts: existing.speakingPrompts,
    },
    actor
  );
}

export async function deleteCmsTest(
  id: string,
  actor: Pick<SessionUser, "id" | "email" | "role">
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const existing = await getAdminTestById(id);
  if (!existing) {
    return { ok: false, status: 404, error: "Không tìm thấy đề thi." };
  }

  // Built-in sample tests are auto re-seeded by slug on every cold start; remember the
  // deletion FIRST so the sample does not silently come back ("không xóa được bài mẫu").
  if (isSeedTestSlug(existing.slug)) {
    const tomb = await addDeletedSeedTestSlugs([existing.slug], actor.id);
    if (!tomb.ok) {
      return {
        ok: false,
        status: 500,
        error: `Không thể ghi nhớ đề mẫu đã xóa nên đã dừng (tránh đề tự xuất hiện lại): ${tomb.error}`,
      };
    }
  }

  if (!isSupabaseConfigured()) {
    updateStore((store) => {
      store.ielts_tests = store.ielts_tests.filter((t) => t.id !== id);
    });
    await recordAuditLog({
      actor,
      action: "delete_test",
      entityType: "ielts_test",
      entityId: existing.id,
      entityLabel: existing.title_vi,
      summary: `Xóa đề thi "${existing.title_vi}" (/tests/${existing.slug})`,
    });
    revalidateTestRoutes([existing.slug]);
    return { ok: true };
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return { ok: false, status: 503, error: "Thiếu kết nối Supabase Admin." };
  }

  const { error } = await admin.from("ielts_tests").delete().eq("id", id);
  if (error) {
    return { ok: false, status: 500, error: error.message };
  }

  await recordAuditLog({
    actor,
    action: "delete_test",
    entityType: "ielts_test",
    entityId: existing.id,
    entityLabel: existing.title_vi,
    summary: `Xóa đề thi "${existing.title_vi}" (/tests/${existing.slug})`,
  });
  revalidateTestRoutes([existing.slug]);
  return { ok: true };
}
