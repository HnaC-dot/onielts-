import "server-only";
import { createClient } from "@supabase/supabase-js";
import { readStore } from "./store";
import { withServerTtlCache } from "./server-ttl-cache";

interface PublicTestDestination { slug: string; pathname: string }

async function queryPublicTestDestination(slug: string): Promise<PublicTestDestination | null | undefined> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    const test = readStore().ielts_tests.find((record) => record.slug === slug && record.is_published);
    if (!test) return null;
    const hub = test.skill === "speaking" && test.speakingExam ? "speaking" : test.writingExam ? "writing" : "tests";
    return { slug: test.slug, pathname: `/${hub}/${test.slug}` };
  }

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase
    .from("ielts_tests")
    .select("slug,skill")
    .eq("slug", slug)
    .eq("is_published", true)
    .abortSignal(AbortSignal.timeout(2500))
    .maybeSingle();

  // Let the page's regular lookup handle a temporary database failure.
  if (error) return undefined;
  if (!data) return null;
  if (data.skill === "speaking" || data.skill === "writing") {
    const canonical = await supabase.from("ielts_catalog_cards")
      .select("slug").eq("slug", data.slug)
      .abortSignal(AbortSignal.timeout(2500)).maybeSingle();
    if (canonical.data) return { slug: data.slug, pathname: `/${data.skill}/${data.slug}` };
  }
  return { slug: data.slug, pathname: `/tests/${data.slug}` };
}

export async function getPublicTestDestination(slug: string): Promise<PublicTestDestination | null | undefined> {
  const normalized = slug.trim();
  if (!normalized) return null;
  return withServerTtlCache(
    `public_slug:${normalized}`,
    () => queryPublicTestDestination(normalized),
    30_000
  );
}

export async function isPublishedTestSlug(slug: string): Promise<boolean | undefined> {
  const destination = await getPublicTestDestination(slug);
  return destination === undefined ? undefined : destination !== null;
}
