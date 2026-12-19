import "server-only";
import { unstable_cache } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import { readStore } from "./store";
import { withServerTtlCache } from "./server-ttl-cache";

interface PublicTestDestination { slug: string; pathname: string }

async function queryPublicTestDestinationStrict(
  url: string,
  key: string,
  slug: string
): Promise<PublicTestDestination | null> {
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

  // Throw on transient database failure so unstable_cache never caches transient errors.
  if (error) throw new Error(error.message || "Public test lookup failed");
  if (!data) return null;
  if (data.skill === "speaking" || data.skill === "writing") {
    const canonical = await supabase
      .from("ielts_catalog_cards")
      .select("slug")
      .eq("slug", data.slug)
      .abortSignal(AbortSignal.timeout(2500))
      .maybeSingle();
    if (canonical.data) return { slug: data.slug, pathname: `/${data.skill}/${data.slug}` };
  }
  return { slug: data.slug, pathname: `/tests/${data.slug}` };
}

async function queryPublicTestDestination(slug: string): Promise<PublicTestDestination | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    const test = readStore().ielts_tests.find((record) => record.slug === slug && record.is_published);
    if (!test) return null;
    const hub = test.skill === "speaking" && test.speakingExam ? "speaking" : test.writingExam ? "writing" : "tests";
    return { slug: test.slug, pathname: `/${hub}/${test.slug}` };
  }

  if (process.env.NODE_ENV !== "test" && typeof unstable_cache === "function") {
    try {
      const cached = unstable_cache(
        () => queryPublicTestDestinationStrict(url, key, slug),
        ["public-test-destination-v1", slug, url],
        { revalidate: 3600, tags: ["catalog-tests"] }
      );
      return await cached();
    } catch {
      // Fall through to direct lookup if Next Data Cache is unavailable
    }
  }
  return queryPublicTestDestinationStrict(url, key, slug);
}

export async function getPublicTestDestination(slug: string): Promise<PublicTestDestination | null | undefined> {
  const normalized = slug.trim();
  if (!normalized) return null;
  try {
    return await withServerTtlCache(
      `catalog:tests:public_slug:${normalized}`,
      () => queryPublicTestDestination(normalized),
      300_000
    );
  } catch {
    // Let the page's regular lookup handle a temporary database failure without caching undefined.
    return undefined;
  }
}
