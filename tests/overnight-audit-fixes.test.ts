import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  evaluateAnswer,
  expandAcceptedAnswerVariants,
  isAnswerCorrect,
  normalizeAnswer,
} from "@/lib/test-grader";
import { selectListeningSubmissionSections } from "@/lib/exam-session";
import { sanitizeSvg } from "@/lib/sanitize";
import {
  buildArticleJsonLd,
  buildNextMetadata,
  buildVideoObjectJsonLd,
  buildWebApplicationJsonLd,
  buildWebSiteJsonLd,
} from "@/lib/seo";
import { DEFAULT_STATIC_PAGES } from "@/lib/system-cms-shared";
import { inferQuotaBucketFromFeature } from "@/lib/db";
import { DEFAULT_LEARN_VIDEOS } from "@/lib/seed-data";
import { FULL_SEED_TESTS } from "@/lib/seed-tests";
import { countWords } from "@/lib/writing-diff";

describe("Overnight Go-Live Audit Regression Suite", () => {
  it("normalizes iOS curly apostrophes, pipe variants, and optional (word) keys in IELTS grading", () => {
    expect(normalizeAnswer("children\u2019s")).toBe("childrens");
    expect(isAnswerCorrect("children\u2019s", ["children's"])).toBe(true);
    expect(isAnswerCorrect("color", ["colour | color"])).toBe(true);
    expect(isAnswerCorrect("library", ["(the) library"])).toBe(true);
    expect(isAnswerCorrect("the library", ["(the) library"])).toBe(true);
    expect(expandAcceptedAnswerVariants(["12/05"])).toEqual(["12/05"]);
    // Strict exactText mode still normalizes iOS curly apostrophes
    expect(
      evaluateAnswer("children\u2019s", ["children's"], "short_answer", {
        exactText: true,
      }).isCorrect
    ).toBe(true);
  });

  it("scopes Reading part/group submissions on the server instead of grading all 40 questions", () => {
    const readingTest = FULL_SEED_TESTS.find((t) => t.skill === "reading")!;
    const sec1 = readingTest.sections[0];
    const partOnly = selectListeningSubmissionSections(readingTest, sec1.id);
    expect(partOnly).toHaveLength(1);
    expect(partOnly[0].id).toBe(sec1.id);
    expect(partOnly[0].questions.length).toBeLessThan(40);
  });

  it("hardens SVG sanitization against nested tags, <style>, data:image/svg+xml, and external href", () => {
    const nested = `<svg><scr<script>ipt>alert(1)</script><style>body{}</style><circle r="5"/></svg>`;
    const cleaned = sanitizeSvg(nested);
    expect(cleaned.ok).toBe(true);
    if (cleaned.ok) {
      expect(cleaned.content.toLowerCase()).not.toContain("<script");
      expect(cleaned.content.toLowerCase()).not.toContain("<style");
    }
    expect(
      sanitizeSvg(`<svg><image href="https://evil.example/x.svg"/></svg>`).ok
    ).toBe(false);
    expect(
      sanitizeSvg(`<svg><use href="data:image/svg+xml;base64,PHN2Zz4="/></svg>`).ok
    ).toBe(false);
  });

  it("produces clean SEO metadata, WebSite/WebApplication/VideoObject/Article JSON-LD, and never emits .svg OG images", () => {
    const meta = buildNextMetadata({
      title: "Chính sách bảo mật · Ôn IELTS",
      description: "Mô tả ngắn",
      pathname: "/legal/privacy",
      imageUrl: "/images/academic-writing-practice-test-01-task1.svg",
    });
    expect(meta.title).toBe("Chính sách bảo mật");
    const ogImages = meta.openGraph?.images as Array<{ url: string }> | undefined;
    expect(ogImages?.[0]?.url).toContain("/og-default.png");

    const ws = buildWebSiteJsonLd({}, "https://onielts.vn");
    expect(ws["@type"]).toBe("WebSite");
    expect(ws.url).toBe("https://onielts.vn");

    const app = buildWebApplicationJsonLd(
      { name: "Band Calculator", description: "Desc", pathname: "/band-calculator" },
      "https://onielts.vn"
    );
    expect(app["@type"]).toBe("WebApplication");

    const video = buildVideoObjectJsonLd(DEFAULT_LEARN_VIDEOS[0], "https://onielts.vn");
    expect(video.uploadDate).toBeTruthy();

    const article = buildArticleJsonLd(
      {
        id: "1",
        slug: "test",
        title_vi: "Test",
        title_en: "Test",
        excerpt_vi: "Excerpt",
        excerpt_en: "Excerpt",
        content_vi: "<p>Hi</p>",
        content_en: "<p>Hi</p>",
        category: "Reading",
        author_name: "Đội ngũ học thuật Ôn IELTS",
        read_minutes: 5,
        published_at: "2026-12-01T00:00:00.000Z",
        is_published: true,
      },
      "https://onielts.vn"
    );
    expect(article.author["@type"]).toBe("Organization");
    expect(article.publisher.logo.url).toBe("https://onielts.vn/apple-icon.png");
    expect(article.image?.[0]).toContain("/og-default.png");
  });

  it("includes Vietnamese Copyright & DMCA policy in DEFAULT_STATIC_PAGES and ignores standalone punctuation in countWords", () => {
    const dmca = DEFAULT_STATIC_PAGES.find((p) => p.slug === "legal/dmca");
    expect(dmca).toBeDefined();
    expect(dmca?.body_vi).toContain("DMCA");
    expect(dmca?.body_vi).toContain("support@onielts.vn");
    expect(countWords("Hello world — test / 2026")).toBe(4);
  });

  it("enforces authenticated session and atomic quota on all 13 Gemini AI routes (zero anonymous AI spend)", () => {
    const aiRoutes = [
      "src/app/api/writing/evaluate/route.ts",
      "src/app/api/writing/submit/route.ts",
      "src/app/api/writing/revise/route.ts",
      "src/app/api/speaking/evaluate/route.ts",
      "src/app/api/speaking/submit/route.ts",
      "src/app/api/speaking/revise/route.ts",
      "src/app/api/writing/generate/route.ts",
      "src/app/api/speaking/generate/route.ts",
      "src/app/api/conversations/reply/route.ts",
      "src/app/api/tools/[slug]/route.ts",
      "src/app/api/mentor/chat/route.ts",
      "src/app/api/pronunciation/check/route.ts",
      "src/app/api/writing/exercise-check/route.ts",
    ];

    for (const rel of aiRoutes) {
      const src = fs.readFileSync(path.resolve(process.cwd(), rel), "utf-8");
      expect(src, `${rel} must verify same-origin`).toContain("verifySameOrigin(");
      expect(src, `${rel} must fetch session user`).toContain("await getCurrentUser()");
      expect(src, `${rel} must block anonymous requests`).toMatch(/if\s*\(\s*!user\s*\)/);
      expect(src, `${rel} must return 401/auth required`).toMatch(
        /buildAuthRequiredResponse\(|status:\s*401/
      );
      expect(src, `${rel} must reserve AI quota`).toContain("reserveUsageLimit(");
      expect(src, `${rel} must release AI quota on failure`).toContain("releaseAiQuotaRecord(");
      expect(src, `${rel} must fail closed on AI error`).toContain("buildAiErrorResponse(");
    }

    expect(inferQuotaBucketFromFeature("writing:cbt_submit")).toBe("writing_eval");
    expect(inferQuotaBucketFromFeature("speaking:cbt_submit")).toBe("speaking_eval");
    expect(inferQuotaBucketFromFeature("speaking:pilot-feedback")).toBe("speaking_eval");
    expect(inferQuotaBucketFromFeature("writing:cbt_revise")).toBe("writing_exercise");
    expect(inferQuotaBucketFromFeature("speaking:cbt_revise")).toBe("general_tool");

    const writingSvc = fs.readFileSync(
      path.resolve(process.cwd(), "src/lib/writing-service.ts"),
      "utf-8"
    );
    const speakingSvc = fs.readFileSync(
      path.resolve(process.cwd(), "src/lib/speaking-service.ts"),
      "utf-8"
    );
    expect(writingSvc).toContain("/api/writing/submit");
    expect(writingSvc).toContain("/api/writing/revise");
    expect(writingSvc).not.toContain("buildMockTaskResult");
    expect(speakingSvc).toContain("/api/speaking/submit");
    expect(speakingSvc).toContain("/api/speaking/revise");
    expect(speakingSvc).not.toContain("MOCK_USER_TRANSCRIPTS");

    const rlsMigration = fs.readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/0015_harden_editor_and_daily_rls.sql"),
      "utf-8"
    );
    expect(rlsMigration).toContain('DROP POLICY IF EXISTS "daily_attempts_delete_own"');
    expect(rlsMigration).toContain('CREATE POLICY "seo_redirects_admin_all"');
    expect(rlsMigration).toContain('CREATE POLICY "ielts_tests_admin_delete"');
    expect(rlsMigration).toContain('DROP POLICY IF EXISTS "audit_logs_staff_insert"');
  });
});
