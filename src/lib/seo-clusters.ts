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

export const FORECAST_Q1_2027_PILLAR_LINKS: readonly SeoClusterLink[] = [
  {
    skill: "writing",
    slug: "forecast-writing-quy-1-2027-de-thi-va-bai-mau-band-8",
    href: "/blog/forecast-writing-quy-1-2027-de-thi-va-bai-mau-band-8",
    hubHref: "/writing?source=forecast",
    shortVi: "Forecast Writing Q1 2027",
    shortEn: "Writing Forecast Q1 2027",
    titleVi: "IELTS Writing Forecast Quý 1 2027: Đề thi, Dàn ý & Bài mẫu Band 8.0",
    titleEn: "IELTS Writing Forecast Q1 2027: Prompts, Outlines & Band 8.0 Samples",
    descriptionVi: "Cập nhật trọn bộ đề Task 1 & Task 2 Quý 1 2027 kèm dàn ý, bài mẫu Band 8.0 và chấm AI Onie 4 tiêu chí.",
    descriptionEn: "Latest Q1 2027 Task 1 & Task 2 prompts with outlines, Band 8.0 samples, and 4-criteria Onie grading.",
  },
  {
    skill: "reading",
    slug: "ielts-reading-forecast-quy-1-2027-de-thi-va-dap-an",
    href: "/blog/ielts-reading-forecast-quy-1-2027-de-thi-va-dap-an",
    hubHref: "/tests/reading?source=forecast",
    shortVi: "Forecast Reading Q1 2027",
    shortEn: "Reading Forecast Q1 2027",
    titleVi: "IELTS Reading Forecast Quý 1 2027: Đề thi mới nhất & Đáp án chi tiết",
    titleEn: "IELTS Reading Forecast Q1 2027: Latest Passages & Verified Answers",
    descriptionVi: "Tổng hợp các bài đọc Reading trọng tâm Quý 1 2027 kèm đáp án kiểm định và giải thích song ngữ Việt–Anh.",
    descriptionEn: "High-frequency Q1 2027 Reading passages with verified answers and bilingual evidence explanations.",
  },
  {
    skill: "listening",
    slug: "ielts-listening-forecast-quy-1-2027-audio-transcript-dap-an",
    href: "/blog/ielts-listening-forecast-quy-1-2027-audio-transcript-dap-an",
    hubHref: "/tests/listening?source=forecast",
    shortVi: "Forecast Listening Q1 2027",
    shortEn: "Listening Forecast Q1 2027",
    titleVi: "IELTS Listening Forecast Quý 1 2027: Audio, Transcript & Đáp án",
    titleEn: "IELTS Listening Forecast Q1 2027: Audio, Transcripts & Answers",
    descriptionVi: "Luyện bộ đề Listening dự đoán Quý 1 2027 chuẩn máy tính kèm Audio, Transcript đồng bộ và chép chính tả.",
    descriptionEn: "Computer-delivered Q1 2027 Listening practice tests with audio, synced transcripts, and dictation.",
  },
  {
    skill: "speaking",
    slug: "forecast-speaking-quy-1-2027-part-1-2-3-bai-mau",
    href: "/blog/forecast-speaking-quy-1-2027-part-1-2-3-bai-mau",
    hubHref: "/speaking?source=forecast",
    shortVi: "Forecast Speaking Q1 2027",
    shortEn: "Speaking Forecast Q1 2027",
    titleVi: "IELTS Speaking Forecast Quý 1 2027: Full Part 1, 2 Cue Card & Part 3",
    titleEn: "IELTS Speaking Forecast Q1 2027: Full Parts 1, 2 Cue Cards & Part 3",
    descriptionVi: "Trọn bộ chủ đề Speaking Forecast Quý 1 2027 kèm Cue Card Part 2, bài mẫu và phòng thu âm chấm IPA.",
    descriptionEn: "Complete Q1 2027 Speaking Forecast topics with Part 2 Cue Cards, samples, and IPA scoring.",
  },
] as const;

export const FORECAST_Q1_2027_MASTER_HUB = {
  slug: "ielts-forecast-quy-4-2026-va-quy-1-2027-full-4-ky-nang",
  href: "/blog/ielts-forecast-quy-4-2026-va-quy-1-2027-full-4-ky-nang",
  titleVi: "IELTS Forecast Quý 4 2026 & Quý 1 2027 Full 4 Kỹ Năng",
  titleEn: "IELTS Forecast Q4 2026 & Q1 2027 — All 4 Skills",
} as const;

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

export function getForecastQ1_2027BySkill(skill: IeltsTest["skill"]): SeoClusterLink {
  return (
    FORECAST_Q1_2027_PILLAR_LINKS.find((item) => item.skill === skill) ??
    FORECAST_Q1_2027_PILLAR_LINKS[0]
  );
}

export function getForecastClusterByBlogSlug(slug: string): SeoClusterLink | undefined {
  return (
    FORECAST_Q1_2027_PILLAR_LINKS.find((item) => item.slug === slug) ??
    FORECAST_PILLAR_LINKS.find((item) => item.slug === slug)
  );
}

/**
 * Returns the matching Q1 2027 Forecast pillar when viewing a legacy 2026 Forecast post,
 * so link equity and readers flow directly into the active Q1 2027 cluster.
 */
export function getForecastQ1_2027UpgradeLink(slug: string): SeoClusterLink | undefined {
  const legacySkillMap: Record<string, IeltsTest["skill"]> = {
    "de-thi-ielts-writing-forecast-2026-va-bai-mau": "writing",
    "tong-hop-bai-mau-ielts-writing-task-2-forecast-quy-3-2026": "writing",
    "huong-dan-bai-mau-ielts-writing-task-1-forecast-quy-3-2026": "writing",
    "de-thi-ielts-reading-forecast-2026-co-dap-an": "reading",
    "de-thi-ielts-listening-forecast-2026-co-dap-an": "listening",
    "de-thi-ielts-speaking-forecast-2026-part-1-2-3": "speaking",
  };
  const skill = legacySkillMap[slug];
  return skill ? getForecastQ1_2027BySkill(skill) : undefined;
}

export function isForecastHubClusterSlug(slug: string): boolean {
  return (
    FORECAST_Q1_2027_PILLAR_LINKS.some((item) => item.slug === slug) ||
    FORECAST_PILLAR_LINKS.some((item) => item.slug === slug) ||
    slug === FORECAST_Q1_2027_MASTER_HUB.slug ||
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
    const is2027 = /\b2027\b|q1[-_ ]?2027|quy[-_ ]?1[-_ ]?2027/.test(
      `${slugLower} ${test.title_vi.toLowerCase()} ${test.title_en.toLowerCase()}`
    );
    const cluster = is2027
      ? getForecastQ1_2027BySkill(test.skill)
      : getForecastClusterBySkill(test.skill);
    return {
      href: cluster.href,
      labelVi: cluster.titleVi,
      labelEn: cluster.titleEn,
      eyebrowVi: is2027 ? "Bài tổng hợp bộ đề Forecast Q1 2027" : "Bài tổng hợp bộ đề Forecast 2026",
      eyebrowEn: is2027 ? "Forecast Q1 2027 Collection Guide" : "Forecast 2026 Collection Guide",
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

  if (source === "trainer") {
    return {
      href: "/blog/tron-bo-ielts-trainer-1-va-2-co-dap-an-va-giai-thich",
      labelVi: "Trọn bộ IELTS Trainer 1 & 2 (24 đề Reading & Listening): Audio, Transcript & Đáp án",
      labelEn: "Complete IELTS Trainer 1 & 2 (24 Reading & Listening Tests): Audio & Keys",
      eyebrowVi: "Bài tổng hợp IELTS Trainer 1 & 2",
      eyebrowEn: "IELTS Trainer 1 & 2 Collection Guide",
    };
  }

  if (source === "road-to-ielts") {
    return {
      href: "/blog/tron-bo-road-to-ielts-reading-listening-audio-dap-an",
      labelVi: "Trọn bộ Road to IELTS (12 đề Reading & Listening): Audio, Transcript & Đáp án",
      labelEn: "Complete Road to IELTS (12 Reading & Listening Tests): Audio & Answers",
      eyebrowVi: "Bài tổng hợp Road to IELTS",
      eyebrowEn: "Road to IELTS Collection Guide",
    };
  }

  if (source === "official-guide" && test.skill === "listening") {
    return {
      href: "/blog/official-cambridge-guide-to-ielts-listening-audio-transcript-dap-an",
      labelVi: "Official Cambridge Guide to IELTS Listening: Audio, Transcript & Đáp án",
      labelEn: "Official Cambridge Guide to IELTS Listening: Audio, Transcript & Answers",
      eyebrowVi: "Bài tổng hợp Official Cambridge Guide",
      eyebrowEn: "Official Cambridge Guide Hub",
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
    if (/\bcam(?:bridge-ielts-)?20\b/.test(slugLower)) {
      return {
        href: "/blog/giai-chi-tiet-cambridge-ielts-20-full-4-ky-nang",
        labelVi: "Giải chi tiết Cambridge IELTS 20 full 4 kỹ năng có đáp án",
        labelEn: "Cambridge IELTS 20 Complete 4-Skill Guide & Answers",
        eyebrowVi: "Hướng dẫn trọn bộ Cambridge 20",
        eyebrowEn: "Cambridge 20 Study Guide",
      };
    }
    if (/\bcam(?:bridge-ielts-)?19\b/.test(slugLower)) {
      return {
        href: "/blog/giai-chi-tiet-cambridge-ielts-19-full-4-ky-nang",
        labelVi: "Giải chi tiết Cambridge IELTS 19 full 4 kỹ năng có đáp án",
        labelEn: "Cambridge IELTS 19 Complete 4-Skill Guide & Answers",
        eyebrowVi: "Hướng dẫn trọn bộ Cambridge 19",
        eyebrowEn: "Cambridge 19 Study Guide",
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
    if (slugLower.includes("vol-7")) {
      return {
        href: "/blog/tron-bo-ielts-vol-7-reading-listening-audio-transcript-dap-an",
        labelVi: "Trọn bộ IELTS Vol 7 (Reading & Listening): Audio, Transcript & Đáp án",
        labelEn: "Complete IELTS Vol 7 (Reading & Listening): Audio, Transcript & Answers",
        eyebrowVi: "Bài tổng hợp IELTS Vol 7",
        eyebrowEn: "IELTS Vol 7 Study Guide",
      };
    }
    if (slugLower.includes("vol-8") || slugLower.includes("vol-9")) {
      return {
        href: "/blog/tron-bo-ielts-vol-8-va-vol-9-reading-listening-dap-an",
        labelVi: "Trọn bộ IELTS Vol 8 & Vol 9 (Reading & Listening) có đáp án chi tiết",
        labelEn: "Complete IELTS Vol 8 & Vol 9 (Reading & Listening) with Answers",
        eyebrowVi: "Bài tổng hợp IELTS Vol 8 & Vol 9",
        eyebrowEn: "IELTS Vol 8 & 9 Study Guide",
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

/**
 * Builds high-CTR default SEO title, description, and keywords for Reading & Listening
 * test detail pages (`/tests/[slug]`). Explicit `seo_meta.metaTitle` / `seo_meta.metaDescription`
 * overrides in Supabase still take precedence inside `buildNextMetadata`.
 */
export function buildObjectiveTestSeoCopy(params: {
  skill: IeltsTest["skill"];
  titleVi: string;
  descriptionVi?: string | null;
  module: "academic" | "general";
  questionCount: number;
  durationMinutes: number;
  sections?: readonly Pick<TestSection, "title">[];
}): {
  title: string;
  description: string;
  keywords?: string[];
} {
  const baseTitle = params.titleVi.trim();
  const rawDesc = (params.descriptionVi || "").trim();

  if (params.skill === "reading") {
    const namedPassages = extractNamedReadingPassages(params.sections);
    const hasAnswerCue = /(?:đáp án|answers|giải thích)/i.test(baseTitle);
    const title = hasAnswerCue
      ? baseTitle
      : baseTitle.length > 52
      ? `${baseTitle} — Đáp Án & Giải Thích`
      : `${baseTitle} — Đáp Án & Giải Thích Song Ngữ`;

    const passageSuffix =
      namedPassages.length > 0 ? `: ${namedPassages.join(", ")}` : "";
    const richDesc = `Luyện đề ${baseTitle} (${params.questionCount} câu, ${params.durationMinutes} phút)${passageSuffix}. Có đáp án chuẩn, chấm Band tự động & giải thích chi tiết song ngữ Việt–Anh.`;
    const hasRichRawDesc =
      rawDesc.length >= 60 &&
      /(?:đáp án|giải thích)/i.test(rawDesc) &&
      (namedPassages.length === 0 ||
        namedPassages.some((p) => rawDesc.toLowerCase().includes(p.toLowerCase())));

    return {
      title,
      description: hasRichRawDesc ? rawDesc : richDesc,
      keywords: [
        baseTitle,
        `đáp án ${baseTitle}`,
        `${baseTitle} answers`,
        ...namedPassages,
        ...namedPassages.slice(0, 3).map((p) => `${p} reading answers`),
      ],
    };
  }

  if (params.skill === "listening") {
    const hasListeningCue = /(?:đáp án|answers|transcript)/i.test(baseTitle);
    const title = hasListeningCue
      ? baseTitle
      : `${baseTitle} — Audio, Transcript & Đáp Án`;

    const richDesc = `Luyện đề ${baseTitle} (${params.questionCount} câu, ${params.durationMinutes} phút) chuẩn máy tính kèm Audio, Transcript đồng bộ, đáp án chi tiết, giải thích song ngữ & chép chính tả.`;
    const hasRichRawDesc =
      rawDesc.length >= 60 &&
      /transcript/i.test(rawDesc) &&
      /(?:đáp án|giải thích)/i.test(rawDesc);

    return {
      title,
      description: hasRichRawDesc ? rawDesc : richDesc,
      keywords: [
        baseTitle,
        `đáp án ${baseTitle}`,
        `${baseTitle} answers`,
        `${baseTitle} transcript`,
      ],
    };
  }

  return {
    title: baseTitle,
    description:
      rawDesc ||
      `Luyện đề thi IELTS ${params.skill.toUpperCase()} (${params.module === "academic" ? "Academic" : "General"}) ${params.questionCount} câu, ${params.durationMinutes} phút tự chấm điểm trên Ôn IELTS.`,
  };
}

export interface WritingTaskProfile {
  task1TypeVi: string;
  task1TypeEn: string;
  task1FocusVi: string;
  task1FocusEn: string;
  task2TypeVi: string;
  task2TypeEn: string;
  task2FocusVi: string;
  task2FocusEn: string;
}

export function detectWritingTaskProfile(
  tasks: ReadonlyArray<{ partNumber: 1 | 2; promptParagraphs: readonly string[] }>
): WritingTaskProfile {
  const t1Text = (tasks.find((t) => t.partNumber === 1)?.promptParagraphs ?? []).join(" ").toLowerCase();
  const t2Text = (tasks.find((t) => t.partNumber === 2)?.promptParagraphs ?? []).join(" ").toLowerCase();

  let task1TypeVi = "biểu đồ số liệu tổng hợp";
  let task1TypeEn = "visual data report";
  let task1FocusVi = "Nêu xu hướng nổi bật nhất trong Overview và nhóm số liệu theo giai đoạn hoặc nhóm cao/thấp thay vì liệt kê từng con số rời rạc.";
  let task1FocusEn = "Summarise the main trends in a clear Overview and group figures logically instead of listing every single number.";

  if (/\bmap[s]?\b|\bplan[s]?\b|\blayout\b|\bsite\b|\btown\b|\bcity centre\b/.test(t1Text)) {
    task1TypeVi = "bản đồ (Maps)";
    task1TypeEn = "maps comparison";
    task1FocusVi = "Mô tả sự thay đổi theo phương hướng (north/south/east/west), dùng thì bị động quá khứ/hiện tại hoàn thành và động từ chuyển đổi (was replaced by, expanded, relocated).";
    task1FocusEn = "Describe spatial changes using compass directions, passive voice, and transformation verbs (replaced by, expanded, converted into).";
  } else if (/\bprocess\b|\bdiagram\b|\bcycle\b|\bstages?\b|\bhow\s+.*\s+(?:is|are)\s+(?:made|produced|manufactured|recycled|generated)/.test(t1Text)) {
    task1TypeVi = "quy trình (Process Diagram)";
    task1TypeEn = "process diagram";
    task1FocusVi = "Nêu rõ tổng số bước, điểm bắt đầu và kết thúc trong Overview; dùng câu bị động thì hiện tại đơn và từ nối trình tự (initially, subsequently, once, finally).";
    task1FocusEn = "State total stages plus start/end points in the Overview; use present simple passive and clear sequencing linkers.";
  } else if (/\bline\s+graph\b|\bgraph\s+below\b/.test(t1Text)) {
    task1TypeVi = "biểu đồ đường (Line Graph)";
    task1TypeEn = "line graph";
    task1FocusVi = "Tập trung mô tả xu hướng tăng/giảm theo thời gian, điểm giao nhau và mốc đỉnh/đáy; đa dạng động từ & danh từ xu hướng (rose steadily, peaked at, experienced a sharp decline).";
    task1FocusEn = "Highlight upward/downward trends over time, crossover points, and peaks/troughs with varied trend vocabulary.";
  } else if (/\bbar\s+chart\b|\bbar\s+graph\b/.test(t1Text)) {
    task1TypeVi = "biểu đồ cột (Bar Chart)";
    task1TypeEn = "bar chart";
    task1FocusVi = "Ưu tiên so sánh nhóm cao nhất – thấp nhất và chênh lệch gấp đôi/gấp ba (twice as high as, accounted for a substantially larger share).";
    task1FocusEn = "Prioritise top/bottom comparisons and proportional multiples rather than describing bars one by one.";
  } else if (/\bpie\s+chart\b/.test(t1Text)) {
    task1TypeVi = "biểu đồ tròn (Pie Chart)";
    task1TypeEn = "pie chart";
    task1FocusVi = "Dùng linh hoạt từ vựng tỷ trọng (accounted for, constituted, made up, a quarter, just over a third) và gộp các mục nhỏ vào cùng 1 câu.";
    task1FocusEn = "Vary proportion expressions (accounted for, made up, a third) and group minor categories concisely.";
  } else if (/\btable\b/.test(t1Text)) {
    task1TypeVi = "bảng số liệu (Table)";
    task1TypeEn = "data table";
    task1FocusVi = "Chọn lọc số liệu cực trị (cao nhất, thấp nhất, thay đổi mạnh nhất) và nhóm các hàng/cột có xu hướng tương đồng để bài mạch lạc.";
    task1FocusEn = "Select extremes (highest, lowest, largest shift) and group rows/columns sharing similar patterns.";
  } else if (/\bletter\b|\bwrite\s+to\b/.test(t1Text)) {
    task1TypeVi = "viết thư General Training (Letter)";
    task1TypeEn = "General Training letter";
    task1FocusVi = "Xác định đúng văn phong (Formal / Semi-formal / Informal), trả lời đầy đủ cả 3 gạch đầu dòng đề bài và mở/kết thư tự nhiên.";
    task1FocusEn = "Match tone (Formal/Semi-formal/Informal) consistently and address every bullet point thoroughly.";
  }

  let task2TypeVi = "Nghị luận học thuật (Academic Essay)";
  let task2TypeEn = "Academic Essay";
  let task2FocusVi = "Lập luận rõ ràng theo 4 đoạn, mỗi đoạn thân bài phát triển sâu 1 luận điểm chính kèm ví dụ cụ thể thay vì liệt kê nhiều ý dàn trải.";
  let task2FocusEn = "Write 4 structured paragraphs with one deeply developed central idea and concrete example per body paragraph.";

  if (/agree\s+or\s+disagree|to\s+what\s+extent\s+do\s+you\s+agree/.test(t2Text)) {
    task2TypeVi = "Agree / Disagree (Opinion Essay)";
    task2TypeEn = "Agree or Disagree (Opinion Essay)";
    task2FocusVi = "Nêu quan điểm nhất quán ngay từ Mở bài (hoàn toàn đồng ý/không đồng ý hoặc đồng ý một phần) và giữ vững lập trường xuyên suốt tới Kết bài.";
    task2FocusEn = "State a clear, consistent stance in the Introduction and sustain it through every body paragraph and the Conclusion.";
  } else if (/discuss\s+both\s+(?:these\s+)?views|both\s+sides/.test(t2Text)) {
    task2TypeVi = "Discuss Both Views & Give Opinion";
    task2TypeEn = "Discussion + Opinion Essay";
    task2FocusVi = "Phân tích cân bằng cả hai quan điểm (mỗi thân bài 1 vế) và thể hiện rõ quan điểm cá nhân ở Mở bài, Thân bài 2 và Kết bài.";
    task2FocusEn = "Examine both perspectives fairly (one per body paragraph) while making your own position unmistakable.";
  } else if (/advantages?\s+(?:outweigh|and\s+disadvantages?)|positive\s+or\s+negative/.test(t2Text)) {
    task2TypeVi = "Advantages & Disadvantages";
    task2TypeEn = "Advantages & Disadvantages Essay";
    task2FocusVi = "Nếu đề hỏi 'outweigh', cần khẳng định rõ lợi ích hay bất lợi vượt trội hơn và chứng minh mức độ quan trọng tương đối ở phần thân bài.";
    task2FocusEn = "When asked if advantages outweigh disadvantages, take a clear evaluative stance and justify why one side matters more.";
  } else if (/causes?\b|reasons?\b.*solutions?\b|problems?\b.*solutions?\b|measures?\s+can\s+be\s+taken/.test(t2Text)) {
    task2TypeVi = "Problem / Cause & Solution";
    task2TypeEn = "Problem/Cause & Solution Essay";
    task2FocusVi = "Thân bài 1 đi sâu 2 nguyên nhân/vấn đề gốc rễ; Thân bài 2 đề xuất giải pháp thực tế tương ứng trực tiếp với từng nguyên nhân.";
    task2FocusEn = "Dedicate Body 1 to 2 root causes/problems and Body 2 to directly matched, actionable solutions.";
  } else if ((t2Text.match(/\?/g) ?? []).length >= 2) {
    task2TypeVi = "Two-Part Question (2 câu hỏi)";
    task2TypeEn = "Two-Part Question Essay";
    task2FocusVi = "Trả lời trọn vẹn cả 2 câu hỏi của đề ngay trong Mở bài và dành riêng mỗi đoạn thân bài xử lý dứt điểm 1 câu hỏi.";
    task2FocusEn = "Answer both questions briefly in the Introduction and dedicate one full body paragraph to each question.";
  }

  return {
    task1TypeVi,
    task1TypeEn,
    task1FocusVi,
    task1FocusEn,
    task2TypeVi,
    task2TypeEn,
    task2FocusVi,
    task2FocusEn,
  };
}

export function buildWritingTestSeoCopy(params: {
  title: string;
  source: string;
  descriptionVi?: string | null;
  task1TypeVi: string;
  task2TypeVi: string;
}): { title: string; description: string; keywords: string[] } {
  const base = params.title.trim();
  const title =
    base.length > 44
      ? `${base} — Đề & Bài Mẫu Band 8.0`
      : `${base} — Đề Writing Task 1 & 2, Bài Mẫu Band 8.0`;
  const description =
    params.descriptionVi?.trim() && params.descriptionVi.trim().length >= 80 && /bài mẫu/i.test(params.descriptionVi)
      ? params.descriptionVi.trim()
      : `Luyện ${base} (${params.source}): Task 1 dạng ${params.task1TypeVi} & Task 2 dạng ${params.task2TypeVi}. Đề gốc chuẩn máy tính, dàn ý chi tiết, bài mẫu Band 8.0 & chấm 4 tiêu chí.`;
  return {
    title,
    description,
    keywords: [
      base,
      `bài mẫu ${base}`,
      `${base} Task 1`,
      `${base} Task 2`,
      params.task1TypeVi,
      params.task2TypeVi,
      params.source,
    ],
  };
}

export function buildSpeakingTestSeoCopy(params: {
  title: string;
  source: string;
  descriptionVi?: string | null;
  topics: readonly string[];
}): { title: string; description: string; keywords: string[] } {
  const base = params.title.trim();
  const cleanTopics = params.topics.map((t) => t.trim()).filter(Boolean);
  const title =
    base.length > 44
      ? `${base} — Part 1–3 & Bài Mẫu`
      : `${base} — Đề Speaking Part 1–3 & Bài Mẫu Band 8.0`;
  const topicText = cleanTopics.length > 0 ? ` Chủ đề: ${cleanTopics.join(", ")}.` : "";
  const description =
    params.descriptionVi?.trim() && params.descriptionVi.trim().length >= 80 && /bài mẫu/i.test(params.descriptionVi)
      ? params.descriptionVi.trim()
      : `Luyện ${base} (${params.source}) trọn bộ Part 1, Cue Card Part 2 & Part 3.${topicText} Giọng giám khảo Anh–Anh, thu âm trực tiếp, chấm IPA & bài mẫu Band 8.0.`;
  return {
    title,
    description,
    keywords: [
      base,
      `bài mẫu ${base}`,
      `${base} Part 1 2 3`,
      ...cleanTopics,
      params.source,
    ],
  };
}

export interface CollectionDirectoryRule {
  slug: string;
  titleVi: string;
  titleEn: string;
  hubHref: string;
  matches: (test: { slug: string; skill: IeltsTest["skill"]; title_vi: string; title_en: string }) => boolean;
}

const COLLECTION_DIRECTORIES: readonly CollectionDirectoryRule[] = [
  {
    slug: "tron-bo-ielts-vol-7-reading-listening-audio-transcript-dap-an",
    titleVi: "Toàn bộ đề IELTS Vol 7 (Reading & Listening) đang mở luyện tập",
    titleEn: "All live IELTS Vol 7 (Reading & Listening) practice tests",
    hubHref: "/tests?source=ielts-vol",
    matches: (t) => t.slug.toLowerCase().includes("vol-7"),
  },
  {
    slug: "tron-bo-ielts-vol-8-va-vol-9-reading-listening-dap-an",
    titleVi: "Toàn bộ đề IELTS Vol 8 & Vol 9 đang mở luyện tập",
    titleEn: "All live IELTS Vol 8 & Vol 9 practice tests",
    hubHref: "/tests?source=ielts-vol",
    matches: (t) => t.slug.toLowerCase().includes("vol-8") || t.slug.toLowerCase().includes("vol-9"),
  },
  {
    slug: "tron-bo-ielts-listening-vol-10-audio-transcript-dap-an",
    titleVi: "Toàn bộ đề IELTS Listening Vol 10 có Audio & Transcript",
    titleEn: "All live IELTS Listening Vol 10 practice tests",
    hubHref: "/tests/listening?source=ielts-vol",
    matches: (t) => t.skill === "listening" && t.slug.toLowerCase().includes("vol-10"),
  },
  {
    slug: "tron-bo-ielts-reading-vol-10-co-dap-an-va-giai-thich",
    titleVi: "Toàn bộ đề IELTS Reading Vol 10 có đáp án & giải thích",
    titleEn: "All live IELTS Reading Vol 10 practice tests",
    hubHref: "/tests/reading?source=ielts-vol",
    matches: (t) => t.skill === "reading" && t.slug.toLowerCase().includes("vol-10"),
  },
  {
    slug: "bo-de-ielts-recent-actual-test-va-vol-1-9-co-dap-an",
    titleVi: "Danh sách đề IELTS Recent Actual Test & Vol 1–9 nổi bật",
    titleEn: "Featured IELTS Recent Actual Tests & Vol 1–9",
    hubHref: "/tests?source=ielts-vol",
    matches: (t) => {
      const s = t.slug.toLowerCase();
      return /vol-[1-9]\b|recent-actual/.test(s);
    },
  },
  {
    slug: "giai-chi-tiet-cambridge-ielts-21-full-4-ky-nang",
    titleVi: "Toàn bộ đề Cambridge IELTS 21 (4 kỹ năng) đang mở luyện tập",
    titleEn: "All live Cambridge IELTS 21 (4 skills) tests",
    hubHref: "/tests?source=cambridge",
    matches: (t) => /\bcam(?:bridge-ielts-)?21\b/.test(t.slug.toLowerCase()),
  },
  {
    slug: "giai-chi-tiet-cambridge-ielts-20-full-4-ky-nang",
    titleVi: "Toàn bộ đề Cambridge IELTS 20 (4 kỹ năng) đang mở luyện tập",
    titleEn: "All live Cambridge IELTS 20 (4 skills) tests",
    hubHref: "/tests?source=cambridge",
    matches: (t) => /\bcam(?:bridge-ielts-)?20\b/.test(t.slug.toLowerCase()),
  },
  {
    slug: "giai-chi-tiet-cambridge-ielts-19-full-4-ky-nang",
    titleVi: "Toàn bộ đề Cambridge IELTS 19 (4 kỹ năng) đang mở luyện tập",
    titleEn: "All live Cambridge IELTS 19 (4 skills) tests",
    hubHref: "/tests?source=cambridge",
    matches: (t) => /\bcam(?:bridge-ielts-)?19\b/.test(t.slug.toLowerCase()),
  },
  {
    slug: "tron-bo-cambridge-ielts-10-21-co-dap-an",
    titleVi: "Kho đề Cambridge IELTS 10–21 (Reading, Listening, Writing, Speaking)",
    titleEn: "Cambridge IELTS 10–21 Practice Tests",
    hubHref: "/tests?source=cambridge",
    matches: (t) => getTestSource(t) === "cambridge",
  },
  {
    slug: "tron-bo-ielts-trainer-1-va-2-co-dap-an-va-giai-thich",
    titleVi: "Toàn bộ đề IELTS Trainer 1 & 2 đang mở luyện tập",
    titleEn: "All live IELTS Trainer 1 & 2 practice tests",
    hubHref: "/tests?source=trainer",
    matches: (t) => getTestSource(t) === "trainer",
  },
  {
    slug: "tron-bo-collins-practice-tests-for-ielts-1-2-3-co-dap-an",
    titleVi: "Toàn bộ đề Collins Practice Tests for IELTS 1, 2, 3",
    titleEn: "All live Collins Practice Tests for IELTS 1, 2 & 3",
    hubHref: "/tests?source=collins",
    matches: (t) => getTestSource(t) === "collins",
  },
  {
    slug: "tron-bo-road-to-ielts-reading-listening-audio-dap-an",
    titleVi: "Toàn bộ đề Road to IELTS (Reading & Listening)",
    titleEn: "All live Road to IELTS practice tests",
    hubHref: "/tests?source=road-to-ielts",
    matches: (t) => getTestSource(t) === "road-to-ielts",
  },
  {
    slug: "official-cambridge-guide-to-ielts-listening-audio-transcript-dap-an",
    titleVi: "Toàn bộ đề Official Cambridge Guide to IELTS Listening",
    titleEn: "All live Official Cambridge Guide to IELTS Listening tests",
    hubHref: "/tests/listening?source=official-guide",
    matches: (t) => t.skill === "listening" && getTestSource(t) === "official-guide",
  },
];

export function getCollectionDirectoryByBlogSlug(slug: string): CollectionDirectoryRule | undefined {
  return COLLECTION_DIRECTORIES.find((item) => item.slug === slug);
}
