import "server-only";
import { createClient } from "@supabase/supabase-js";
import { readStore } from "./store";
import { withServerTtlCache } from "./server-ttl-cache";

async function queryPublishedTestSlug(slug: string): Promise<boolean | undefined> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    return readStore().ielts_tests.some((test) => test.slug === slug && test.is_published);
  }

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase
    .from("ielts_tests")
    .select("id")
    .eq("slug", slug)
    .eq("is_published", true)
    .abortSignal(AbortSignal.timeout(2500))
    .maybeSingle();

  // Let the page's regular lookup handle a temporary database failure.
  return error ? undefined : Boolean(data);
}

export async function isPublishedTestSlug(slug: string): Promise<boolean | undefined> {
  const normalized = slug.trim();
  if (!normalized) return false;
  return withServerTtlCache(
    `public_slug:${normalized}`,
    () => queryPublishedTestSlug(normalized),
    30_000
  );
}
