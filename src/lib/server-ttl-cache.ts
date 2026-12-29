/**
 * Lightweight process-level TTL cache with in-flight promise coalescing for
 * public read-only Supabase queries (site_settings, appearance, SEO, catalog).
 *
 * Automatically bypassed in `NODE_ENV === "test"` so Vitest suites never leak
 * state across test cases.
 */

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const DEFAULT_TTL_MS = 300_000;
// POST-024: Keep per-instance RAM caching brief (<= 5s) so cross-Lambda
// revalidateTag() updates propagate rapidly instead of lingering up to 5 minutes
// behind unstable_cache, while still absorbing same-instance bursts via inflightMap.
const MAX_PROCESS_RAM_TTL_MS = 5_000;
const MAX_ENTRIES = 500;

const valueCache = new Map<string, CacheEntry<unknown>>();
const inflightMap = new Map<string, Promise<unknown>>();

function isCacheEnabled(): boolean {
  return process.env.NODE_ENV !== "test";
}

export async function withServerTtlCache<T>(
  key: string,
  loader: () => Promise<T>,
  ttlMs = DEFAULT_TTL_MS
): Promise<T> {
  if (!isCacheEnabled()) {
    return loader();
  }

  const effectiveTtlMs = Math.min(Math.max(0, ttlMs), MAX_PROCESS_RAM_TTL_MS);

  const now = Date.now();
  const cached = valueCache.get(key) as CacheEntry<T> | undefined;
  if (cached && cached.expiresAt > now) {
    // Refresh LRU order so hot global keys (appearance, SEO, catalog) are never evicted by per-slug entries
    valueCache.delete(key);
    valueCache.set(key, cached);
    return cached.value;
  }

  const existingInflight = inflightMap.get(key) as Promise<T> | undefined;
  if (existingInflight) {
    return existingInflight;
  }

  const promise = (async () => {
    try {
      const value = await loader();
      if (effectiveTtlMs > 0) {
        if (valueCache.size >= MAX_ENTRIES) {
          const oldest = valueCache.keys().next().value;
          if (oldest !== undefined) {
            valueCache.delete(oldest);
          }
        }
        valueCache.set(key, { value, expiresAt: Date.now() + effectiveTtlMs });
      }
      return value;
    } finally {
      inflightMap.delete(key);
    }
  })();

  inflightMap.set(key, promise);
  return promise;
}

export function invalidateServerCache(prefix?: string): void {
  if (!prefix) {
    valueCache.clear();
    return;
  }
  for (const key of valueCache.keys()) {
    if (key.startsWith(prefix)) {
      valueCache.delete(key);
    }
  }
}
