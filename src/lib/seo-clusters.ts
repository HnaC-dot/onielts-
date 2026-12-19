import { getTestSource } from "./test-sources";
import type { IeltsTest, TestSection } from "./types";

export interface SeoClusterLink {
  skill: IeltsTest["skill"];
  slug: string;
  href: string;
  hubHref: string;
  shortVi: string;
  shortEn: string;
  titleVi: string;
  titleEn: string;
  descriptionVi: string;
  descriptionEn: string;
}

export const FORECAST_PILLAR_LINKS: readonly SeoClusterLink[] = [
  {
    skill: "writing",
    slug: "de-thi-ielts-writing-forecast-2026-va-bai-mau",
    href: "/blog/de-thi-ielts-writing-forecast-2026-va-bai-mau",
    hubHref: "/writing?source=forecast",
    shortVi: "Forecast Writing Quý 3 2026",
    shortEn: "Writing Forecast Q3 2026",
    titleVi: "IELTS Writing Forecast Quý 3 2026: Đề thi, Dàn ý & Bài mẫu Band 7.5+",
    titleEn: "IELTS Writing Forecast Q3 2026: Prompts, Outlines & Band 7.5+ Samples",
    descriptionVi: "Trọn bộ đề Task 1 & Task 2 Quý 2 & Quý 3 2026 kèm dàn ý, bài mẫu và chấm AI Onie 4 tiêu chí.",
    descriptionEn: "Complete Q2 & Q3 2026 Task 1 & Task 2 prompts with outlines, samples, and 4-criteria AI grading.",
  },
  {
    skill: "reading",
    slug: "de-thi-ielts-reading-forecast-2026-co-dap-an",
    href: "/blog/de-thi-ielts-reading-forecast-2026-co-dap-an",
    hubHref: "/tests/reading?source=forecast",
    shortVi: "Forecast Reading Quý 3 2026",
    shortEn: "Reading Forecast Q3 2026",
    titleVi: "IELTS Reading Forecast Quý 3 & Q2 2026: 16 đề & 48 bài đọc có đáp án",
    titleEn: "IELTS Reading Forecast 2026 (Q2 & Q3): 16 Full Tests & 48 Passages",
    descriptionVi: "Đầy đủ 16 đề (48 bài đọc học thuật) có đáp án kiểm định và giải thích dẫn chứng Việt–Anh.",
    descriptionEn: "All 16 tests (48 passages) with verified answers and bilingual passage evidence.",
  },
  {
    skill: "listening",
    slug: "de-thi-ielts-listening-forecast-2026-co-dap-an",
    href: "/blog/de-thi-ielts-listening-forecast-2026-co-dap-an",
    hubHref: "/tests/listening?source=forecast",
    shortVi: "Forecast Listening Quý 3 2026",
    shortEn: "Listening Forecast Q3 2026",
    titleVi: "IELTS Listening Forecast Quý 3 & Q2 2026: 16 đề có Audio & Đáp án",
    titleEn: "IELTS Listening Forecast 2026 (Q2 & Q3): 16 Tests with Audio & Answers",
    descriptionVi: "Trọn bộ 16 đề nghe 4 Part chuẩn máy tính kèm Audio, Transcript và chế độ chép chính tả Dictation.",
    descriptionEn: "16 full 4-part computer-delivered Listening tests with audio, synced transcripts, and dictation.",
  },
  {
    skill: "speaking",
    slug: "de-thi-ielts-speaking-forecast-2026-part-1-2-3",
    href: "/blog/de-thi-ielts-speaking-forecast-2026-part-1-2-3",
    hubHref: "/speaking?source=forecast",
    shortVi: "Forecast Speaking Quý 3 2026",
    shortEn: "Speaking Forecast Q3 2026",
    titleVi: "IELTS Speaking Forecast Quý 3 2026: Part 1, 2 Cue Card & Part 3",
    titleEn: "IELTS Speaking Forecast Q3 2026: Parts 1, 2 Cue Cards & Part 3",
    descriptionVi: "18 bộ đề Speaking Forecast kèm danh sách Cue Card Part 2 và phòng ghi âm chấm phát âm AI.",
    descriptionEn: "18 complete Speaking Forecast tests with Part 2 Cue Cards and AI pronunciation scoring.",
  },
] as const;

export const COLLINS_HUB_BLOG = {
  slug: "tron-bo-collins-practice-tests-for-ielts-1-2-3-co-dap-an",
  href: "/blog/tron-bo-collins-practice-tests-for-ielts-1-2-3-co-dap-an",
  titleVi: "Trọn bộ Collins Practice Tests for IELTS 1, 2, 3 có đáp án & giải thích",
  titleEn: "Complete Collins Practice Tests for IELTS 1, 2 & 3 with Answers",
} as const;

export function getForecastClusterBySkill(skill: IeltsTest["skill"]): SeoClusterLink {
  return (
    FORECAST_PILLAR_LINKS.find((item) => item.skill === skill) ??
    FORECAST_PILLAR_LINKS[0]
  );
}

export function getForecastClusterByBlogSlug(slug: string): SeoClusterLink | undefined {
  return FORECAST_PILLAR_LINKS.find((item) => item.slug === slug);
}

export function isForecastHubClusterSlug(slug: string): boolean {
  return (
    FORECAST_PILLAR_LINKS.some((item) => item.slug === slug) ||
    slug === "tong-hop-bai-mau-ielts-writing-task-2-forecast-quy-3-2026" ||
    slug === "huong-dan-bai-mau-ielts-writing-task-1-forecast-quy-3-2026" ||
    slug === "lo-trinh-14-ngay-on-ielts-forecast-quy-3-2026-va-tinh-band"
  );
}

export interface CollectionBlogHubLink {
  href: string;
  labelVi: string;
  labelEn: string;
  eyebrowVi: string;
  eyebrowEn: string;
}

export function getTestCollectionBlogHub(test: {
  slug: string;
  title_vi: string;
  title_en: string;
  skill: IeltsTest["skill"];
}): CollectionBlogHubLink {
  const source = getTestSource(test);
  const slugLower = test.slug.toLowerCase();

  if (source === "forecast") {
    const cluster = getForecastClusterBySkill(test.skill);
    return {
      href: cluster.href,
      labelVi: cluster.titleVi,
      labelEn: cluster.titleEn,
      eyebrowVi: "Bài tổng hợp bộ đề Forecast 2026",
      eyebrowEn: "Forecast 2026 Collection Guide",
    };
  }

  if (source === "collins") {
    return {
      href: COLLINS_HUB_BLOG.href,
      labelVi: COLLINS_HUB_BLOG.titleVi,
      labelEn: COLLINS_HUB_BLOG.titleEn,
      eyebrowVi: "Bài tổng hợp bộ Collins IELTS 1–3",
      eyebrowEn: "Collins IELTS 1–3 Collection Guide",
    };
  }

  if (source === "cambridge") {
    // MASTER-075: Match both "cambridge-ielts-21-*" and "cam21-*" slugs
    if (/\bcam(?:bridge-ielts-)?21\b/.test(slugLower)) {
      return {
        href: "/blog/giai-chi-tiet-cambridge-ielts-21-full-4-ky-nang",
        labelVi: "Giải chi tiết Cambridge IELTS 21 full 4 kỹ năng mới nhất",
        labelEn: "Cambridge IELTS 21 Complete 4-Skill Guide & Answers",
        eyebrowVi: "Hướng dẫn trọn bộ Cambridge 21",
        eyebrowEn: "Cambridge 21 Study Guide",
      };
    }
    return {
      href: "/blog/tron-bo-cambridge-ielts-10-21-co-dap-an",
      labelVi: "Trọn bộ Cambridge IELTS 10–21 có đáp án & giải thích chi tiết",
      labelEn: "Complete Cambridge IELTS 10–21 Tests with Answers",
      eyebrowVi: "Bài tổng hợp Cambridge IELTS",
      eyebrowEn: "Cambridge IELTS Hub",
    };
  }

  if (source === "ielts-vol") {
    if (slugLower.includes("vol-10")) {
      return test.skill === "listening"
        ? {
            href: "/blog/tron-bo-ielts-listening-vol-10-audio-transcript-dap-an",
            labelVi: "Trọn bộ IELTS Listening Vol 10 (10 đề): Audio, Transcript & Đáp án",
            labelEn: "Complete IELTS Listening Vol 10 (10 Tests): Audio & Answers",
            eyebrowVi: "Bài tổng hợp IELTS Vol 10 Listening",
            eyebrowEn: "IELTS Vol 10 Listening Guide",
          }
        : {
            href: "/blog/tron-bo-ielts-reading-vol-10-co-dap-an-va-giai-thich",
            labelVi: "Trọn bộ IELTS Reading Vol 10 (10 đề) có đáp án & giải thích",
            labelEn: "Complete IELTS Reading Vol 10 (10 Tests) with Answers",
            eyebrowVi: "Bài tổng hợp IELTS Vol 10 Reading",
            eyebrowEn: "IELTS Vol 10 Reading Guide",
          };
    }
    return {
      href: "/blog/bo-de-ielts-recent-actual-test-va-vol-1-9-co-dap-an",
      labelVi: "Bộ đề IELTS Recent Actual Test & Vol 1–9 có đáp án chi tiết",
      labelEn: "IELTS Recent Actual Tests & Vol 1–9 with Full Answers",
      eyebrowVi: "Bài tổng hợp IELTS Vol 1–9",
      eyebrowEn: "IELTS Vol 1–9 Guide",
    };
  }

  if (source === "recent-actual") {
    return {
      href: "/blog/bo-de-ielts-recent-actual-test-va-vol-1-9-co-dap-an",
      labelVi: "Bộ đề IELTS Recent Actual Test & Vol 1–9 có đáp án chi tiết",
      labelEn: "IELTS Recent Actual Tests & Vol 1–9 with Full Answers",
      eyebrowVi: "Bài tổng hợp Recent Actual",
      eyebrowEn: "Recent Actual Guide",
    };
  }

  const fallbackBySkill: Record<IeltsTest["skill"], CollectionBlogHubLink> = {
    reading: {
      href: "/blog/cac-dang-bai-ielts-reading-va-chien-thuat-band-8",
      labelVi: "Các dạng bài IELTS Reading & chiến thuật đạt Band 8.0+",
      labelEn: "IELTS Reading Question Types & Band 8.0+ Strategies",
      eyebrowVi: "Chiến thuật IELTS Reading",
      eyebrowEn: "Reading Strategy Guide",
    },
    listening: {
      href: "/blog/luyen-nghe-ielts-listening-chep-chinh-ta-hieu-qua",
      labelVi: "Luyện nghe IELTS Listening hiệu quả với Chép chính tả",
      labelEn: "How to Boost IELTS Listening with Dictation Practice",
      eyebrowVi: "Chiến thuật IELTS Listening",
      eyebrowEn: "Listening Strategy Guide",
    },
    writing: {
      href: "/blog/cach-viet-ielts-writing-task-1-va-task-2-band-7-plus",
      labelVi: "Cách viết IELTS Writing Task 1 & Task 2 đạt Band 7.0+",
      labelEn: "IELTS Writing Task 1 & Task 2 Band 7.0+ Framework",
      eyebrowVi: "Chiến thuật IELTS Writing",
      eyebrowEn: "Writing Strategy Guide",
    },
    speaking: {
      href: "/blog/lo-trinh-tu-hoc-ielts-speaking-part-1-2-3-tai-nha",
      labelVi: "Lộ trình tự học IELTS Speaking Part 1, 2, 3 tại nhà",
      labelEn: "Self-Study Roadmap for IELTS Speaking Parts 1, 2 & 3",
      eyebrowVi: "Chiến thuật IELTS Speaking",
      eyebrowEn: "Speaking Strategy Guide",
    },
  };

  return fallbackBySkill[test.skill];
}

export function cleanDistinctivePassageTitle(raw?: string | null): string {
  const cleaned = String(raw || "")
    .trim()
    .replace(/^\s*(?:reading\s+)?(?:passage|part|section)\s*[-–—]?\s*\d+\s*[:–—-]?\s*/i, "")
    .replace(/\s*\(?\bquestions?(?:\s+\d+(?:\s*[–—-]\s*\d+)?)?\)?\s*[.]?\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  if (
    !cleaned ||
    cleaned.length < 3 ||
    /^(?:reading\s+passage|passage|part|section)\s*\d*$/i.test(cleaned) ||
    /^(?:\d+|below|read the text below.*)$/i.test(cleaned)
  ) {
    return "";
  }
  return cleaned;
}

export function extractNamedReadingPassages(sections?: readonly Pick<TestSection, "title">[]): string[] {
  if (!sections?.length) return [];
  return sections
    .map((sec) => cleanDistinctivePassageTitle(sec.title))
    .filter(Boolean);
}
