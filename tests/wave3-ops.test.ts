import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { POST as speakingSubmit } from "@/app/api/speaking/submit/route";
import { POST as speakingEvaluate } from "@/app/api/speaking/evaluate/route";
import { POST as listening } from "@/app/api/admin/listening/route";
import { POST as media } from "@/app/api/admin/media/route";
import { POST as describeImage } from "@/app/api/writing/describe-image/route";
import { readBoundedBody, readJsonBody } from "@/lib/request-json";
import { getAdminDashboardSummary } from "@/lib/admin-auth";
import { listAdminUsers } from "@/lib/cms-system";
import { getUserAttemptReview } from "@/lib/progress-analytics";
import { generateVisionText } from "@/lib/ai";
import { logError } from "@/lib/logger";
import sitemap from "@/app/sitemap";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (f: unknown) => f, revalidatePath: vi.fn() }));
vi.mock("@/lib/logger", () => ({ logError: vi.fn(), logWarn: vi.fn() }));
vi.mock("@/lib/auth", () => ({
  LOCKED_ACCOUNT_CODE: "locked",
  getAuthState: async () => ({ user: { id: uid, role } }),
  getCurrentUser: async () => ({ id: uid, role }),
}));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: async () => ({ allowed: true }), getRequestClientKey: () => "mock" }));
vi.mock("@/lib/ai", () => ({ aiDeadline: () => Date.now() + 50_000, generateVisionText: vi.fn(async () => null), isGeminiConfigured: () => true }));
vi.mock("@/lib/writing-catalog", () => ({
  getWritingTestBySlug: async () => ({ slug: "test", tasks: [{
    imageUrl: "https://test.supabase.co/figure.png", promptParagraphs: ["Sales graph"],
  }] }),
}));
vi.mock("@/lib/supabase/server", () => ({
  isSupabaseConfigured: () => true, isServiceRoleConfigured: () => true,
  createSupabaseAdminClient: () => db, createSupabaseServerClient: async () => db,
}));
vi.mock("@/lib/db", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/db")>(),
  getIeltsTestSummaries: async () => [], getDailyExamState: async () => ({ leaderboard: [] }),
  getLearnVideos: async () => [], getDictationLessons: async () => [], getCourses: async () => [],
  getPronunciationSounds: async () => [], getWritingExercises: async () => [], getFeatureRequests: async () => [],
}));

const uid = "172f020a-eb2e-4958-9270-84fc268381bd";
const testId = "18756bcf-b8cd-46b9-86d7-d434f2c6dc02";
let role = "editor";
const requests: URL[] = [];
let reply: (url: URL, init: RequestInit) => Response;
const mockHttp: typeof fetch = async (input, init) => {
  const url = new URL(String(input));
  requests.push(url);
  return reply(url, init ?? {});
};
const db = createClient("https://mock.invalid", "mock-only", {
  global: { fetch: mockHttp }, auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
const post = (data: unknown) => new Request("https://mock.invalid", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
});
const sign = { action: "sign", name: "lecture.mp3", size: 25 * 1024 ** 2, mimeType: "audio/mpeg" };
const totals = {
  totalUsers: 1260, activePremiumUsers: 321, totalOrders: 4400, totalRevenueVnd: 3400000,
  paidOrders: 3250, totalTests: 1450, publishedTests: 1430, totalBlogPosts: 702, publishedBlogPosts: 700,
};
beforeEach(() => {
  vi.clearAllMocks();
  requests.length = 0;
  role = "editor";
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "mock-only-key");
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("Network disabled"); }));
  reply = () => Response.json([]);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("Signed CMS uploads", () => {
  it("refuses a learner before creating a Storage URL", async () => {
    role = "learner";
    expect((await media(post(sign))).status).toBe(403);
    expect(requests).toEqual([]);
  });
  it.each([
    [{ mimeType: "text/html" }, 400], [{ name: "clip.html" }, 400], [{ size: 0 }, 400],
    [{ size: sign.size + 1 }, 413], [{ name: "image.png", mimeType: "image/png" }, 413],
    [{ name: "file.pdf", mimeType: "application/pdf" }, 413], [{ folder: "../admin" }, 400],
    [{ name: "image.svg", mimeType: "image/svg+xml", size: 50 }, 400],
  ] as const)("rejects invalid declaration %j", async (patch, status) => {
    expect((await media(post({ ...sign, ...patch }))).status).toBe(status);
    expect(requests).toEqual([]);
  });
  async function issue() {
    reply = url => Response.json({ url: url.pathname + "?token=mock-token" });
    const response = await media(post(sign));
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.signedUrl).toContain("token=mock-token");
    expect(data.path).toMatch(/^general\/[0-9a-f-]+\.mp3$/);
    return data.ticket;
  }
  it("registers validated direct uploads without proxying the file", async () => {
    const ticket = await issue();
    const range = vi.fn(async () => new Response("ID3ABCDEFGHIJKLM", {
      status: 206, headers: { "Content-Range": "bytes 0-15/" + sign.size, "Content-Type": sign.mimeType },
    }));
    vi.stubGlobal("fetch", range);
    reply = (url, init) => url.pathname.endsWith("/media_assets")
      ? Response.json({ ...JSON.parse(String(init.body)), id: "asset" }) : Response.json([]);
    const res = await media(post({ action: "complete", ticket }));
    expect(await res.json()).toMatchObject({ ok: true, asset: { size_bytes: sign.size, uploaded_by: uid } });
    expect(range).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ headers: { Range: "bytes=0-15" } }));
  });
  it("refuses expired and modified tickets", async () => {
    vi.useFakeTimers();
    const ticket = await issue();
    expect((await media(post({ action: "complete", ticket: ticket + "x" }))).status).toBe(400);
    vi.advanceTimersByTime(901000);
    expect((await media(post({ action: "complete", ticket }))).status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("rejects content with invalid magic bytes", async () => {
    const ticket = await issue();
    vi.stubGlobal("fetch", async () => new Response("bad-data", { headers: {
      "Content-Length": String(sign.size), "Content-Type": sign.mimeType,
    } }));
    expect((await media(post({ action: "complete", ticket }))).status).toBe(400);
    expect(requests.some(url => url.pathname.endsWith("/media_assets"))).toBe(false);
  });
});

it.each([
  ["speaking/submit", speakingSubmit], ["speaking/evaluate", speakingEvaluate], ["listening", listening],
] as const)("refuses oversized %s requests before reading the body", async (_, route) => {
  const request = post({});
  request.headers.set("content-length", "4000001");
  expect((await route(request)).status).toBe(413);
  expect(request.bodyUsed).toBe(false);
  expect(requests).toEqual([]);
});

it("checks byte length before parsing and while streaming", async () => {
  const req = post({});
  req.headers.set("content-length", "4000001");
  const result = await readBoundedBody(req);
  expect(!result.ok && result.response.status).toBe(413);
  expect(req.bodyUsed).toBe(false);
  const chunked = await readJsonBody(post("ộ".repeat(100)), 200);
  expect(!chunked.ok && chunked.response.status).toBe(413);
});

describe("Server-side admin reporting", () => {
  beforeEach(() => {
    reply = (url, init) => {
      const name = url.pathname.split("/").pop();
      if (name === "get_admin_dashboard_aggregates") return Response.json(totals);
      if (name === "get_daily_ai_spend_usd") return Response.json(62.8);
      if (init.method === "HEAD") return new Response(null, { headers: { "Content-Range": "*/8600" } });
      if (name === "profiles") return Response.json([{ id: uid, full_name: "Old User" }], {
        headers: { "Content-Range": "550-550/701" },
      });
      return Response.json([]);
    };
  });
  it("uses aggregate RPCs and exact counts, never downloads profiles or orders on the dashboard", async () => {
    const result = await getAdminDashboardSummary();
    expect(result.counts).toMatchObject({ users: 1260, paidOrders: 3250, totalOrders: 4400,
      totalRevenueVnd: 3400000, aiCalls: 8600, totalAiCostUsd: 62.8 });
    expect(requests.some(u => u.pathname.endsWith("/orders"))).toBe(false);
    expect(requests.filter(u => u.pathname.endsWith("/profiles")).every(u => u.searchParams.get("select") === "id")).toBe(true);
  });
  it("searches past profile 500 with filters, deterministic order and exact count", async () => {
    const page = await listAdminUsers({ page: 23, pageSize: 25, q: "Old User", role: "learner", locked: "false", premium: "active" });
    const search = requests.find(u => u.searchParams.has("offset") && u.pathname.endsWith("/profiles"))!.searchParams;
    expect(search.get("offset")).toBe("550");
    expect(search.get("limit")).toBe("25");
    expect(search.getAll("or").join(" ")).toContain('full_name.ilike."*old user*"');
    expect(search.get("role")).toBe("eq.learner");
    expect(search.get("is_locked")).toBe("eq.false");
    expect(page.total).toBe(701);
    expect(page.items[0].id).toBe(uid);
    expect(page.stats.paidOrders).toBe(3250);
  });
});

describe("Sitemap integrity", () => {
  it("omits disallowed, private, noindex and duplicate lesson selectors without reading unused tables", async () => {
    reply = url => {
      const table = url.pathname.split("/").pop();
      if (table === "site_settings") return Response.json([{ key: "seo", value: { robotsDisallowPaths: ["/mentor"] } }]);
      if (table === "static_pages") return Response.json([{ slug: "progress" }, { slug: "demo/writing" }, { slug: "admin/hidden" }]);
      if (table === "courses") return Response.json([{ slug: "basic", lessons: [{ id: "a" }] }]);
      if (table === "blog_posts") return Response.json([{ slug: "hidden", seo_meta: { robotsIndex: false } }]);
      return Response.json([]);
    };
    const paths = (await sitemap()).map(entry => new URL(entry.url).pathname + new URL(entry.url).search);
    expect(paths).toContain("/courses/basic");
    expect(paths.filter(path => /^\/(admin|progress|mentor|demo|blog\/hidden)|\?lesson=/.test(path))).toEqual([]);
    expect(requests.some(url => /\/(conversation_topics|writing_exercises)$/.test(url.pathname))).toBe(false);
    expect(requests.find(url => url.pathname.endsWith("/courses"))?.searchParams.get("select")).toBe("slug,seo_meta");
  });
  it.each(["ielts_tests", "blog_posts", "courses"])("rejects partial %s data and logs the source", async table => {
    reply = url => url.pathname.endsWith("/" + table)
      ? Response.json({ message: "Temporary error" }, { status: 400 }) : Response.json([]);
    await expect(sitemap()).rejects.toThrow();
    expect(logError).toHaveBeenCalledWith("sitemap.source_failed", expect.any(Error), { source: table });
  });
  it("accepts successful empty sources and keeps published URLs", async () => {
    reply = url => Response.json(url.pathname.endsWith("/blog_posts") ? [{ slug: "news" }] : []);
    const urls = await sitemap();
    expect(urls.some(item => item.url.endsWith("/blog/news"))).toBe(true);
  });
});

it("uses the submission snapshot instead of grading against revised questions", async () => {
  const detail = { questionId: "q", acceptedAnswers: ["old"], type: "tfng", isCorrect: true };
  reply = url => Response.json(url.pathname.endsWith("test_attempts")
    ? { id: uid, test_id: testId, submission_result: { details: [detail] } }
    : { id: testId, slug: "revised", test_data: { sections: [] } });
  const result = await getUserAttemptReview(uid, "test", uid);
  expect(result?.questionDetails?.[0].acceptedAnswers).toEqual(["old"]);
  expect(requests.some(u => u.pathname.endsWith("band_conversion_tables"))).toBe(false);
});

it("labels a null vision response as fallback", async () => {
  vi.stubGlobal("fetch", async () => new Response("mock", { headers: { "content-type": "image/png" } }));
  const res = await describeImage(post({ testSlug: "test" }));
  expect(generateVisionText).toHaveBeenCalled();
  expect(await res.json()).toMatchObject({ description: "Sales graph", source: "fallback" });
});
