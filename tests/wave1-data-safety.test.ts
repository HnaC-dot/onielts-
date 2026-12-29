import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DELETE as clearHistory } from "@/app/api/progress/route";
import { POST as writing } from "@/app/api/writing/submit/route";
import { POST as speaking } from "@/app/api/speaking/submit/route";
import { POST as mentor } from "@/app/api/mentor/chat/route";
import { releaseAiQuotaRecord } from "@/lib/db";
import { logError } from "@/lib/logger";
import { clearConfirmedWritingDraft, submitWritingTest } from "@/lib/writing-service";
import { saveSpeakingDraft, submitSpeakingAnswer } from "@/lib/speaking-service";
import { readSubmissionReceipt } from "@/lib/submission-receipt";
import type { WritingTest } from "@/lib/writing.types";
import type { SpeakingTest } from "@/lib/speaking.types";
import writingSample from "@/lib/writing-test.sample.json";
import speakingSample from "@/lib/speaking-test.sample.json";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({
  getCurrentUser: async () => ({ id: "172f020a-eb2e-4958-9270-84fc268381bd", role: "learner" }),
}));
vi.mock("@/lib/admin-auth", () => ({ verifySameOrigin: () => true }));
vi.mock("@/lib/logger", () => ({ logError: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({
  getRequestClientKey: () => "test",
  checkRateLimit: async () => ({ allowed: true }),
}));
vi.mock("@/lib/writing-catalog", () => ({ getWritingTestBySlug: async () => writingSample }));
vi.mock("@/lib/speaking-catalog", () => ({ getSpeakingTestBySlug: async () => speakingSample }));
vi.mock("@/lib/azure-speech", () => ({
  isAzureSpeechConfigured: () => true,
  assessPronunciationWithAzure: async () => ({
    transcript: "I usually walk to school every day", pronunciationBand: 7,
    accuracyScore: 80, fluencyScore: 80, completenessScore: 95, prosodyScore: null,
    words: [], weakSummary: [],
  }),
}));

// Exercise the real gateway, quota, persistence and history code against a PostgREST double.
type Row = Record<string, unknown>;
const logs: Row[] = [];
const inserts: Row[][] = [];
const deletions: string[] = [];
let failTable = "";
let omitId = false;
const dailyFilters = vi.fn();
const db = {
  rpc: vi.fn(async (name: string, params: Row) => {
    if (name === "bump_user_streak_atomic") {
      return { data: [{ streak_count: 1, last_active_date: params.p_vn_today, changed: true }], error: null };
    }
    if (name === "claim_ai_submit_lock") {
      return { data: [{ state: "acquired" }], error: null };
    }
    if (name === "complete_ai_submit_lock" || name === "release_ai_submit_lock") {
      return { data: null, error: null };
    }
    const id = crypto.randomUUID();
    logs.push({ id, status: "reserved", quota_bucket: params.p_quota_bucket,
      feature: params.p_feature, created_at: new Date().toISOString() });
    return { data: { allowed: true, reservation_id: id, used: 1 }, error: null };
  }),
  from: vi.fn((table: string) => {
    let action = "select";
    let values: Row[] = [];
    const filters: Row = {};
    const query = {
      select: () => query, maybeSingle: () => query, single: () => query,
      gte: () => query, or: () => query, in: () => query,
      lt: (key: string, value: string) => { if (table === "daily_exam_attempts") dailyFilters(key, value); return query; },
      neq: (key: string, value: string) => { if (table === "daily_exam_attempts") dailyFilters(key, value); return query; },
      eq: (key: string, value: unknown) => { filters[key] = value; return query; },
      insert: (rows: Row | Row[]) => {
        action = "insert";
        values = Array.isArray(rows) ? rows : [rows];
        return query;
      },
      update: (row: Row) => { action = "update"; values = [row]; return query; },
      delete: () => { action = "delete"; deletions.push(table); return query; },
      then(resolve: (reply: unknown) => void) {
        if (table === failTable) {
          resolve({ error: { code: "42501", message: "denied by mock DB" }, data: null });
          return;
        }
        let data: unknown = table === "daily_exams" ? { id: "today" } : null;
        if (table === "ai_usage_logs") {
          if (action === "insert") logs.push({ ...values[0], created_at: new Date().toISOString() });
          if (action === "update") {
            for (const row of logs) {
              if (Object.entries(filters).every(([key, value]) => row[key] === value)) Object.assign(row, values[0]);
            }
          }
          data = logs.filter(row => row.status !== "released");
        } else if (action === "insert") {
          inserts.push(values);
          const rows = values.map(row => ({ ...row, id: omitId ? null : crypto.randomUUID() }));
          data = table === "speaking_submissions" ? rows[0] : rows;
        }
        resolve({ data, error: null });
      },
    };
    return query;
  }),
};
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseAdminClient: () => db,
  createSupabaseServerClient: async () => db,
  isSupabaseConfigured: () => true,
}));

const criterion = { score: 7, comment: "A clear and relevant response." };
const aiReply = () => Response.json({
  usage: { prompt_tokens: 100, completion_tokens: 50 },
  choices: [{ message: { content: JSON.stringify({
    vocabularyComplexity: "B2", vocabularyRepetition: "Low", grammarMistakes: 0,
    polishedTranscript: "I walk to school.",
    criteria: {
      taskResponse: criterion, coherenceCohesion: criterion, lexicalResource: criterion,
      grammaticalRangeAccuracy: criterion, fluencyCoherence: criterion, pronunciation: criterion,
    },
  }) } }],
});
const provider = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => aiReply());
const essay = "I think that schools should provide more space for active learning.";
const writingBody = {
  testSlug: writingSample.slug, elapsedSeconds: 12,
  answers: [{ partNumber: 1 as const, essay }, { partNumber: 2 as const, essay }],
};
const post = (payload: unknown) => new Request("https://test.invalid", {
  method: "POST", body: JSON.stringify(payload),
});
const del = (body?: string) => clearHistory(new Request("https://test.invalid", { method: "DELETE", body }));

function startSpeaking() {
  const audioBlob = new Blob(["test audio"], { type: "audio/wav" });
  const form = new FormData();
  form.set("testSlug", speakingSample.slug);
  form.set("questionNumber", "1");
  form.set("audio", audioBlob, "answer.wav");
  const pending = speaking(new Request("https://test.invalid", { method: "POST", body: form }));
  return { audioBlob, pending };
}

beforeEach(() => {
  logs.length = inserts.length = deletions.length = 0;
  failTable = "";
  omitId = false;
  vi.clearAllMocks();
  provider.mockReset();
  vi.stubEnv("DEEPSEEK_API_KEY", "mock-only");
  vi.stubEnv("AI_DAILY_BUDGET_USD", "");
  vi.stubEnv("AI_DAILY_COST_ALERT_USD", "");
  vi.stubGlobal("fetch", provider);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("History deletion", () => {
  it.each([undefined, "{", "null", "[]", "{}", '"all"', '{"scope":"all"}', '{"scope":"all","confirm":"true"}'])(
    "rejects unconfirmed or malformed body %s without DB access", async body => {
      expect((await del(body)).status).toBe(400);
      expect(db.from).not.toHaveBeenCalled();
    }
  );
  it("keeps today's Daily attempt on a confirmed full reset", async () => {
    expect((await del('{"scope":"all","confirm":true}')).status).toBe(200);
    // MASTER-063: Full reset clears secondary learning & draft tables alongside core attempts
    expect(deletions).toEqual([
      "test_attempts",
      "writing_submissions",
      "speaking_submissions",
      "user_mistake_mastery",
      "test_session_drafts",
      "youtube_dictation_progress",
      "ai_conversations",
      "course_progress",
      "daily_exam_attempts",
    ]);
    expect(dailyFilters).toHaveBeenCalledWith("daily_exam_id", "today");
    expect(dailyFilters).toHaveBeenCalledWith("started_at", expect.stringMatching(/T00:00:00\+07:00$/));
  });
  it("accepts a single scope without all confirmation", async () => {
    expect((await del('{"scope":"writing"}')).status).toBe(200);
    expect(deletions).toEqual(["writing_submissions"]);
  });
  it.each(["daily_exams", "test_attempts", "writing_submissions", "speaking_submissions", "daily_exam_attempts", "profiles"])(
    "reports %s failures and stops", async table => {
      failTable = table;
      const response = await del('{"scope":"all","confirm":true}');
      expect(response.status).toBe(403);
      expect(logError).toHaveBeenCalledWith("progress.clear_failed", expect.any(Error), expect.objectContaining({code: "42501"}));
      if (table === "daily_exams") expect(deletions).toEqual([]);
      if (table === "test_attempts") expect(deletions).toEqual(["test_attempts"]);
    }
  );
});

describe("Saving grades and charging once", () => {
  it.each([1, 2])("uses one quota and records %i task costs", async count => {
    const res = await writing(post({ ...writingBody, answers: writingBody.answers.slice(0, count) }));
    const data = await res.json();
    expect(data).toMatchObject({ persisted: true, submissionId: expect.any(String), usage: { used: 1 } });
    expect(data.submissionIds).toHaveLength(count);
    expect(inserts).toHaveLength(1);
    expect(inserts[0]).toHaveLength(count);
    expect(db.rpc.mock.calls.filter(([fn]) => fn === "reserve_ai_quota_atomic")).toHaveLength(1);
    expect(logs.filter(row => row.quota_bucket === "writing_eval")).toHaveLength(1);
    expect(logs.filter(row => row.total_tokens === 150 && Number(row.estimated_cost_usd) > 0)).toHaveLength(count);
    await releaseAiQuotaRecord(String(logs[0].id));
    expect(logs[0].status).toBe("completed");
  });

  it.each([1, 2])("releases an unfinished grade if task %i fails, retaining the successful cost", async part => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    provider.mockImplementation(async (_, init) => String(init.body).includes("Writing Task " + part)
      ? Response.json({}, { status: 502 }) : aiReply());
    const response = await writing(post(writingBody));
    expect(response.status).toBe(503);
    expect(logs[0].status).toBe("released");
    expect(logs.filter(row => row.total_tokens === 150)).toHaveLength(1);
    expect(inserts).toHaveLength(0);
  });

  it("retains the grade without acknowledging rows missing an ID", async () => {
    omitId = true;
    const response = await writing(post(writingBody));
    expect(await response.json()).toMatchObject({ persisted: false, submissionId: null, grading: { overallBand: 7 } });
    expect(logs[0].status).toBe("completed");
  });

  it("logs both provider fees on a schema retry without charging two quotas", async () => {
    provider.mockResolvedValueOnce(Response.json({
      usage: { prompt_tokens: 100, completion_tokens: 50 }, choices: [{ message: { content: "{}" } }],
    }));
    const response = await writing(post({ ...writingBody, answers: writingBody.answers.slice(0, 1) }));
    expect(await response.json()).toMatchObject({ persisted: true, usage: { used: 1 } });
    expect(logs.filter(row => row.total_tokens === 150)).toHaveLength(2);
  });

  it("returns the Writing grade but keeps the essay when its INSERT fails", async () => {
    failTable = "writing_submissions";
    const response = await writing(post(writingBody));
    expect(response.status).toBe(200);
    expect(await response.clone().json()).toMatchObject({ persisted: false, submissionId: null, grading: { overallBand: 7 } });
    const removeItem = vi.fn();
    vi.stubGlobal("window", { localStorage: { removeItem } });
    vi.stubGlobal("fetch", async () => response);
    const result = await submitWritingTest(writingBody, writingSample as WritingTest);
    clearConfirmedWritingDraft(result, "draft");
    expect(removeItem).not.toHaveBeenCalled();
    expect(result.warning).toBeTruthy();
    expect(logError).toHaveBeenCalledWith("graded_but_not_persisted", expect.any(Error), expect.objectContaining({ skill: "writing" }));
  });

  it("requires both confirmation and ID before removing a draft", () => {
    const removeItem = vi.fn();
    vi.stubGlobal("window", { localStorage: { removeItem } });
    for (const response of [{}, {persisted: true}, {persisted: false, submissionId: "abc"}]) {
      clearConfirmedWritingDraft(readSubmissionReceipt(response), "draft");
    }
    expect(removeItem).not.toHaveBeenCalled();
    clearConfirmedWritingDraft(readSubmissionReceipt({ persisted: true, submissionId: "abc" }), "draft");
    expect(removeItem).toHaveBeenCalledExactlyOnceWith("draft");
  });

  it("keeps the Speaking result and local draft on INSERT failure", async () => {
    failTable = "speaking_submissions";
    const { audioBlob, pending } = startSpeaking();
    const response = await pending;
    expect(response.status).toBe(200);
    const removeItem = vi.fn();
    const store = new Map<string, string>();
    vi.stubGlobal("window", { localStorage: { removeItem, setItem: store.set.bind(store) } });
    const draft = { activeQuestionNumber: 1, elapsedSeconds: 10, part2Notes: "school", gradedByQuestion: {} };
    saveSpeakingDraft("speaking", draft);
    vi.stubGlobal("fetch", async () => response);
    const data = await submitSpeakingAnswer({
      audioBlob, testSlug: speakingSample.slug, questionNumber: 1, speakingTimeSeconds: 10,
    }, speakingSample as SpeakingTest);
    expect(data).toMatchObject({ persisted: false, submissionId: null, result: { overallBand: 7 } });
    expect(data.warning).toBeTruthy();
    saveSpeakingDraft("speaking", { ...draft, gradedByQuestion: { 1: { ...data.result, storageWarning: data.warning } } });
    expect(JSON.parse(store.get("speaking")!)).toMatchObject({
      part2Notes: "school", gradedByQuestion: { 1: { overallBand: 7, storageWarning: data.warning } },
    });
    expect(removeItem).not.toHaveBeenCalled();
    expect(logError).toHaveBeenCalledWith("graded_but_not_persisted", expect.any(Error), expect.objectContaining({ skill: "speaking" }));
  });
});

describe("AI request time budget", () => {
  it("skips retries when only 11 seconds remain for the provider", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
    provider.mockImplementation(async () => {
      await new Promise(resolve => setTimeout(resolve, 24_000));
      return Response.json({}, { status: 502 });
    });
    const pending = mentor(post({ message: "Can you review my IELTS plan?" }));
    await vi.advanceTimersByTimeAsync(24_000);
    expect(provider).toHaveBeenCalledTimes(1);
    expect((await pending).status).toBe(503);
    expect(logs[0].status).toBe("released");
  });

  it.each(["mentor", "writing", "speaking"])("aborts %s while keeping the 10 second buffer", async route => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
    // Multipart parsing uses real event-loop turns. Start the clock after the first fetch.
    let onStart!: () => void;
    const started = new Promise<void>(resolve => { onStart = resolve; });
    provider.mockImplementation((_, init) => new Promise((_, reject) => {
      onStart();
      init.signal!.addEventListener("abort", () => reject(new Error("timeout")), { once: true });
    }));
    const pending = route === "mentor"
      ? mentor(post({ message: "How can I improve my IELTS Reading?" }))
      : route === "speaking" ? startSpeaking().pending
      : writing(post({ ...writingBody, answers: writingBody.answers.slice(0, 1) }));
    await started;
    await vi.advanceTimersByTimeAsync(route === "mentor" ? 35_000 : 50_000);
    const response = await pending;
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: "AI_DEADLINE", quotaDeducted: false });
    expect(provider).toHaveBeenCalledTimes(route === "mentor" ? 1 : 2);
    expect(logs[0].status).toBe("released");
  });
});
