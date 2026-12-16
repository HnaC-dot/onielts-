import fs from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: undefined }));

import { renderExplanationInline } from "@/components/exam/explanation-markdown";
import { buildThemeCssVariables, DEFAULT_THEME_CONFIG } from "@/lib/appearance-shared";
import { validateProductionEnv } from "@/lib/env";
import { sanitizeMeta } from "@/lib/logger";
import { isAnswerCorrect } from "@/lib/test-grader";
import robots from "@/app/robots";

describe("Week 2 Audit Waves 2–6 regressions", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("robots() blocks all indexing on Vercel preview deployments and disallows /demo in production", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    const previewRobots = await robots();
    const previewRules = Array.isArray(previewRobots.rules)
      ? previewRobots.rules
      : [previewRobots.rules];
    expect(previewRules[0]?.disallow).toBe("/");

    vi.stubEnv("VERCEL_ENV", "production");
    const prodRobots = await robots();
    const prodRules = Array.isArray(prodRobots.rules)
      ? prodRobots.rules
      : [prodRobots.rules];
    const disallowed = Array.isArray(prodRules[0]?.disallow)
      ? prodRules[0].disallow
      : [prodRules[0]?.disallow];
    expect(disallowed).toContain("/demo");
  });

  it("test-grader enforces numberMode='word_only' by rejecting pure numeric tokens", () => {
    const wordOnlyLimit = { maxWords: 1, numberMode: "word_only" as const };
    expect(
      isAnswerCorrect("2", ["two", "2"], "short_answer", { wordLimit: wordOnlyLimit })
    ).toBe(false);
    expect(
      isAnswerCorrect("two", ["two", "2"], "short_answer", { wordLimit: wordOnlyLimit })
    ).toBe(true);

    const wordsOrNumber = { maxWords: 1, numberMode: "word_or_number" as const };
    expect(
      isAnswerCorrect("2", ["two", "2"], "short_answer", { wordLimit: wordsOrNumber })
    ).toBe(true);
  });

  it("renders ***bold italic*** cleanly in explanations without leaking raw asterisks", () => {
    const html = renderToStaticMarkup(
      renderExplanationInline("Key phrase: ***strongly agree*** with **evidence**.")
    );
    expect(html).toContain("<strong");
    expect(html).toContain("<em>strongly agree</em>");
    expect(html).not.toContain("***");
  });

  it("keeps appearance-runtime free of zod and isolates root shell components from heavy CMS imports", () => {
    const runtimeSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/lib/appearance-runtime.ts"),
      "utf-8"
    );
    const headerSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/site-header.tsx"),
      "utf-8"
    );
    const widgetsSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/site-widgets.tsx"),
      "utf-8"
    );
    expect(runtimeSrc).not.toMatch(/from\s+["']zod["']/);
    const runtimeAppearanceSharedImport = /import\s+(?!type\b)[^;]*?from\s+["']@\/lib\/appearance-shared["']/;
    expect(headerSrc).not.toMatch(runtimeAppearanceSharedImport);
    expect(headerSrc).not.toContain("@/components/cms-menu-icon");
    expect(widgetsSrc).not.toMatch(runtimeAppearanceSharedImport);
  });

  it("scopes custom primary emerald utility overrides to light mode (:root:not(.dark))", () => {
    const css = buildThemeCssVariables({
      ...DEFAULT_THEME_CONFIG,
      primaryColor: "#0f766e",
    });
    expect(css).toContain(":root:not(.dark) .text-emerald-600");
    expect(css).toContain(":root:not(.dark) .text-emerald-700");
  });

  it("warns in validateProductionEnv when ENABLE_AUTO_SEED is enabled in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("ENABLE_AUTO_SEED", "1");
    const report = validateProductionEnv();
    expect(report.warnings.some((w) => w.includes("ENABLE_AUTO_SEED"))).toBe(true);
  });

  it("recursively redacts nested secrets and handles circular metadata in logger.sanitizeMeta", () => {
    const cyclic: Record<string, unknown> = { ok: true };
    cyclic.self = cyclic;

    const sanitized = sanitizeMeta({
      safe: "hello",
      nested: {
        access_token: "secret-jwt",
        deep: {
          api_key: "sk-live-123",
          items: [{ password: "pw", label: "keep" }],
        },
      },
      cyclic,
    });

    expect(sanitized).toBeDefined();
    expect((sanitized?.nested as Record<string, unknown>).access_token).toBe("[REDACTED]");
    const deep = (sanitized?.nested as Record<string, unknown>).deep as Record<string, unknown>;
    expect(deep.api_key).toBe("[REDACTED]");
    expect((deep.items as Array<Record<string, unknown>>)[0]).toEqual({
      password: "[REDACTED]",
      label: "keep",
    });
    expect((sanitized?.cyclic as Record<string, unknown>).self).toBe("[CIRCULAR]");
  });
});
