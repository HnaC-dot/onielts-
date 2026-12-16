import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import * as logger from "@/lib/logger";
import { POST as postClientError } from "@/app/api/ops/client-error/route";
import { GET as getHealth } from "@/app/api/health/route";
import { SkillBandChartSvg } from "@/components/progress/skill-band-chart";
import { AttemptReviewModal } from "@/components/progress/attempt-review-modal";
import type { ProgressAttemptReviewPayload } from "@/lib/progress-shared";

const ROOT = process.cwd();

describe("Group 3 — Client Error Boundary Telemetry API (/api/ops/client-error)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects cross-origin requests with 403", async () => {
    const req = new Request("https://onielts.vn/api/ops/client-error", {
      method: "POST",
      headers: {
        origin: "https://evil.example",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        source: "route-error-boundary",
        name: "TypeError",
        message: "Cannot read properties of undefined",
        pathname: "/tests/reading",
      }),
    });

    const res = await postClientError(req);
    expect(res.status).toBe(403);
  });

  it("rejects malformed payloads with 400", async () => {
    const req = new Request("https://onielts.vn/api/ops/client-error", {
      method: "POST",
      headers: {
        origin: "https://onielts.vn",
        "content-type": "application/json",
        "x-forwarded-for": "198.51.100.11",
      },
      body: JSON.stringify({
        source: "unknown-source",
        name: "",
        message: "",
        pathname: "",
      }),
    });

    const res = await postClientError(req);
    expect(res.status).toBe(400);
  });

  it("accepts valid error reports (202), strips query/hash from pathname, and forwards to logError", async () => {
    const spy = vi.spyOn(logger, "logError").mockImplementation(() => {});

    const req = new Request("https://onielts.vn/api/ops/client-error", {
      method: "POST",
      headers: {
        origin: "https://onielts.vn",
        "content-type": "application/json",
        "x-forwarded-for": "198.51.100.12",
        "user-agent": "Vitest-Client/1.0",
      },
      body: JSON.stringify({
        source: "route-error-boundary",
        name: "ChunkLoadError",
        message: "Loading chunk 42 failed",
        digest: "DIGEST-123",
        pathname: "/tests/cambridge-19-reading-test-1?token=secret#section-2",
        stack: "ChunkLoadError: Loading chunk 42 failed\n  at eval (app.js:1:1)",
      }),
    });

    const res = await postClientError(req);
    expect(res.status).toBe(202);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ ok: true });

    expect(spy).toHaveBeenCalledTimes(1);
    const [context, err, meta] = spy.mock.calls[0];
    expect(context).toBe("client.route-error-boundary");
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).name).toBe("ChunkLoadError");
    expect((err as Error).message).toBe("Loading chunk 42 failed");
    expect(meta).toMatchObject({
      pathname: "/tests/cambridge-19-reading-test-1",
      digest: "DIGEST-123",
    });
  });
});

describe("Group 3 — Health endpoint sentryConfigured visibility", () => {
  const prevSentry = process.env.SENTRY_DSN;
  const prevPublicSentry = process.env.NEXT_PUBLIC_SENTRY_DSN;

  beforeEach(() => {
    delete process.env.SENTRY_DSN;
    delete process.env.NEXT_PUBLIC_SENTRY_DSN;
  });

  afterEach(() => {
    if (prevSentry === undefined) delete process.env.SENTRY_DSN;
    else process.env.SENTRY_DSN = prevSentry;
    if (prevPublicSentry === undefined) delete process.env.NEXT_PUBLIC_SENTRY_DSN;
    else process.env.NEXT_PUBLIC_SENTRY_DSN = prevPublicSentry;
  });

  it("reports sentryConfigured=false when unset and true when SENTRY_DSN is set", async () => {
    const res1 = await getHealth();
    const json1 = await res1.json();
    expect(json1.checks.sentryConfigured).toBe(false);

    process.env.SENTRY_DSN = "https://publicKey@o123.ingest.sentry.io/456";
    const res2 = await getHealth();
    const json2 = await res2.json();
    expect(json2.checks.sentryConfigured).toBe(true);
  });
});

describe("Group 3 — Extracted Progress Dashboard Components SSR", () => {
  it("SkillBandChartSvg renders empty state and plotted trend SVG", () => {
    const emptyHtml = renderToStaticMarkup(
      React.createElement(SkillBandChartSvg, {
        points: [],
        targetBand: 7.0,
        skillLabel: "Reading",
        isEn: false,
      })
    );
    expect(emptyHtml).toContain("Chưa có điểm Band Reading");

    const plottedHtml = renderToStaticMarkup(
      React.createElement(SkillBandChartSvg, {
        points: [
          { date: "2026-04-01", label: "01/04", band: 6.0, title: "Test 1" },
          { date: "2026-04-08", label: "08/04", band: 7.0, title: "Test 2" },
        ],
        targetBand: 7.5,
        skillLabel: "Reading",
        isEn: true,
      })
    );
    expect(plottedHtml).toContain('role="img"');
    expect(plottedHtml).toContain("Target 7.5");
    expect(plottedHtml).toContain("<path");
    expect(plottedHtml).toContain("7.0");
  });

  it("AttemptReviewModal renders closed, objective review, writing review, and speaking review states", () => {
    const IntlProvider = NextIntlClientProvider as React.ComponentType<{
      locale: string;
      messages: Record<string, never>;
      children?: React.ReactNode;
    }>;
    const renderWithIntl = (node: React.ReactElement, locale: "vi" | "en" = "vi") =>
      renderToStaticMarkup(React.createElement(IntlProvider, { locale, messages: {} }, node));

    const closedHtml = renderWithIntl(
      React.createElement(AttemptReviewModal, {
        reviewLoading: false,
        reviewData: null,
        reviewError: "",
        isEn: false,
        fullReviewHref: null,
        onClose: () => {},
      })
    );
    expect(closedHtml).toBe("");

    const objectivePayload: ProgressAttemptReviewPayload = {
      kind: "test",
      id: "att-1",
      title: "Cambridge 19 Reading Test 1",
      skill: "reading",
      rawScore: 1,
      maxScore: 2,
      bandScore: 6.5,
      durationSeconds: 1800,
      completedAt: "2026-04-10T00:00:00Z",
      questionDetails: [
        {
          questionId: "q1",
          number: 1,
          type: "true_false_not_given",
          prompt: "The museum opened in {{1}}.",
          userAnswer: "TRUE",
          acceptedAnswers: ["TRUE"],
          isCorrect: true,
          explanationVi: "Đoạn 1 xác nhận thông tin này.",
          explanationEn: "Paragraph 1 confirms this statement.",
        },
        {
          questionId: "q2",
          number: 2,
          type: "fill_blank",
          prompt: "Visitors receive a {{2}} at reception.",
          userAnswer: "ticket",
          acceptedAnswers: ["map"],
          isCorrect: false,
          explanationVi: "Bài đọc nêu rõ phát bản đồ (map).",
          explanationEn: "The passage clearly states a map is given.",
        },
      ],
    };

    const objectiveHtml = renderWithIntl(
      React.createElement(AttemptReviewModal, {
        reviewLoading: false,
        reviewData: objectivePayload,
        reviewError: "",
        isEn: false,
        fullReviewHref: "/tests/cambridge-19-reading-test-1?reviewAttempt=att-1",
        onClose: () => {},
      })
    );
    expect(objectiveHtml).toContain("Cambridge 19 Reading Test 1");
    expect(objectiveHtml).toContain("Mở phòng chữa bài");
    expect(objectiveHtml).toContain("Sai / Bỏ trống (1)");
    expect(objectiveHtml).toContain("______");

    const writingPayload: ProgressAttemptReviewPayload = {
      kind: "writing",
      id: "w-1",
      title: "Task 2: Urban Transport",
      skill: "writing",
      bandScore: 6.5,
      durationSeconds: 2400,
      completedAt: "2026-04-10T00:00:00Z",
      writingReview: {
        taskType: "task2",
        isPublic: false,
        promptText: "Discuss public transit investment.",
        essayText: "Investing in public transit reduces congestion.",
        wordCount: 268,
        summaryVi: "Lập luận rõ ràng, cần mở rộng từ vựng học thuật.",
        criteria: {
          taskResponse: { band: 6.5, feedbackVi: "Đáp ứng đủ yêu cầu đề." },
          coherenceCohesion: { band: 6.5, feedbackVi: "Mạch lạc tốt." },
          lexicalResource: { band: 6.0, feedbackVi: "Nên thêm collocation." },
          grammaticalRange: { band: 6.5, feedbackVi: "Câu phức khá ổn." },
        },
        band8Rewrite: "Sustained investment in public transit alleviates chronic urban congestion.",
      },
    };
    const writingHtml = renderWithIntl(
      React.createElement(AttemptReviewModal, {
        reviewLoading: false,
        reviewData: writingPayload,
        reviewError: "",
        isEn: false,
        fullReviewHref: null,
        onClose: () => {},
      })
    );
    expect(writingHtml).toContain("Task 2: Urban Transport");
    expect(writingHtml).toContain("Task Response / Achievement");

    const speakingPayload: ProgressAttemptReviewPayload = {
      kind: "speaking",
      id: "s-1",
      title: "Speaking Part 2: Favorite Book",
      skill: "speaking",
      bandScore: 7.0,
      durationSeconds: 180,
      completedAt: "2026-04-10T00:00:00Z",
      speakingReview: {
        part: "part2",
        isPublic: false,
        promptText: "Describe a book you enjoyed reading.",
        transcript: "One book that left a lasting impression on me was Atomic Habits.",
        improvedAnswer: "A particularly memorable book I recently read is Atomic Habits.",
        criteria: {
          fluencyCoherence: { band: 7.0, feedbackVi: "Nói khá trôi chảy." },
          lexicalResource: { band: 7.0, feedbackVi: "Từ vựng tự nhiên." },
          grammaticalRange: { band: 6.5, feedbackVi: "Đa dạng cấu trúc câu." },
          pronunciation: {
            band: 7.0,
            feedbackVi: "Phát âm rõ ràng.",
            referenceNoteVi: "Chú ý trọng âm từ.",
          },
        },
      },
    };
    const speakingHtml = renderWithIntl(
      React.createElement(AttemptReviewModal, {
        reviewLoading: false,
        reviewData: speakingPayload,
        reviewError: "",
        isEn: true,
        fullReviewHref: null,
        onClose: () => {},
      }),
      "en"
    );
    expect(speakingHtml).toContain("Your Transcript");
    expect(speakingHtml).toContain("Upgraded Sample Response");
  });
});

describe("Group 3 — Engineering & Infrastructure Contracts", () => {
  it("locks Node 22 LTS and wires CI, migrator, and smoke scripts", () => {
    const nvmrc = fs.readFileSync(path.join(ROOT, ".nvmrc"), "utf8").trim();
    expect(nvmrc).toBe("22");

    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
    expect(pkg.engines?.node).toContain("20.9.0");
    expect(pkg.scripts?.["test:smoke"]).toBe("node scripts/smoke-e2e.mjs");
    expect(pkg.scripts?.["db:migrate"]).toBe("node scripts/apply-supabase-migrations.mjs");

    expect(fs.existsSync(path.join(ROOT, ".github/workflows/ci.yml"))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, "scripts/apply-supabase-migrations.mjs"))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, "scripts/smoke-e2e.mjs"))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, "e2e/smoke.spec.ts"))).toBe(true);
  });

  it("keeps ProgressDashboardClient modularized below 1,400 lines", () => {
    const lines = fs
      .readFileSync(path.join(ROOT, "src/components/progress-dashboard-client.tsx"), "utf8")
      .split("\n").length;
    expect(lines).toBeLessThan(1400);
  });
});
