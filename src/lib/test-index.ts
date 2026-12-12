import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

type Filters = {
  published?: boolean;
  premium?: boolean;
  skill?: string;
  module?: string;
  descending?: boolean;
  search?: string;
};

// Always finish the lightweight index, even if PostgREST caps a page below
// the requested size. Never return a truncated result on a failed page.
export async function readTestIndex<Row>(
  db: SupabaseClient, fields: string, filters: Filters = {}
): Promise<Row[]> {
  const rows: Row[] = [];
  for (;;) {
    let query = db.from("ielts_tests").select(fields, { count: "exact" })
      .order("created_at", { ascending: !filters.descending }).order("id")
      .range(rows.length, rows.length + 499);
    if (filters.published !== undefined) query = query.eq("is_published", filters.published);
    if (filters.premium !== undefined) query = query.eq("is_premium", filters.premium);
    if (filters.skill) query = query.eq("skill", filters.skill);
    if (filters.module) query = query.eq("module", filters.module);
    // A simple, literal search term can be pushed down. Use the original
    // substring match for punctuation, phrases across fields and enum names.
    const term = filters.search;
    if (term && /^[\p{L}\p{N}-]{1,100}$/u.test(term) &&
      !["academic", "general", "reading", "writing", "listening", "speaking"].some(v => v.includes(term))) {
      query = query.or(["slug", "title_vi", "title_en", "description_vi"]
        .map(field => field + ".ilike.*" + term + "*").join(","));
    }
    const { data, error, count } = await query;
    if (error || !data || count == null || (!data.length && rows.length < count)) {
      throw new Error("Test index unavailable");
    }
    rows.push(...(data as unknown as Row[]));
    if (rows.length >= count) return rows;
  }
}
