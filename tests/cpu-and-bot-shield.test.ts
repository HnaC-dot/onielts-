import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  BLOCKED_SCRAPER_ROBOTS_AGENTS,
  isBlockedScraperUserAgent,
  isVulnerabilityProbePath,
} from "@/lib/bot-shield";
import { buildRobotsConfig, DEFAULT_SITE_SEO_SETTINGS } from "@/lib/seo-cms-shared";
import nextConfig from "../next.config";

describe("Vercel Fluid Active CPU Optimization & Edge Bot Shield", () => {
  it("blocks WordPress/PHP/secret vulnerability probe paths while allowing all real IELTS routes", () => {
    const probes = [
      "/wp-login.php",
      "/wp-admin/admin-ajax.php",
      "/xmlrpc.php",
      "/.env",
      "/.git/config",
      "/phpmyadmin/index.php",
      "/vendor/phpunit/eval-stdin.php",
      "/backup.sql",
      "/config.ini",
      "/actuator/env",
    ];
    for (const p of probes) {
      expect(isVulnerabilityProbePath(p), `${p} should be flagged as probe`).toBe(true);
    }

    const legitimate = [
      "/",
      "/tests/reading",
      "/tests/cam-20-reading-1",
      "/blog/ielts-writing-task-2",
      "/flashcards",
      "/he-ielts",
      "/wrapped",
      "/api/flashcards",
      "/.well-known/apple-app-site-association",
    ];
    for (const p of legitimate) {
      expect(isVulnerabilityProbePath(p), `${p} must NOT be flagged as probe`).toBe(false);
    }
  });

  it("blocks aggressive AI/SEO scrapers while preserving Googlebot, Bingbot, CocCocBot, and social previews", () => {
    const blockedAgents = [
      "Mozilla/5.0 (compatible; Bytespider; spider-feedback@bytedance.com)",
      "Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/)",
      "Mozilla/5.0 (compatible; SemrushBot/7~bl; +http://www.semrush.com/bot.html)",
      "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2)",
      "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0)",
      "Mozilla/5.0 (compatible; PetalBot; +https://webmaster.petalsearch.com/site/petalbot)",
      "Mozilla/5.0 (compatible; MJ12bot/v1.4.8; http://mj12bot.com/)",
      "Scrapy/2.11.0 (+https://scrapy.org)",
    ];
    for (const ua of blockedAgents) {
      expect(isBlockedScraperUserAgent(ua), `${ua} should be blocked`).toBe(true);
    }

    const allowedAgents = [
      "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
      "Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
      "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
      "Mozilla/5.0 (compatible; coccocbot-web/1.0; +http://help.coccoc.com/searchengine)",
      "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
      "ZaloPC-win32-24v1",
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
      "",
      null,
    ];
    for (const ua of allowedAgents) {
      expect(isBlockedScraperUserAgent(ua), `${String(ua)} must be allowed`).toBe(false);
    }
  });

  it("adds explicit scraper Disallow rules in robots.txt while preserving rule[0] wildcard allow", () => {
    const robots = buildRobotsConfig(DEFAULT_SITE_SEO_SETTINGS, "https://onielts.vn");
    expect(Array.isArray(robots.rules)).toBe(true);
    const rules = Array.isArray(robots.rules) ? robots.rules : [robots.rules];
    expect(rules[0].userAgent).toBe("*");
    expect(rules[0].allow).toBe("/");

    const scraperRule = rules.find((r) => r.disallow === "/");
    expect(scraperRule).toBeDefined();
    expect(scraperRule?.userAgent).toEqual([...BLOCKED_SCRAPER_ROBOTS_AGENTS]);
  });

  it("configures CDN s-maxage headers for sitemap.xml/robots.txt and dynamic staleTimes in next.config.ts", async () => {
    expect(nextConfig.experimental?.staleTimes?.dynamic).toBeGreaterThanOrEqual(30);
    const headerRules = await nextConfig.headers!();
    for (const source of ["/sitemap.xml", "/robots.txt", "/manifest.webmanifest"]) {
      const rule = headerRules.find((r) => r.source === source);
      expect(rule, `missing CDN cache header for ${source}`).toBeDefined();
      const cc = rule?.headers.find((h) => h.key === "Cache-Control")?.value ?? "";
      expect(cc).toContain("s-maxage=");
    }
  });

  it("fast-paths Next.js router prefetches in src/proxy.ts and wires early bot/probe guards", () => {
    const proxySrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/proxy.ts"),
      "utf-8"
    );
    expect(proxySrc).toContain("isVulnerabilityProbePath");
    expect(proxySrc).toContain("isBlockedScraperUserAgent");
    expect(proxySrc).toContain("next-router-prefetch");
    expect(proxySrc).toContain('"prefetch"');
  });

  it("caches public catalog & CMS queries cross-instance with matching Admin/Cron tag invalidation", () => {
    const read = (rel: string) =>
      fs.readFileSync(path.resolve(process.cwd(), rel), "utf-8");

    const dbSrc = read("src/lib/db.ts");
    for (const tag of [
      "cms-band-tables",
      "cms-pricing",
      "catalog-courses",
      "catalog-pronunciation",
      "catalog-videos",
      "catalog-conversations",
      "cms-testimonials",
    ]) {
      expect(dbSrc, `db.ts should tag unstable_cache with ${tag}`).toContain(`"${tag}"`);
    }

    const catalogCardsSrc = read("src/lib/catalog-cards.ts");
    expect(catalogCardsSrc).toContain("unstable_cache");
    expect(catalogCardsSrc).toContain('"catalog-tests"');

    const publicAvailSrc = read("src/lib/test-public-availability.ts");
    expect(publicAvailSrc).toContain("unstable_cache");
    expect(publicAvailSrc).toContain('"catalog-tests"');

    const learningCmsSrc = read("src/lib/cms-learning.ts");
    expect(learningCmsSrc).toContain('revalidateTag("catalog-courses"');
    expect(learningCmsSrc).toContain('revalidateTag("catalog-conversations"');

    const systemCmsSrc = read("src/lib/cms-system.ts");
    expect(systemCmsSrc).toContain('revalidateTag("cms-pricing"');

    const bandRouteSrc = read("src/app/api/admin/band-tables/route.ts");
    expect(bandRouteSrc).toContain('revalidateTag("cms-band-tables"');

    const cronPublishSrc = read("src/app/api/cron/publish-scheduled/route.ts");
    expect(cronPublishSrc).toContain('revalidateTag("catalog-blog"');
  });

  it("gates CompletedTestBadge client fetch behind AuthHintProvider from RootLayout", () => {
    const layoutSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/layout.tsx"),
      "utf-8"
    );
    const badgeSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/exam/completed-test-badge.tsx"),
      "utf-8"
    );
    expect(layoutSrc).toContain("authenticated={Boolean(authState.user)}");
    expect(badgeSrc).toContain("useAuthHint");
    expect(badgeSrc).toContain("if (!authenticated) return;");
  });
});
