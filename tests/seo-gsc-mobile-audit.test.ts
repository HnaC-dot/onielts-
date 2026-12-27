import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  buildSpeakingTestSeoCopy,
  buildWritingTestSeoCopy,
  detectWritingTaskProfile,
  getCollectionDirectoryByBlogSlug,
} from "@/lib/seo-clusters";
import { BlogCover } from "@/components/blog-cover";
import { ExamSeoLandingGate } from "@/components/exam/exam-seo-landing-gate";
import type { SpeakingTest } from "@/lib/speaking.types";
import type { WritingTest } from "@/lib/writing.types";

describe("GSC SEO & Mobile Growth Audit Fixes", () => {
  it("builds high-CTR Writing metadata without internal 'Onie chấm bài' jargon and detects task types", () => {
    const profile = detectWritingTaskProfile([
      {
        partNumber: 1,
        promptParagraphs: [
          "The line graph below shows electricity production in four countries between 1980 and 2020.",
        ],
      },
      {
        partNumber: 2,
        promptParagraphs: [
          "Some people think governments should fund arts while others disagree. To what extent do you agree or disagree?",
        ],
      },
    ]);
    expect(profile.task1TypeVi).toContain("biểu đồ đường");
    expect(profile.task2TypeVi).toContain("Agree / Disagree");

    const copy = buildWritingTestSeoCopy({
      title: "Cambridge IELTS 20 Academic Writing Test 1",
      source: "Cambridge Academic",
      task1TypeVi: profile.task1TypeVi,
      task2TypeVi: profile.task2TypeVi,
    });
    expect(copy.title).not.toContain("Onie chấm bài");
    expect(copy.title).toContain("Bài Mẫu");
    expect(copy.description).toContain("biểu đồ đường");
    expect(copy.description).toContain("Agree / Disagree");
  });

  it("builds high-CTR Speaking metadata with Part 1–3 topics and sample intent cues", () => {
    const copy = buildSpeakingTestSeoCopy({
      title: "Cambridge IELTS 21 Academic Speaking Test 1",
      source: "Cambridge Academic",
      topics: ["Work and Study", "A memorable trip", "Modern tourism"],
    });
    expect(copy.title).not.toContain("Onie chấm bài");
    expect(copy.title).toContain("Part 1–3");
    expect(copy.title).toContain("Bài Mẫu");
    expect(copy.description).toContain("Work and Study");
    expect(copy.description).toContain("Modern tourism");
  });

  it("maps major collection blog hubs (Vol 7/8-9/10, Cambridge, Trainer, Collins, Official Guide) to test directory matchers", () => {
    const vol7 = getCollectionDirectoryByBlogSlug(
      "tron-bo-ielts-vol-7-reading-listening-audio-transcript-dap-an"
    );
    expect(vol7).toBeDefined();
    expect(vol7?.matches({ slug: "ielts-vol-7-academic-reading-test-4", skill: "reading", title_vi: "IELTS Vol 7 Reading Test 4", title_en: "" })).toBe(true);
    expect(vol7?.matches({ slug: "ielts-vol-10-academic-listening-test-1", skill: "listening", title_vi: "IELTS Vol 10 Listening Test 1", title_en: "" })).toBe(false);

    const vol10L = getCollectionDirectoryByBlogSlug(
      "tron-bo-ielts-listening-vol-10-audio-transcript-dap-an"
    );
    expect(vol10L?.matches({ slug: "ielts-vol-10-academic-listening-test-1", skill: "listening", title_vi: "", title_en: "" })).toBe(true);
    expect(vol10L?.matches({ slug: "ielts-vol-10-academic-reading-test-1", skill: "reading", title_vi: "", title_en: "" })).toBe(false);

    const cam20 = getCollectionDirectoryByBlogSlug(
      "giai-chi-tiet-cambridge-ielts-20-full-4-ky-nang"
    );
    expect(cam20?.matches({ slug: "cambridge-ielts-20-academic-reading-test-1", skill: "reading", title_vi: "", title_en: "" })).toBe(true);
    expect(cam20?.matches({ slug: "cambridge-ielts-19-academic-reading-test-1", skill: "reading", title_vi: "", title_en: "" })).toBe(false);

    const trainer = getCollectionDirectoryByBlogSlug(
      "tron-bo-ielts-trainer-1-va-2-co-dap-an-va-giai-thich"
    );
    expect(trainer?.matches({ slug: "ielts-trainer-2-academic-reading-test-3", skill: "reading", title_vi: "", title_en: "" })).toBe(true);

    const collins = getCollectionDirectoryByBlogSlug(
      "tron-bo-collins-practice-tests-for-ielts-1-2-3-co-dap-an"
    );
    expect(collins?.matches({ slug: "collins-practice-tests-for-ielts-3-academic-reading-test-1", skill: "reading", title_vi: "", title_en: "" })).toBe(true);
  });

  it("renders prompt-specific Writing strategy & explicit Task 1 image dimensions without leaking locked samples", () => {
    const writingTest: WritingTest = {
      slug: "cambridge-ielts-20-academic-writing-test-2",
      title: "Cambridge IELTS 20 Academic Writing Test 2",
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
            "The line graph below shows electricity production in four countries between 1980 and 2020.",
          ],
          imageUrl: "/images/writing/sample-line-graph.png",
          samples: [
            {
              id: "locked-1",
              band: 8.0,
              paragraphs: ["DO_NOT_LEAK_SAMPLE_ESSAY"],
              wordCount: 170,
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
            "Some people think governments should fund arts while others disagree. To what extent do you agree or disagree?",
          ],
          samples: [],
        },
      ],
    };

    const html = renderToStaticMarkup(
      createElement(ExamSeoLandingGate, {
        skill: "writing",
        slug: writingTest.slug,
        titleVi: writingTest.title,
        titleEn: writingTest.title,
        descriptionVi: "Đề Writing Cambridge 20 Test 2",
        descriptionEn: "Cambridge 20 Writing Test 2",
        module: "academic",
        durationMinutes: 60,
        questionCount: 2,
        pathname: `/writing/${writingTest.slug}`,
        loginHref: `/auth?next=%2Fwriting%2F${writingTest.slug}`,
        isEn: false,
        writingTest,
      })
    );

    expect(html).toContain("Phân tích dạng đề &amp; chiến thuật riêng");
    expect(html).toContain("biểu đồ đường");
    expect(html).toContain("Agree / Disagree");
    expect(html).toContain('width="800"');
    expect(html).toContain('height="450"');
    expect(html).not.toContain("DO_NOT_LEAK_SAMPLE_ESSAY");

    const speakingTest: SpeakingTest = {
      slug: "cambridge-ielts-20-academic-speaking-test-2",
      title: "Cambridge IELTS 20 Academic Speaking Test 2",
      source: "Cambridge Academic",
      status: "published",
      parts: [
        {
          partNumber: 1,
          title: "Part 1",
          topic: "music and weekends",
          announcement: "Answer questions 1-4",
          questions: [
            {
              questionNumber: 1,
              partNumber: 1,
              questionType: "part_one",
              promptParagraphs: ["What kind of music do you enjoy?"],
              minRecordingSeconds: 3,
              maxRecordingSeconds: 45,
              samples: [{ id: "sp-1", band: 8.0, text: "LOCKED_SPEAKING_SAMPLE", wordCount: 40 }],
            },
          ],
        },
        {
          partNumber: 2,
          title: "Part 2",
          topic: "A live concert",
          announcement: "Speak for 1-2 minutes",
          questions: [
            {
              questionNumber: 2,
              partNumber: 2,
              questionType: "part_two",
              promptParagraphs: ["Describe a live concert you attended."],
              minRecordingSeconds: 30,
              maxRecordingSeconds: 120,
              samples: [],
            },
          ],
        },
        {
          partNumber: 3,
          title: "Part 3",
          topic: "Music industry",
          announcement: "Discussion questions",
          questions: [
            {
              questionNumber: 3,
              partNumber: 3,
              questionType: "part_three",
              promptParagraphs: ["How has streaming changed the music industry?"],
              minRecordingSeconds: 10,
              maxRecordingSeconds: 90,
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
        descriptionVi: "Đề Speaking Cambridge 20 Test 2",
        descriptionEn: "Cambridge 20 Speaking Test 2",
        module: "academic",
        durationMinutes: 15,
        questionCount: 1,
        pathname: `/speaking/${speakingTest.slug}`,
        loginHref: `/auth?next=%2Fspeaking%2F${speakingTest.slug}`,
        isEn: false,
        speakingTest,
      })
    );

    expect(speakingHtml).toContain("What kind of music do you enjoy?");
    expect(speakingHtml).not.toContain("Phân tích dạng đề &amp; chiến thuật riêng");
    expect(speakingHtml).not.toContain("LOCKED_SPEAKING_SAMPLE");
  });

  it("renders next/image with responsive sizes for local & configured hosts while preserving raw img fallback for unconfigured hosts", () => {
    const localHeroHtml = renderToStaticMarkup(
      createElement(BlogCover, {
        coverImageUrl: "/images/blog/ielts-vol-10.png",
        alt: "IELTS Vol 10",
        title: "Trọn bộ IELTS Vol 10",
        variant: "hero",
      })
    );
    expect(localHeroHtml).toContain("sizes=");
    expect(localHeroHtml).toContain("/_next/image");

    const externalHtml = renderToStaticMarkup(
      createElement(BlogCover, {
        coverImageUrl: "https://cdn.example.com/custom-cover.webp",
        alt: "Custom cover",
        title: "Custom cover",
        variant: "card",
      })
    );
    expect(externalHtml).toContain('src="https://cdn.example.com/custom-cover.webp"');
    expect(externalHtml).not.toContain("/_next/image");
  });
});
