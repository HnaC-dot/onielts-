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

const BUILTIN_LEGAL_SLUGS = new Set([
  "privacy",
  "terms",
  "dmca",
  "disclaimers",
  "refund-policy",
  "faqs",
]);

export type DynamicRouteKind = "blog" | "writing" | "speaking" | "videos" | "legal";

export function matchPublicDynamicRoute(
  pathname: string
): { kind: DynamicRouteKind; slug: string } | null {
  const clean = pathname.replace(/\/+$/, "");
  const m = clean.match(/^\/(blog|writing|speaking|videos|legal)\/([a-z0-9-]+)$/i);
  if (!m) return null;
  const kind = m[1].toLowerCase() as DynamicRouteKind;
  const slug = m[2].toLowerCase();
  // Exclude static sub-hubs
  if (kind === "writing" && (slug === "exercises" || slug === "generator")) return null;
  if (kind === "speaking" && slug === "generator") return null;
  return { kind, slug };
}

async function queryPublicDynamicExistsStrict(
  kind: DynamicRouteKind,
  slug: string
): Promise<boolean> {
  if (kind === "legal" && BUILTIN_LEGAL_SLUGS.has(slug)) {
    return true;
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    const store = readStore();
    if (kind === "blog") {
      const nowIso = new Date().toISOString();
      return store.blog_posts.some(
        (p) =>
          p.slug.toLowerCase() === slug &&
          (p.status === "published" ||
            (p.status === "scheduled" && Boolean(p.scheduled_at && p.scheduled_at <= nowIso)))
      );
    }
    if (kind === "writing" || kind === "speaking") {
      return store.ielts_tests.some(
        (t) => t.slug.toLowerCase() === slug && t.skill === kind && t.is_published
      );
    }
    if (kind === "videos") {
      return store.learn_videos.some(
        (v) => v.slug.toLowerCase() === slug && v.is_published
      );
    }
    if (kind === "legal") {
      return (store.static_pages ?? []).some(
        (p) => p.slug.toLowerCase() === `legal/${slug}` && p.status === "published"
      );
    }
    return false;
  }

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (kind === "blog") {
    const nowIso = new Date().toISOString();
    const { data, error } = await supabase
      .from("blog_posts")
      .select("slug")
      .eq("slug", slug)
      .or(`status.eq.published,and(status.eq.scheduled,scheduled_at.lte.${nowIso})`)
      .abortSignal(AbortSignal.timeout(2500))
      .maybeSingle();
    if (error) throw new Error(error.message);
    return Boolean(data);
  }

  if (kind === "writing" || kind === "speaking") {
    const { data, error } = await supabase
      .from("ielts_tests")
      .select("slug")
      .eq("slug", slug)
      .eq("skill", kind)
      .eq("is_published", true)
      .abortSignal(AbortSignal.timeout(2500))
      .maybeSingle();
    if (error) throw new Error(error.message);
    return Boolean(data);
  }

  if (kind === "videos") {
    const { data, error } = await supabase
      .from("learn_videos")
      .select("slug")
      .eq("slug", slug)
      .eq("is_published", true)
      .abortSignal(AbortSignal.timeout(2500))
      .maybeSingle();
    if (error) throw new Error(error.message);
    return Boolean(data);
  }

  const { data, error } = await supabase
    .from("static_pages")
    .select("slug")
    .eq("slug", `legal/${slug}`)
    .eq("status", "published")
    .abortSignal(AbortSignal.timeout(2500))
    .maybeSingle();
  if (error) throw new Error(error.message);
  return Boolean(data);
}

/**
 * MASTER-055: Lightweight cached existence check before App Router streams `loading.tsx`,
 * ensuring missing `/blog/*`, `/writing/*`, `/speaking/*`, `/videos/*`, `/legal/*`
 * return genuine HTTP 404 + single `X-Robots-Tag: noindex, nofollow`.
 * Returns `undefined` on transient DB error so normal page rendering can handle recovery.
 */
export async function checkPublicDynamicRouteExists(
  pathname: string
): Promise<boolean | undefined> {
  const matched = matchPublicDynamicRoute(pathname);
  if (!matched) return true;
  try {
    return await withServerTtlCache(
      `catalog:public_exists:${matched.kind}:${matched.slug}`,
      () => queryPublicDynamicExistsStrict(matched.kind, matched.slug),
      300_000
    );
  } catch {
    return undefined;
  }
}
