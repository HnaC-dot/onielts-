import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ExamSeoLandingGate } from "@/components/exam/exam-seo-landing-gate";
import { ForecastClusterStrip } from "@/components/seo/forecast-cluster-strip";
import { practiceGuides } from "@/lib/practice-guides";
import { evaluateSeoChecklist } from "@/lib/seo";
import {
  COLLINS_HUB_BLOG,
  extractNamedReadingPassages,
  FORECAST_PILLAR_LINKS,
  getForecastClusterByBlogSlug,
  getTestCollectionBlogHub,
  isForecastHubClusterSlug,
} from "@/lib/seo-clusters";
import type { IeltsTest } from "@/lib/types";
import { UPGRADED_PILLAR_POSTS } from "../scripts/seo-sprint-7in1-pillars";
import { NEW_CLUSTER_POSTS } from "../scripts/seo-sprint-7in1-cluster";

vi.mock("server-only", () => ({}));

describe("7-in-1 SEO Sprint — Clusters, ExamSeoLandingGate & Content Integrity", () => {
  it("maps tests to their exact collection blog hubs and extracts named passages cleanly", () => {
    expect(
      getTestCollectionBlogHub({
        slug: "collins-practice-tests-for-ielts-3-academic-reading-test-1",
        title_vi: "Collins Practice Tests For IELTS 3 Academic Reading Test 1",
        title_en: "Collins Practice Tests For IELTS 3 Academic Reading Test 1",
        skill: "reading",
      }).href
    ).toBe(COLLINS_HUB_BLOG.href);

    expect(
      getTestCollectionBlogHub({
        slug: "forecast-ielts-academic-writing-test-1-q3-2026-september-december",
        title_vi: "Forecast IELTS Academic Writing Test 1 - Q3 2026",
        title_en: "Forecast IELTS Academic Writing Test 1 - Q3 2026",
        skill: "writing",
      }).href
    ).toBe("/blog/de-thi-ielts-writing-forecast-2026-va-bai-mau");

    expect(
      getTestCollectionBlogHub({
        slug: "ielts-vol-5-academic-reading-test-6",
        title_vi: "IELTS Vol 5 Academic Reading Test 6",
        title_en: "IELTS Vol 5 Academic Reading Test 6",
        skill: "reading",
      }).href
    ).toBe("/blog/bo-de-ielts-recent-actual-test-va-vol-1-9-co-dap-an");

    expect(
      extractNamedReadingPassages([
        { title: "READING PASSAGE 1" },
        { title: "Passage 2: Grey water (Questions 1-14)" },
        { title: "Born to run" },
      ])
    ).toEqual(["Grey water", "Born to run"]);

    expect(FORECAST_PILLAR_LINKS).toHaveLength(4);
    expect(getForecastClusterByBlogSlug("de-thi-ielts-writing-forecast-2026-va-bai-mau")?.skill).toBe(
      "writing"
    );
    expect(isForecastHubClusterSlug("tong-hop-bai-mau-ielts-writing-task-2-forecast-quy-3-2026")).toBe(
      true
    );
  });

  it("renders multi-passage previews, passage-aware FAQs, and reverse Blog Hub link in ExamSeoLandingGate", () => {
    const collinsTest: IeltsTest = {
      id: "collins-3-r1",
      slug: "collins-practice-tests-for-ielts-3-academic-reading-test-1",
      skill: "reading",
      module: "academic",
      title_vi: "Collins Practice Tests For IELTS 3 Academic Reading Test 1",
      title_en: "Collins Practice Tests For IELTS 3 Academic Reading Test 1",
      description_vi: "Đề đọc Collins 3 Test 1",
      description_en: "Collins 3 Reading Test 1",
      duration_minutes: 60,
      difficulty: "band_6_7",
      questionCount: 40,
      created_at: "2026-12-01T00:00:00Z",
      is_published: true,
      sections: [
        {
          id: "p1",
          title: "Grey water",
          passage: "In Abu Dhabi, where fresh water sources are very limited...",
          questions: [
            {
              id: "q1",
              number: 1,
              type: "matching_features",
              prompt: "how much rainwater falls annually in Abu Dhabi",
              correctAnswers: [],
              explanation_vi: "",
              explanation_en: "",
            },
          ],
        },
        {
          id: "p2",
          title: "Born to run",
          passage: "Endurance running shaped human evolution...",
          questions: [
            {
              id: "q15",
              number: 15,
              type: "tfng",
              prompt: "Humans evolved specialized tendons for distance running.",
              correctAnswers: [],
              explanation_vi: "",
              explanation_en: "",
            },
          ],
        },
        {
          id: "p3",
          title: "Life at the limit",
          passage: "Extremophiles thrive in harsh environments...",
          questions: [
            {
              id: "q29",
              number: 29,
              type: "mcq",
              prompt: "What enables microbes to survive extreme salinity?",
              correctAnswers: [],
              explanation_vi: "",
              explanation_en: "",
            },
          ],
        },
      ],
    };

    const html = renderToStaticMarkup(
      createElement(ExamSeoLandingGate, {
        skill: "reading",
        slug: collinsTest.slug,
        titleVi: collinsTest.title_vi,
        titleEn: collinsTest.title_en,
        descriptionVi: collinsTest.description_vi,
        descriptionEn: collinsTest.description_en,
        module: "academic",
        durationMinutes: 60,
        questionCount: 40,
        pathname: `/tests/${collinsTest.slug}`,
        loginHref: `/auth?next=%2Ftests%2F${collinsTest.slug}`,
        isEn: false,
        objectiveTest: collinsTest,
      })
    );

    // Sample questions shown for Passage 1, 2 AND 3 (not just Passage 1)
    expect(html).toContain("Q1.");
    expect(html).toContain("Q15.");
    expect(html).toContain("Q29.");
    // Passage-aware FAQ included for SEO long-tail queries
    expect(html).toContain("Đáp án và giải thích bài đọc Grey water, Born to run, Life at the limit ở đâu?");
    // Reverse internal link to Collins Blog Hub and Band Calculator
    expect(html).toContain(`href="${COLLINS_HUB_BLOG.href}"`);
    expect(html).toContain('href="/band-calculator"');
    // Practice guide renders for Collins 3 Test 1
    expect(practiceGuides[collinsTest.slug]).toBeDefined();
    expect(practiceGuides["ielts-vol-5-academic-reading-test-6"]).toBeDefined();
  });

  it("renders ForecastClusterStrip with links to all 4 Forecast pillars", () => {
    const html = renderToStaticMarkup(
      createElement(ForecastClusterStrip, { activeSkill: "writing", isEn: false, variant: "hub" })
    );
    for (const pillar of FORECAST_PILLAR_LINKS) {
      expect(html).toContain(`href="${pillar.href}"`);
    }
  });

  it("keeps all 11 sprint blog posts at 8/8 SEO checklist with verified PNG covers on disk", () => {
    const allPosts = [...UPGRADED_PILLAR_POSTS, ...NEW_CLUSTER_POSTS];
    expect(allPosts).toHaveLength(11);

    for (const post of allPosts) {
      const check = evaluateSeoChecklist({
        title: post.title_vi,
        slug: post.slug,
        excerpt: post.excerpt_vi,
        contentHtml: post.content_vi,
        coverImageUrl: post.cover_image_url,
        seoMeta: post.seo_meta,
      });
      expect(check.score, `${post.slug} failed SEO checklist`).toBe(check.maxScore);
      const coverPath = path.join(process.cwd(), "public", post.cover_image_url.replace(/^\/+/, ""));
      expect(fs.existsSync(coverPath), `Missing cover: ${coverPath}`).toBe(true);
    }
  });
});
