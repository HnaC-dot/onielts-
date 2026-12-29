import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  PUBLIC_SKILL_META,
  PublicBreadcrumb,
  PublicFilterPill,
  PublicPageHeader,
  PublicPageShell,
  PublicSkillBadge,
} from "@/components/public/page-shell";
import {
  ObjectiveCatalogGrid,
  ObjectiveCatalogHeader,
} from "@/components/exam/objective-test-catalog";
import { UnifiedTestCardGrid } from "@/components/exam/unified-test-cards";
import type { IeltsTest } from "@/lib/types";

vi.mock("server-only", () => ({}));

const SAMPLE_TEST: IeltsTest = {
  id: "test-r-1",
  slug: "academic-reading-01-urban-microclimates",
  title_vi: "Reading Academic 01: Vi khí hậu đô thị",
  title_en: "Reading Academic 01: Urban Microclimates",
  description_vi: "Đề luyện IELTS Reading 40 câu có giải thích chi tiết.",
  description_en: "Full 40-question IELTS Reading test with explanations.",
  skill: "reading",
  module: "academic",
  duration_minutes: 60,
  questionCount: 40,
  difficulty: "band_6_7",
  created_at: "2026-01-01T00:00:00.000Z",
  is_published: true,
  sections: [],
};

describe("Remaining public features redesign", () => {
  it("renders shared public page primitives with consistent patterns, breadcrumbs, and 4 skill identities", () => {
    const html = renderToStaticMarkup(
      createElement(
        PublicPageShell,
        { pattern: "catalog" },
        createElement(PublicBreadcrumb, {
          items: [
            { label: "Trang chủ", href: "/" },
            { label: "Kho đề Reading" },
          ],
        }),
        createElement(PublicPageHeader, {
          title: "Kho đề luyện thi IELTS Reading",
          description: "40 câu chuẩn máy tính",
        }),
        createElement(PublicFilterPill, {
          href: "/tests/reading?source=cambridge",
          label: "Cambridge",
          count: 12,
          active: true,
        }),
        createElement(PublicSkillBadge, { skill: "reading" }),
        createElement(PublicSkillBadge, { skill: "listening" }),
        createElement(PublicSkillBadge, { skill: "writing" }),
        createElement(PublicSkillBadge, { skill: "speaking" })
      )
    );

    expect(html).toContain('data-page-pattern="catalog"');
    expect(html).toContain('aria-current="page"');
    expect(html).toContain("Cambridge");
    expect(html).toContain("(12)");
    expect(PUBLIC_SKILL_META.reading.badgeCls).toContain("emerald");
    expect(PUBLIC_SKILL_META.listening.badgeCls).toContain("sky");
    expect(PUBLIC_SKILL_META.writing.badgeCls).toContain("amber");
    expect(PUBLIC_SKILL_META.speaking.badgeCls).toContain("rose");
  });

  it("renders ObjectiveCatalogHeader and ObjectiveCatalogGrid with quick search and 44px touch actions", () => {
    const headerHtml = renderToStaticMarkup(
      createElement(ObjectiveCatalogHeader, {
        title: "Kho đề IELTS Reading",
        description: "Mô tả ngắn",
        links: [{ href: "/band-calculator", label: "Tính Band" }],
        collections: [
          { href: "/tests/reading", label: "Tất cả bộ đề", active: true },
          { href: "/tests/reading?source=cambridge", label: "Cambridge", count: 8 },
        ],
        count: 8,
        isEn: false,
      })
    );
    expect(headerHtml).toContain("Tất cả bộ đề");
    expect(headerHtml).toContain("Cambridge");
    expect(headerHtml).toContain("8 đề");

    const gridHtml = renderToStaticMarkup(
      createElement(ObjectiveCatalogGrid, {
        entries: [{ test: SAMPLE_TEST, label: "Cambridge" }],
        skill: "reading",
        isEn: false,
      })
    );
    expect(gridHtml).toContain('type="search"');
    expect(gridHtml).toContain("min-h-11");
    expect(gridHtml).toContain("Vào phòng thi");
    expect(gridHtml).toContain("Luyện từng phần");
  });

  it("renders UnifiedTestCardGrid with part shortcuts and quick search", () => {
    const html = renderToStaticMarkup(
      createElement(UnifiedTestCardGrid, {
        items: [
          {
            id: "sp-1",
            slug: "speaking-sample",
            skill: "speaking",
            title: "Speaking Test 1",
            description: "Home, Hobbies & Cities",
            sourceLabel: "Cambridge",
            moduleLabel: "Academic",
            durationMinutes: 14,
            metaSummary: "3 phần · 12 câu",
            primaryHref: "/speaking/speaking-sample",
            partLinks: [
              {
                href: "/speaking/speaking-sample?mode=part&part=1",
                shortLabel: "Phần 1",
                mobileLabel: "Phần 1",
                title: "Part 1",
              },
            ],
          },
        ],
        isEn: false,
        emptyLabel: "Trống",
      })
    );

    expect(html).toContain('type="search"');
    expect(html).toContain("Speaking");
    expect(html).toContain("Phần 1");
    expect(html).toContain("Vào phòng thi");
  });

  it("extends the clean compact footer CSS to all public pages while excluding Admin", () => {
    const css = fs.readFileSync(
      path.join(process.cwd(), "src/components/home-footer.module.css"),
      "utf8"
    );
    expect(css).toContain("main:not(:has([data-admin-workspace])) ~ .footer");
  });

  it("preserves critical Agent 14 invariants and never recreates root src/app/loading.tsx", () => {
    const root = process.cwd();
    expect(fs.existsSync(path.join(root, "src/app/loading.tsx"))).toBe(false);

    const dictationSrc = fs.readFileSync(
      path.join(root, "src/components/dictation/youtube-dictation-player.tsx"),
      "utf8"
    );
    expect(dictationSrc).toContain("segmentEndRef.current = null");
    expect(dictationSrc).toContain("pauseLeadSec");
    expect(dictationSrc).toContain("visibilitychange");
    expect(dictationSrc).toContain("translateAbortRef");
    expect(dictationSrc).toContain("dictAbortRef");
    expect(dictationSrc).toContain("if (!playerReady || !isPlaying) return");

    const flashcardsSrc = fs.readFileSync(
      path.join(root, "src/components/flashcards-client.tsx"),
      "utf8"
    );
    expect(flashcardsSrc).toContain("createReviewEventId");
    expect(flashcardsSrc).toContain("onielts:vocabloop:starred:v2:");
    expect(flashcardsSrc).toContain("useAuthOwnerId");

    const authSrc = fs.readFileSync(path.join(root, "src/app/auth/page.tsx"), "utf8");
    expect(authSrc).toContain("invalidateCompletedTestsCache()");
    expect(authSrc).toContain("window.location.assign(");

    const profileSrc = fs.readFileSync(
      path.join(root, "src/components/profile-client.tsx"),
      "utf8"
    );
    expect(profileSrc).toContain("/api/profile/export");
    expect(profileSrc).toContain('method: "DELETE"');
    expect(profileSrc).toContain("hide_from_leaderboard");

    const dailySrc = fs.readFileSync(
      path.join(root, "src/components/daily-exam-client.tsx"),
      "utf8"
    );
    expect(dailySrc).toContain("attempt.band_score != null");

    const planSrc = fs.readFileSync(
      path.join(root, "src/components/study-plan-card.tsx"),
      "utf8"
    );
    expect(planSrc).toContain("getVietnamDateString");
  });
});
