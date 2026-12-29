import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import nextConfig from "../next.config";

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), "utf8");

describe("Agent 14 · Wave 3 Performance, SEO & Free Tier Guardrails", () => {
  it("POST-033: root src/app/loading.tsx is removed so missing dynamic routes return true HTTP 404", () => {
    expect(fs.existsSync(path.join(process.cwd(), "src/app/loading.tsx"))).toBe(false);
  });

  it("POST-017 & POST-034: client SEO and vocabulary progress modules have zero Zod dependency & contexts are memoized", () => {
    expect(read("src/lib/vocabulary-progress.ts")).not.toContain('from "zod"');
    expect(read("src/lib/seo-utils.ts")).not.toContain('from "zod"');
    expect(read("src/components/exam/exam-seo-landing-gate.tsx")).toContain('from "@/lib/seo-utils"');
    expect(read("src/components/auth-hint-context.tsx")).toContain("useMemo<AuthHintValue>");
    expect(read("src/app/vocabulary/vocabulary.jsx")).toContain("useMemo(");
  });

  it("POST-044: AudioRecorderUploader updates live mic bars via DOM refs instead of 60fps setState", () => {
    const src = read("src/components/speaking/AudioRecorderUploader.tsx");
    expect(src).not.toContain("setMicLevel");
    expect(src).toContain("applyMicLevelToDom");
    expect(src).toContain("waveBarRefs");
  });

  it("POST-045: next.config.ts includes YouTube CSP origins, default API no-store, PDF cache, and preserves Turbopack CSS modules", async () => {
    const headersFn = nextConfig.headers;
    expect(typeof headersFn).toBe("function");
    const rules = await headersFn!();

    const pdfRule = rules.find((r) => r.source === "/vocabulary-files/:path*");
    expect(pdfRule).toBeDefined();
    expect(pdfRule?.headers[0]?.value).toContain("max-age=86400");

    const apiNoStoreRule = rules.find((r) => r.source.startsWith("/api/((?!search$"));
    expect(apiNoStoreRule).toBeDefined();
    expect(apiNoStoreRule?.headers[0]?.value).toContain("private, no-store");

    const configSrc = read("next.config.ts");
    expect(configSrc).toContain("https://www.youtube.com");
    expect(configSrc).toContain("https://s.ytimg.com");
    expect(configSrc).toContain("path: /\\.module\\.css$/");
  });

  it("POST-040 & POST-051: migration 0042 fixes handle_updated_at search_path, adds hot indexes & safe lock pruning; band_score 0.0 preserved", () => {
    const m42 = read("supabase/migrations/0042_wave3_indexes_and_hygiene.sql");
    expect(m42).toContain("SET search_path = ''");
    expect(m42).toContain("idx_referrals_referrer_id");
    expect(m42).toContain("idx_flashcard_sets_user_id");
    expect(m42).toContain("idx_flashcards_set_id");
    expect(m42).toContain("idx_attempt_answers_user_wrong_skill");
    expect(m42).toContain("idx_ai_cache_expires_at");
    expect(m42).toContain("idx_test_session_drafts_updated_at");
    expect(m42).toContain("idx_profiles_last_active_date");
    expect(m42).toContain("prune_expired_ai_submit_locks");
    expect(m42).not.toContain("DELETE FROM public.test_attempt_answers");

    expect(read("src/components/dictation/youtube-dictation-player.tsx")).toContain(
      "setTimeout(() => sendSync(payload), 3000)"
    );
    expect(read("src/lib/progress-analytics.ts")).not.toContain("d.band_score > 0");
    expect(read("src/components/daily-exam-client.tsx")).not.toContain("attempt.band_score > 0");
  });
});
