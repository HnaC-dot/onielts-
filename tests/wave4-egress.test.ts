import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { getPlatformCounts } from "@/lib/platform-stats";
import { readTestIndex } from "@/lib/test-index";
import { listAdminTests, adminTestCard } from "@/lib/cms-tests";
import { getDailyExamCalendarMonth } from "@/lib/cms-daily-exam";
import { getAdminAnonymousAnalytics } from "@/lib/progress-analytics";
import { getLearnVideos, getLearnVideoBySlug } from "@/lib/db";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn, revalidatePath: vi.fn() }));
vi.mock("@/lib/admin-auth", () => ({ recordAuditLog: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  isSupabaseConfigured: () => true, createSupabaseAdminClient: () => db,
  createSupabaseServerClient: () => db,
}));
vi.mock("@/lib/logger", () => ({ logError: vi.fn() }));

type RequestInfo = { table: string; params: URLSearchParams; method: string };
let answer: (call: RequestInfo) => Response;
const calls: RequestInfo[] = [];
const db = createClient("https://mock.invalid", "mock-only", {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: async (input, init) => {
    const url = new URL(String(input));
    const call = { table: url.pathname.split("/").at(-1)!, params: url.searchParams, method: init?.method ?? "GET" };
    calls.push(call);
    return answer(call);
  } },
});
const rows = (data: unknown[], total = data.length) => Response.json(data, {
  headers: { "Content-Range": "*/" + total },
});
const entry = (id: string) => ({ id, title_vi: "Mock " + id, title_en: "", slug: "item-" + id,
  skill: "reading", module: "academic", is_published: true, is_premium: false });
beforeEach(() => {
  calls.length = 0;
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("No network"); }));
  answer = () => rows([]);
});
afterEach(() => vi.unstubAllGlobals());

it("keeps global Cambridge order over page boundaries, with only one page of full exams", async () => {
  const tests = Array.from({ length: 788 }, (_, i) => entry(String(i)));
  tests[787].title_vi = "Cambridge IELTS 21 Test 1";
  answer = ({ method, params }) => {
    if (method === "HEAD") return rows([], 3);
    if (params.has("id")) return rows(tests.filter(t => ["787", "0", "1", "2", "3"].includes(t.id)));
    const start = Number(params.get("offset"));
    return rows(tests.slice(start, start + 500), tests.length);
  };
  const page = await listAdminTests({ pageSize: 5, skill: "reading", published: "true" });
  expect(page.total).toBe(788);
  expect(page.sampleTotal).toBe(3);
  expect(page.items.map(t => t.id)).toEqual(["787", "0", "1", "2", "3"]);
  const index = calls.filter(c => c.method === "GET" && !c.params.has("id"));
  expect(index.map(c => c.params.get("offset"))).toEqual(["0", "500"]);
  for (const c of index) {
    expect(c.params.get("skill")).toBe("eq.reading");
    expect(c.params.get("is_published")).toBe("eq.true");
    expect(c.params.get("select")).not.toContain("test_data");
  }
  const detail = calls.filter(c => c.params.get("select")?.includes("test_data"));
  expect(detail).toHaveLength(1);
  expect(detail[0].params.get("id")).toBe("in.(787,0,1,2,3)");
  const card = adminTestCard(page.items[0]);
  expect(card.check.canPublish).toBe(false);
  expect(card).not.toHaveProperty("sections");
});

it("finds an older literal search match without interpolating filter syntax", async () => {
  const target = { ...entry("555"), title_vi: "demo,*(old)" };
  answer = ({ method, params }) => method === "HEAD" ? rows([]) :
    params.has("id") ? rows([target]) : params.get("offset") === "0"
      ? rows([entry("0")], 2) : rows([target], 2);
  const page = await listAdminTests({ q: "demo,*(old)" });
  expect(page.items[0].id).toBe("555");
  expect(calls.every(c => !c.params.has("or"))).toBe(true);
});

it("refuses a partial index when a later page fails", async () => {
  answer = ({ params }) => params.get("offset") === "0" ? rows([entry("1")], 2) :
    Response.json({ message: "error" }, { status: 400 });
  await expect(readTestIndex(db, "slug")).rejects.toThrow("index unavailable");
});

it("reads counts using HEAD and narrow published metadata, filtering hidden demo exams", async () => {
  answer = ({ table }) => table === "ielts_tests" ? rows([
    { ...entry("1"), question_count: "40" }, { ...entry("2"), skill: "writing", question_count: "2" },
    { ...entry("3"), slug: "custom-reading-demo-04", question_count: "12" },
  ]) : rows([], 11);
  expect(await getPlatformCounts()).toMatchObject({
    publishedTestCount: 2, readingTestCount: 1, writingTestCount: 1,
    totalObjectiveQuestions: 40, videoCount: 11, blogPostCount: 11,
  });
  expect(calls.filter(c => c.method === "HEAD")).toHaveLength(7);
  expect(calls.find(c => c.table === "blog_posts")?.params.get("or")).toContain("scheduled_at.lte.");
  expect(calls.find(c => c.table === "ielts_tests")?.params.get("select")).toBe("slug,skill,question_count:test_data->>questionCount");
});

it("keeps video transcript on detail only", async () => {
  const video = { ...entry("x"), transcript: [{ en: "sample" }] };
  answer = ({ params }) => params.has("slug") ? Response.json(video) : rows([entry("x")]);
  expect((await getLearnVideos())[0].transcript).toEqual([]);
  expect((await getLearnVideoBySlug("item-x"))?.transcript).toEqual(video.transcript);
  expect(calls[0].params.get("select")).not.toMatch(/transcript|\*/);
  expect(calls[0].params.get("is_published")).toBe("eq.true");
  expect(calls[1].params.get("slug")).toBe("eq.item-x");
});

it("loads only a legacy first array for irregular daily numbering", async () => {
  answer = ({ table, params }) => table !== "ielts_tests" ? rows([]) :
    params.has("id") ? rows([{ id: "2", questions: [{}, {}] }]) : rows([
      { ...entry("1"), first: "1", last: "13", next: "14" },
      { ...entry("2"), first: "14", last: "15" }, { ...entry("3"), skill: "speaking" },
    ]);
  const calendar = await getDailyExamCalendarMonth(2026, 12);
  expect(calendar.eligibleTests.map(t => t.firstSectionCount)).toEqual([13, 2]);
  const queries = calls.filter(c => c.table === "ielts_tests");
  expect(queries).toHaveLength(2);
  expect(queries[1].params.get("id")).toBe("in.(2)");
  expect(queries[1].params.get("select")).toBe("id,questions:test_data->sections->0->questions");
});

it("hydrates only the top 20 questions and 15 test labels in two bounded queries", async () => {
  const tests = Array.from({ length: 32 }, (_, i) => entry("id" + i));
  answer = ({ table, params }) => {
    if (table === "test_attempts") return rows(tests.map(t => ({ test_id: t.id, skill: "reading" })));
    if (table === "test_attempt_answers") return rows(tests.slice(10).map(t =>
      ({ test_id: t.id, question_number: 1, question_type: "short_answer", is_correct: false })));
    if (table === "ielts_tests") {
      const ids = params.get("id")!.slice(4, -1).split(",");
      return rows(tests.filter(t => ids.includes(t.id)).map(t => ({
        ...t, sections: [{ questions: [{ number: 1, prompt: "sample question" }] }],
      })));
    }
    return rows([]);
  };
  const report = await getAdminAnonymousAnalytics();
  expect(report.topTests).toHaveLength(15);
  expect(report.topTests[0].testTitle).toBe("Mock id0");
  expect(report.hardestQuestions).toHaveLength(20);
  expect(report.hardestQuestions[0].promptSnippet).toBe("sample question");
  const lookups = calls.filter(c => c.table === "ielts_tests");
  expect(lookups).toHaveLength(2);
  expect(lookups.every(c => c.params.has("id") && c.params.get("select") !== "*")).toBe(true);
});
