import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockLimit = vi.fn();

vi.mock("@upstash/redis", () => ({
  Redis: class MockRedis {
    constructor(public config: { url: string; token: string }) {}
  },
}));

vi.mock("@upstash/ratelimit", () => ({
  Ratelimit: class MockRatelimit {
    static slidingWindow = vi.fn(() => "sliding-window");
    limit = mockLimit;
  },
}));

import {
  checkRateLimit,
  isUpstashRateLimitConfigured,
  inMemoryBucketCountForTests,
  resetInMemoryRateLimitForTests,
} from "@/lib/rate-limit";

afterEach(() => {
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  delete process.env.KV_REST_API_URL;
  delete process.env.KV_REST_API_TOKEN;
  mockLimit.mockReset();
  resetInMemoryRateLimitForTests();
  vi.unstubAllEnvs();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("Phase 2 — Rate Limiter (Upstash Redis + In-Memory Fallback)", () => {
  it("uses in-memory sliding window when Upstash env vars are not set", async () => {
    expect(isUpstashRateLimitConfigured()).toBe(false);

    const r1 = await checkRateLimit("test-mem-key", 2, 60_000);
    const r2 = await checkRateLimit("test-mem-key", 2, 60_000);
    const r3 = await checkRateLimit("test-mem-key", 2, 60_000);

    expect(r1).toMatchObject({ allowed: true, remaining: 1, backend: "memory" });
    expect(r2).toMatchObject({ allowed: true, remaining: 0, backend: "memory" });
    expect(r3.allowed).toBe(false);
    expect(r3.remaining).toBe(0);
    expect(r3.retryAfterSec).toBeGreaterThanOrEqual(1);
    expect(r3.backend).toBe("memory");
  });

  it("uses Upstash Redis when UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are set", async () => {
    process.env.UPSTASH_REDIS_REST_URL = "https://example.upstash.io";
    process.env.UPSTASH_REDIS_REST_TOKEN = "mock-token";
    expect(isUpstashRateLimitConfigured()).toBe(true);

    mockLimit.mockResolvedValueOnce({
      success: true,
      remaining: 19,
      reset: Date.now() + 60_000,
    });
    const ok = await checkRateLimit("u:abc", 20, 60_000);
    expect(ok).toEqual({
      allowed: true,
      remaining: 19,
      retryAfterSec: 0,
      backend: "upstash",
    });

    mockLimit.mockResolvedValueOnce({
      success: false,
      remaining: 0,
      reset: Date.now() + 12_000,
    });
    const blocked = await checkRateLimit("u:abc", 20, 60_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSec).toBeGreaterThanOrEqual(1);
    expect(blocked.backend).toBe("upstash");
  });

  it("also accepts Vercel Upstash Marketplace KV_REST_API_URL and KV_REST_API_TOKEN", async () => {
    process.env.KV_REST_API_URL = "https://kv-example.upstash.io";
    process.env.KV_REST_API_TOKEN = "mock-kv-token";
    expect(isUpstashRateLimitConfigured()).toBe(true);

    mockLimit.mockResolvedValueOnce({
      success: true,
      remaining: 9,
      reset: Date.now() + 60_000,
    });
    const ok = await checkRateLimit("ip:1.2.3.4", 10, 60_000);
    expect(ok).toEqual({
      allowed: true,
      remaining: 9,
      retryAfterSec: 0,
      backend: "upstash",
    });
  });

  it("falls back safely to in-memory limiter if Upstash throws a network error", async () => {
    process.env.UPSTASH_REDIS_REST_URL = "https://example.upstash.io";
    process.env.UPSTASH_REDIS_REST_TOKEN = "mock-token";

    vi.stubEnv("NODE_ENV", "production");
    vi.useFakeTimers();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mockLimit.mockRejectedValue(new Error("ECONNRESET: mock-token"));

    const res = await checkRateLimit("u:fallback", 5, 60_000);
    expect(res.allowed).toBe(true);
    expect(res.backend).toBe("memory");
    await checkRateLimit("u:other", 5, 60_000);
    expect(warn).toHaveBeenCalledOnce();
    expect(JSON.parse(warn.mock.calls[0][0])).toMatchObject({
      level: "warn", event: "rate_limit.memory_fallback", reason: "redis_error",
    });
    expect(warn.mock.calls[0][0]).not.toContain("mock-token");
    vi.advanceTimersByTime(60_000);
    await checkRateLimit("u:other", 5, 60_000);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it("caps live buckets at 5000 and evicts the oldest keys first", async () => {
    vi.useFakeTimers();
    let peak = 0;
    for (let i = 0; i < 6200; i++) {
      await checkRateLimit("live-" + i, 1, 60_000);
      peak = Math.max(peak, inMemoryBucketCountForTests());
    }
    expect(peak).toBe(5000);
    expect((await checkRateLimit("live-1200", 1)).allowed).toBe(false);
    expect((await checkRateLimit("live-1199", 1)).allowed).toBe(true);
    expect(inMemoryBucketCountForTests()).toBe(5000);
  });

  it("cleans expired buckets without dropping older long-window limits", async () => {
    vi.useFakeTimers();
    await checkRateLimit("long", 1, 60_000);
    for (let i = 0; i < 4999; i++) await checkRateLimit("short-" + i, 1, 1000);
    vi.advanceTimersByTime(1001);
    await checkRateLimit("new", 1, 1000);
    expect(inMemoryBucketCountForTests()).toBe(2);
    expect((await checkRateLimit("long", 1, 60_000)).allowed).toBe(false);
  });
});
