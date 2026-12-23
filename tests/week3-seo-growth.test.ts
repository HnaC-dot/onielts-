import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ExamSeoLandingGate } from "@/components/exam/exam-seo-landing-gate";
import { ForecastClusterStrip } from "@/components/seo/forecast-cluster-strip";
import { GENERAL_AI_TOOLS, getGeneralAiTool } from "@/lib/ai-tools-config";
import { catalogMetadata, catalogSelection } from "@/lib/catalog-seo";
import { buildNextMetadata, evaluateSeoChecklist } from "@/lib/seo";
import {
  FORECAST_PILLAR_LINKS,
  FORECAST_Q1_2027_MASTER_HUB,
  FORECAST_Q1_2027_PILLAR_LINKS,
  buildObjectiveTestSeoCopy,
  getForecastClusterByBlogSlug,
  getForecastQ1_2027UpgradeLink,
  getTestCollectionBlogHub,
  isForecastHubClusterSlug,
} from "@/lib/seo-clusters";
import type { SpeakingTest } from "@/lib/speaking.types";
import type { WritingTest } from "@/lib/writing.types";
import { WEEK3_HUB_POSTS } from "../scripts/seo-week3-hubs-posts";

vi.mock("server-only", () => ({}));

describe("Week 3 SEO Growth Sprint — Forecast Q1 2027, CTR Metadata, Filter Noindex & Rich Landing Gates", () => {
  it("1. wires all 4 Forecast Q1 2027 pillars, upgrade banners, and collection hubs accurately", () => {
    expect(FORECAST_Q1_2027_PILLAR_LINKS).toHaveLength(4);
    for (const pillar of FORECAST_Q1_2027_PILLAR_LINKS) {
      expect(getForecastClusterByBlogSlug(pillar.slug)?.skill).toBe(pillar.skill);
      expect(isForecastHubClusterSlug(pillar.slug)).toBe(true);
    }
    expect(isForecastHubClusterSlug(FORECAST_Q1_2027_MASTER_HUB.slug)).toBe(true);

    // Legacy 2026 Forecast posts map to matching Q1 2027 upgrade pillar
    expect(
      getForecastQ1_2027UpgradeLink("de-thi-ielts-writing-forecast-2026-va-bai-mau")?.href
    ).toBe("/blog/forecast-writing-quy-1-2027-de-thi-va-bai-mau-band-8");
    expect(
      getForecastQ1_2027UpgradeLink("de-thi-ielts-speaking-forecast-2026-part-1-2-3")?.href
    ).toBe("/blog/forecast-speaking-quy-1-2027-part-1-2-3-bai-mau");

    // Dedicated Vol 7, Vol 8-9, Cam 19, Cam 20, Official Guide & Forecast Q1 2027 hubs
    expect(
      getTestCollectionBlogHub({
        slug: "ielts-vol-7-academic-reading-test-1",
        title_vi: "IELTS Vol 7 Academic Reading Test 1",
        title_en: "IELTS Vol 7 Academic Reading Test 1",
        skill: "reading",
      }).href
    ).toBe("/blog/tron-bo-ielts-vol-7-reading-listening-audio-transcript-dap-an");

    expect(
      getTestCollectionBlogHub({
        slug: "ielts-vol-9-academic-reading-test-9",
        title_vi: "IELTS Vol 9 Academic Reading Test 9",
        title_en: "IELTS Vol 9 Academic Reading Test 9",
        skill: "reading",
      }).href
    ).toBe("/blog/tron-bo-ielts-vol-8-va-vol-9-reading-listening-dap-an");

    expect(
      getTestCollectionBlogHub({
        slug: "cambridge-ielts-20-academic-reading-test-1",
        title_vi: "Cambridge IELTS 20 Reading Test 1",
        title_en: "Cambridge IELTS 20 Reading Test 1",
        skill: "reading",
      }).href
    ).toBe("/blog/giai-chi-tiet-cambridge-ielts-20-full-4-ky-nang");

    expect(
      getTestCollectionBlogHub({
        slug: "cambridge-ielts-19-academic-listening-test-1",
        title_vi: "Cambridge IELTS 19 Listening Test 1",
        title_en: "Cambridge IELTS 19 Listening Test 1",
        skill: "listening",
      }).href
    ).toBe("/blog/giai-chi-tiet-cambridge-ielts-19-full-4-ky-nang");

    expect(
      getTestCollectionBlogHub({
        slug: "official-cambridge-guide-to-ielts-academic-listening-test-2",
        title_vi: "Official Cambridge Guide to IELTS Listening Test 2",
        title_en: "Official Cambridge Guide to IELTS Listening Test 2",
        skill: "listening",
      }).href
    ).toBe("/blog/official-cambridge-guide-to-ielts-listening-audio-transcript-dap-an");

    expect(
      getTestCollectionBlogHub({
        slug: "ielts-trainer-2-academic-reading-test-6",
        title_vi: "IELTS Trainer 2 Academic Reading Test 6",
        title_en: "IELTS Trainer 2 Academic Reading Test 6",
        skill: "reading",
      }).href
    ).toBe("/blog/tron-bo-ielts-trainer-1-va-2-co-dap-an-va-giai-thich");

    expect(
      getTestCollectionBlogHub({
        slug: "road-to-ielts-academic-reading-test-4",
        title_vi: "Road to IELTS Academic Reading Test 4",
        title_en: "Road to IELTS Academic Reading Test 4",
        skill: "reading",
      }).href
    ).toBe("/blog/tron-bo-road-to-ielts-reading-listening-audio-dap-an");

    // ForecastClusterStrip renders both Q1 2027 pillars and legacy 2026 archive links
    const stripHtml = renderToStaticMarkup(
      createElement(ForecastClusterStrip, { activeSkill: "reading", isEn: false, variant: "hub" })
    );
    for (const p of [...FORECAST_Q1_2027_PILLAR_LINKS, ...FORECAST_PILLAR_LINKS]) {
      expect(stripHtml).toContain(`href="${p.href}"`);
    }
  });

  it("2. generates high-CTR Reading & Listening metadata with named passages and answer/transcript cues", () => {
    const readingCopy = buildObjectiveTestSeoCopy({
      skill: "reading",
      titleVi: "IELTS Vol 9 Academic Reading Test 9",
      descriptionVi: "Đề luyện đọc IELTS Vol 9 Test 9.",
      module: "academic",
      questionCount: 40,
      durationMinutes: 60,
      sections: [
        { title: "Passage 1: Theories of Planet Formation Questioned" },
        { title: "Passage 2: Starting School Later" },
      ],
    });
    expect(readingCopy.title).toContain("Đáp Án & Giải Thích");
    expect(readingCopy.description).toContain("Theories of Planet Formation Questioned");
    expect(readingCopy.description).toContain("song ngữ Việt–Anh");
    expect(readingCopy.keywords).toContain("Theories of Planet Formation Questioned reading answers");

    const listeningCopy = buildObjectiveTestSeoCopy({
      skill: "listening",
      titleVi: "IELTS Vol 8 Academic Listening Test 5",
      descriptionVi: "Đề luyện nghe IELTS Vol 8.",
      module: "academic",
      questionCount: 40,
      durationMinutes: 30,
    });
    expect(listeningCopy.title).toBe(
      "IELTS Vol 8 Academic Listening Test 5 — Audio, Transcript & Đáp Án"
    );
    expect(listeningCopy.description).toContain("Transcript đồng bộ");
    expect(listeningCopy.keywords).toContain("IELTS Vol 8 Academic Listening Test 5 transcript");
  });

  it("3. renders full Writing prompts, all Speaking Part 1–3 questions & Band 8 checklists without leaking samples", () => {
    const writingTest: WritingTest = {
      slug: "cambridge-ielts-20-academic-writing-test-1",
      title: "Cambridge IELTS 20 Academic Writing Test 1",
      source: "Cambridge Academic",
      module: "academic",
      durationMinutes: 60,
      status: "published",
      tasks: [
        {
          partNumber: 1,
          taskType: "task_one",
          recommendedMinutes: 20,
          minWords: 150,
          announcement: "You should spend about 20 minutes on this task.",
          promptParagraphs: [
            "The chart below shows the percentage of households in owned and rented accommodation in England and Wales between 1918 and 2011.",
            "Summarise the information by selecting and reporting the main features, and make comparisons where relevant.",
          ],
          samples: [
            {
              id: "s1",
              band: 8.5,
              paragraphs: ["SECRET_LOCKED_WRITING_SAMPLE_DO_NOT_RENDER"],
              wordCount: 180,
            },
          ],
        },
        {
          partNumber: 2,
          taskType: "task_two",
          recommendedMinutes: 40,
          minWords: 250,
          announcement: "You should spend about 40 minutes on this task.",
          promptParagraphs: [
            "Some people believe that governments should invest more money in public transport rather than building new roads.",
            "To what extent do you agree or disagree?",
          ],
          samples: [],
        },
      ],
    };

    const writingHtml = renderToStaticMarkup(
      createElement(ExamSeoLandingGate, {
        skill: "writing",
        slug: writingTest.slug,
        titleVi: writingTest.title,
        titleEn: writingTest.title,
        descriptionVi: "Đề viết Cambridge 20 Test 1",
        descriptionEn: "Cambridge 20 Writing Test 1",
        module: "academic",
        durationMinutes: 60,
        questionCount: 2,
        pathname: `/writing/${writingTest.slug}`,
        loginHref: `/auth?next=%2Fwriting%2F${writingTest.slug}`,
        isEn: false,
        writingTest,
      })
    );
    // Full Task 1 & Task 2 prompt text rendered (not truncated at 220 chars)
    expect(writingHtml).toContain("make comparisons where relevant.");
    expect(writingHtml).toContain("To what extent do you agree or disagree?");
    expect(writingHtml).toContain("Task Achievement / Task Response");
    expect(writingHtml).not.toContain("SECRET_LOCKED_WRITING_SAMPLE_DO_NOT_RENDER");

    const speakingTest: SpeakingTest = {
      slug: "cambridge-ielts-20-academic-speaking-test-1",
      title: "Cambridge IELTS 20 Academic Speaking Test 1",
      source: "Cambridge Academic",
      status: "published",
      parts: [
        {
          partNumber: 1,
          title: "Part 1",
          topic: "hometown and mornings",
          announcement: "Answer questions 1-4",
          questions: [
            {
              questionNumber: 1,
              partNumber: 1,
              questionType: "part_one",
              promptParagraphs: ["What do you like about your hometown?"],
              minRecordingSeconds: 3,
              maxRecordingSeconds: 45,
              samples: [
                {
                  id: "sp1",
                  band: 8.0,
                  text: "SECRET_LOCKED_SPEAKING_SAMPLE_DO_NOT_RENDER",
                  wordCount: 40,
                },
              ],
            },
            {
              questionNumber: 2,
              partNumber: 1,
              questionType: "part_one",
              promptParagraphs: ["Do you prefer quiet mornings or busy mornings?"],
              minRecordingSeconds: 3,
              maxRecordingSeconds: 45,
              samples: [],
            },
          ],
        },
        {
          partNumber: 2,
          title: "Part 2",
          topic: "a helpful neighbour",
          announcement: "Speak for 1-2 minutes",
          questions: [
            {
              questionNumber: 3,
              partNumber: 2,
              questionType: "part_two",
              promptParagraphs: [
                "Describe a person who helped you recently.",
                "You should say:",
                "- who this person is",
                "- how they helped you",
              ],
              minRecordingSeconds: 20,
              maxRecordingSeconds: 150,
              samples: [],
            },
          ],
        },
        {
          partNumber: 3,
          title: "Part 3",
          topic: "community support",
          announcement: "Discussion",
          questions: [
            {
              questionNumber: 4,
              partNumber: 3,
              questionType: "part_three",
              promptParagraphs: ["Why do people in big cities know fewer neighbours today?"],
              minRecordingSeconds: 5,
              maxRecordingSeconds: 75,
              samples: [],
            },
          ],
        },
      ],
    };

    const speakingHtml = renderToStaticMarkup(
      createElement(ExamSeoLandingGate, {
        skill: "speaking",
        slug: speakingTest.slug,
        titleVi: speakingTest.title,
        titleEn: speakingTest.title,
        descriptionVi: "Đề nói Cambridge 20 Test 1",
        descriptionEn: "Cambridge 20 Speaking Test 1",
        module: "academic",
        durationMinutes: 14,
        questionCount: 4,
        pathname: `/speaking/${speakingTest.slug}`,
        loginHref: `/auth?next=%2Fspeaking%2F${speakingTest.slug}`,
        isEn: false,
        speakingTest,
      })
    );
    expect(speakingHtml).toContain("Do you prefer quiet mornings or busy mornings?");
    expect(speakingHtml).toContain("- how they helped you");
    expect(speakingHtml).toContain("Why do people in big cities know fewer neighbours today?");
    expect(speakingHtml).not.toContain("SECRET_LOCKED_SPEAKING_SAMPLE_DO_NOT_RENDER");
  });

  it("4. marks filtered catalog pages noindex/follow while keeping unfiltered pages indexable", () => {
    const items = [{ source: "Collins Academic" }, { source: "Cambridge Academic" }];
    const filtered = catalogSelection(items, (t) => t.source, { source: "Collins Academic" }, "source", "/speaking");
    const filteredMeta = buildNextMetadata(catalogMetadata("Speaking", filtered, false));
    expect(filteredMeta.robots).toEqual({ index: false, follow: true });

    const unfiltered = catalogSelection(items, (t) => t.source, {}, "source", "/speaking");
    const unfilteredMeta = buildNextMetadata(catalogMetadata("Speaking", unfiltered, false));
    expect(unfilteredMeta.robots).toEqual({ index: true, follow: true });
  });

  it("5. consolidates grammar-corrector into grammar-checker with 301 redirect in next.config.ts", () => {
    expect(getGeneralAiTool("grammar-corrector")).toBeUndefined();
    expect(GENERAL_AI_TOOLS.some((t) => t.slug === "grammar-corrector")).toBe(false);
    const checker = getGeneralAiTool("grammar-checker");
    expect(checker).toBeDefined();
    expect(checker?.options.map((o) => o.key)).toEqual(["strictness", "mode"]);

    const nextConfigSrc = fs.readFileSync(path.join(process.cwd(), "next.config.ts"), "utf8");
    expect(nextConfigSrc).toContain('source: "/tools/grammar-corrector"');
    expect(nextConfigSrc).toContain('destination: "/tools/grammar-checker"');
    expect(nextConfigSrc).toContain("permanent: true");
  });

  it("6. keeps Week 3 blog hubs at 8/8 SEO checklist with verified PNG covers", () => {
    expect(WEEK3_HUB_POSTS).toHaveLength(2);
    for (const post of WEEK3_HUB_POSTS) {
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
