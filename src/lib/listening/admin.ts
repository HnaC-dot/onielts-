import "server-only";
import { randomUUID } from "node:crypto";
import { revalidatePath, revalidateTag } from "next/cache";
import { invalidateServerCache } from "@/lib/server-ttl-cache";
import { recordAuditLog } from "../admin-auth";
import { readStore, updateStore } from "../store";
import { createSupabaseAdminClient, isSupabaseConfigured } from "../supabase/server";
import type { ListeningMetadata, SessionUser } from "../types";
import { toListeningTest, type ListeningImport } from "./schema";

type Actor = Pick<SessionUser, "id" | "email" | "role">;
export async function listListeningImports() {
  if (!isSupabaseConfigured()) return readStore().ielts_tests.filter(t => t.skill === "listening")
    .map(t => ({ id: t.id, slug: t.slug, title: t.title_en, published: t.is_published, ...(t.listening ?? {}) }));
  const admin = createSupabaseAdminClient();
  if (!admin) throw new Error("Missing service role");
  const items = [];
  for (let offset = 0;; offset += 100) {
    const { data, error } = await admin.from("ielts_tests")
      .select("id,slug,title_en,is_published,listening:test_data->listening").eq("skill", "listening").order("id").range(offset, offset + 99);
    if (error) throw error;
    items.push(...data.map(r => ({ id: r.id, slug: r.slug, title: r.title_en, published: r.is_published, ...(r.listening as unknown as ListeningMetadata | null) })));
    if (data.length < 100) return items;
  }
}

export async function readListeningSource(id: string) {
  if (!isSupabaseConfigured()) return readStore().ielts_tests.find(t => t.id === id && t.skill === "listening")?.listeningImport ?? null;
  const client = createSupabaseAdminClient();
  if (!client) throw new Error("Missing service role");
  const { data, error } = await client.from("ielts_tests").select("source:test_data->listeningImport").eq("id", id).eq("skill", "listening").maybeSingle();
  if (error) throw error;
  return data?.source ?? null;
}

export async function saveListeningImport(source: ListeningImport, update: boolean, actor: Actor) {
  const test = toListeningTest(source);
  let id: string | null = null;
  if (isSupabaseConfigured()) {
    const client = createSupabaseAdminClient();
    if (!client) throw new Error("Missing service role");
    const {data, error} = await client.rpc("import_listening_test", {
      payload: {
        slug: test.slug, module: test.module, title_vi: test.title_vi, title_en: test.title_en,
        duration_minutes: test.duration_minutes, difficulty: test.difficulty,
        test_data: { sections: test.sections, questionCount: test.questionCount, listening: test.listening, listeningImport: source },
      },
      update_existing: update, actor: actor.id,
    });
    if (error) throw new Error(error.code === "23505" ? "Duplicate test ID" : error.message);
    id = data as string | null;
  } else {
    updateStore(store => {
      const existing = store.ielts_tests.find(t => t.slug === test.slug);
      if (existing && !update) return;
      if (existing && (existing.skill !== "listening" || (existing.listening && existing.listening.sourceId !== source.id))) throw new Error("Conflicting slug or source ID");
      if (store.ielts_tests.some(t => t.slug !== test.slug && t.listening?.sourceId === source.id)) throw new Error("Duplicate test ID");
      if (existing && JSON.stringify(existing.listeningImport) === JSON.stringify(source)) { id = existing.id; return; }
      id = existing?.id ?? randomUUID();
      const row = { ...existing, ...test, id, listeningImport: source, created_at: existing?.created_at ?? test.created_at };
      if (existing) store.ielts_tests[store.ielts_tests.indexOf(existing)] = row;
      else store.ielts_tests.push(row);
    });
  }
  if (id) {
    invalidateServerCache("catalog:tests:");
    invalidateServerCache(`public_slug:${test.slug}`);
    await recordAuditLog({ actor, action: "import_listening_test", entityType: "ielts_test", entityId: id, entityLabel: test.title_en, summary: test.slug }).catch(() => {});
    try {
      revalidateTag("catalog-tests", { expire: 0 });
      revalidatePath("/tests");
      revalidatePath(`/tests/${test.slug}`);
    } catch {
      // ignore outside Next request context
    }
  }
  return id;
}

export async function publishListeningImport(id: string, published: boolean, source: ListeningImport, actor: Actor) {
  if (isSupabaseConfigured()) {
    const client = createSupabaseAdminClient();
    if (!client) throw new Error("Missing service role");
    const {data, error} = await client.rpc("publish_listening_test", { test_id: id, published, expected_source: source });
    if (error) throw error;
    if (!data) return false;
  } else {
    const saved = updateStore(store => {
      const test = store.ielts_tests.find(t => t.id === id && t.listeningImport);
      if (!test || JSON.stringify(test.listeningImport) !== JSON.stringify(source)) return false;
      test.is_published = published;
      return true;
    });
    if (!saved) return false;
  }
  invalidateServerCache("catalog:tests:");
  invalidateServerCache("public_slug:");
  await recordAuditLog({ actor, action: "publish_listening_test", entityType: "ielts_test", entityId: id,
    entityLabel: id, summary: published ? "Published" : "Draft" }).catch(() => {});
  try {
    revalidateTag("catalog-tests", { expire: 0 });
    revalidatePath("/tests");
    revalidatePath("/sitemap.xml");
    revalidatePath("/tests/[slug]", "page");
  } catch {
    // ignore outside Next request context
  }
  return true;
}
