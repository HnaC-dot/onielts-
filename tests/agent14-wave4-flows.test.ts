import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { roundIeltsBand } from "@/lib/band-calculator";
import { decodeHtmlEntities } from "@/lib/youtube-dictation";
import { readJsonBody } from "@/lib/request-json";

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), "utf8");

describe("Agent 14 · Wave 4 Flows, Concurrency & Type Safety", () => {
  it("POST-047 & POST-053: roundIeltsBand handles NaN/Infinity safely without propagating NaN", () => {
    expect(roundIeltsBand(Number.NaN)).toBe(0);
    expect(roundIeltsBand(Number.POSITIVE_INFINITY)).toBe(0);
    expect(roundIeltsBand(Number.NEGATIVE_INFINITY)).toBe(0);
    expect(roundIeltsBand(6.25)).toBe(6.5);
    expect(roundIeltsBand(6.75)).toBe(7.0);
  });

  it("POST-047: decodeHtmlEntities ignores out-of-range Unicode code points instead of throwing RangeError", () => {
    expect(() => decodeHtmlEntities("hello &#99999999; &#x110000; world")).not.toThrow();
    expect(decodeHtmlEntities("A &#65; &#x42; &#99999999;")).toBe("A A B ");
  });

  it("POST-043: readJsonBody enforces default 4 MB body ceiling even when limit is omitted", async () => {
    const req = new Request("https://example.local/api/test", {
      method: "POST",
      headers: { "content-type": "application/json", "content-length": "4000001" },
      body: "{}",
    });
    const res = await readJsonBody(req);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.response.status).toBe(413);
    }
  });

  it("POST-031, POST-039, POST-042, POST-043 & POST-047 source & migration invariants", () => {
    // POST-031: YouTube Dictation fixes (tab switch, visibilitychange, AbortController, pause polling)
    const yt = read("src/components/dictation/youtube-dictation-player.tsx");
    expect(yt).toContain("if (!playerReady || !isPlaying) return;");
    expect(yt).toContain("visibilitychange");
    expect(yt).toContain("translateAbortRef");
    expect(yt).toContain("dictAbortRef");
    expect(yt).toContain("segmentEndRef.current = null;");

    // POST-039 & POST-042: Migration 0043 adds graceful deleted-buyer handling, refund_order_atomic & bump_user_streak_atomic
    const m43 = read("supabase/migrations/0043_wave4_refund_and_integrity.sql");
    expect(m43).toContain("BUYER_ACCOUNT_DELETED");
    expect(m43).toContain("CREATE OR REPLACE FUNCTION public.refund_order_atomic");
    expect(m43).toContain("CREATE OR REPLACE FUNCTION public.bump_user_streak_atomic");
    expect(read("src/app/api/webhooks/payos/route.ts")).toContain("300, 60_000");

    // POST-042: startDailyExamAttempt handles 23505 race cleanly & bumpUserStreak calls atomic RPC
    const db = read("src/lib/db.ts");
    expect(db).toContain('if (error?.code === "23505")');
    expect(db).toContain('admin.rpc("bump_user_streak_atomic"');

    // POST-043: Newsletter uses after() & vocabulary/tts fetches chunks in parallel
    expect(read("src/app/api/newsletter/route.ts")).toContain("after(async () =>");
    expect(read("src/app/api/vocabulary/tts/route.ts")).toContain("Promise.all(");

    // POST-047: StudyPlanCard uses Vietnam date helper
    expect(read("src/components/study-plan-card.tsx")).toContain("getVietnamDateString");
  });
});
