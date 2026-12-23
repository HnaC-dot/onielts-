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
