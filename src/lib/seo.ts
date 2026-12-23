import type { Metadata } from "next";
import { z } from "zod";
import { getEffectiveSiteBaseUrl } from "./domain-redirect";
import { extractFirstHeading, extractPlainText } from "./sanitize";
import type { BlogPost, CourseItem, IeltsTest, LearnVideo, SeoMeta } from "./types";

export const seoFaqItemSchema = z.object({
  question: z.string().trim().min(5).max(240),
  answer: z.string().trim().min(10).max(1200),
});

export const seoMetaSchema = z
  .object({
    metaTitle: z.string().max(120).optional(),
    metaDescription: z.string().max(320).optional(),
    primaryKeyword: z.string().max(100).optional(),
    secondaryKeywords: z.array(z.string().max(80)).max(15).optional(),
    canonicalUrl: z.string().max(500).optional(),
    robotsIndex: z.boolean().optional(),
    robotsFollow: z.boolean().optional(),
    ogTitle: z.string().max(120).optional(),
    ogDescription: z.string().max(320).optional(),
    ogImage: z.string().max(1000).optional(),
    ogImageAlt: z.string().max(200).optional(),
    coverImageAlt: z.string().max(200).optional(),
    titleSize: z.enum(["", "lg", "xl"]).optional(),
    faq: z.array(seoFaqItemSchema).max(12).optional(),
    faqEn: z.array(seoFaqItemSchema).max(12).optional(),
    speaking: z.object({
      topicsVi: z.tuple([z.string(), z.string(), z.string()]),
      topicsEn: z.tuple([z.string(), z.string(), z.string()]),
      metaDescriptionEn: z.string().max(320),
    }).optional(),
  })
  .optional()
  .default({});

export function slugifyVi(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 90);
}

function normalizeForKeywordMatch(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/\s+/g, " ")
    .trim();
}

export interface SeoCheckItem {
  id: string;
  label: string;
  passed: boolean;
  hint: string;
}

export function evaluateSeoChecklist(params: {
  title: string;
  slug: string;
  excerpt: string;
  contentHtml: string;
  coverImageUrl?: string | null;
  seoMeta: SeoMeta;
}): {
  checks: SeoCheckItem[];
  score: number;
  maxScore: number;
  metaTitleLen: number;
  metaDescLen: number;
} {
  const effectiveTitle = (params.seoMeta.metaTitle || params.title || "").trim();
  const effectiveDesc = (params.seoMeta.metaDescription || params.excerpt || "").trim();
  const primaryKw = (params.seoMeta.primaryKeyword || "").trim();
  const kwNorm = normalizeForKeywordMatch(primaryKw);
  const kwSlug = slugifyVi(primaryKw);

  const plainText = extractPlainText(params.contentHtml);
  const first100Words = plainText.split(/\s+/).filter(Boolean).slice(0, 100).join(" ");
  const firstHeading = extractFirstHeading(params.contentHtml);
  const imageAlt = (
    params.seoMeta.coverImageAlt ||
    params.seoMeta.ogImageAlt ||
    ""
  ).trim();

  const checks: SeoCheckItem[] = [
    {
      id: "meta_title_len",
      label: "Độ dài Meta Title hợp lý (10–60 ký tự)",
      passed: effectiveTitle.length >= 10 && effectiveTitle.length <= 60,
      hint: `Hiện tại: ${effectiveTitle.length}/60 ký tự`,
    },
    {
      id: "meta_desc_len",
      label: "Độ dài Meta Description hợp lý (50–160 ký tự)",
      passed: effectiveDesc.length >= 50 && effectiveDesc.length <= 160,
      hint: `Hiện tại: ${effectiveDesc.length}/160 ký tự`,
    },
    {
      id: "kw_in_title",
      label: "Từ khóa chính xuất hiện trong Meta Title",
      passed:
        Boolean(kwNorm) &&
        normalizeForKeywordMatch(effectiveTitle).includes(kwNorm),
      hint: primaryKw
        ? `Từ khóa: "${primaryKw}"`
        : "Nhập từ khóa chính để kiểm tra",
    },
    {
      id: "kw_in_desc",
      label: "Từ khóa chính xuất hiện trong Meta Description",
      passed:
        Boolean(kwNorm) &&
        normalizeForKeywordMatch(effectiveDesc).includes(kwNorm),
      hint: primaryKw ? `Kiểm tra trong mô tả SEO` : "Chưa nhập từ khóa chính",
    },
    {
      id: "kw_in_slug",
      label: "Từ khóa chính có trong đường dẫn (Slug)",
      passed: Boolean(kwSlug) && slugifyVi(params.slug).includes(kwSlug),
      hint: params.slug ? `/${params.slug}` : "Chưa có slug",
    },
    {
      id: "kw_in_heading",
      label: "Từ khóa chính có trong Heading đầu tiên (H2/H3)",
      passed:
        Boolean(kwNorm) &&
        Boolean(firstHeading) &&
        normalizeForKeywordMatch(firstHeading).includes(kwNorm),
      hint: firstHeading
        ? `Heading đầu: "${firstHeading.slice(0, 50)}"`
        : "Chưa có thẻ tiêu đề H2/H3 trong nội dung",
    },
    {
      id: "kw_in_first_100",
      label: "Từ khóa chính có trong 100 từ đầu tiên",
      passed:
        Boolean(kwNorm) &&
        normalizeForKeywordMatch(first100Words).includes(kwNorm),
      hint: `Đã kiểm tra ${Math.min(100, plainText.split(/\s+/).filter(Boolean).length)} từ đầu`,
    },
    {
      id: "image_alt",
      label: "Ảnh đại diện / OG có mô tả Alt Text",
      passed:
        Boolean(params.coverImageUrl || params.seoMeta.ogImage) &&
        imageAlt.length >= 3,
      hint: imageAlt
        ? `Alt: "${imageAlt.slice(0, 45)}"`
        : "Chọn ảnh và nhập Alt Text để tăng điểm SEO & accessibility",
    },
  ];

  const score = checks.filter((c) => c.passed).length;
  return {
    checks,
    score,
    maxScore: checks.length,
    metaTitleLen: effectiveTitle.length,
    metaDescLen: effectiveDesc.length,
  };
}

export const DEFAULT_FALLBACK_OG_IMAGE = "/og-default.png";

export function getAppBaseUrl(): string {
  return getEffectiveSiteBaseUrl();
}

export function resolveAbsoluteAssetUrl(
  rawUrl: string | null | undefined,
  baseUrl = getAppBaseUrl()
): string | undefined {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed) return undefined;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `${baseUrl}${trimmed.startsWith("/") ? "" : "/"}${trimmed}`;
}

function isStalePreviewHostUrl(raw: string | undefined | null): boolean {
  const trimmed = (raw || "").trim();
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) return false;
  try {
    const host = new URL(trimmed).hostname.toLowerCase();
    return host.endsWith(".vercel.app");
  } catch {
    return false;
  }
}

function stripTrailingSiteName(rawTitle: string, siteName: string): string {
  const trimmed = rawTitle.trim();
  if (!trimmed || !siteName) return trimmed;
  const escaped = siteName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return trimmed
    .replace(new RegExp(`\\s*[|–—·-]\\s*${escaped}\\s*$`, "i"), "")
    .trim() || trimmed;
}

function isUnsupportedOgImageFormat(url: string): boolean {
  const clean = url.split("?")[0]?.toLowerCase() ?? "";
  return clean.endsWith(".svg");
}

function isStandardOgBannerImage(url: string): boolean {
  const clean = url.split("?")[0]?.toLowerCase() ?? "";
  return (
    clean.endsWith("/og-default.png") ||
    clean.includes("/images/blog/")
  );
}

/**
 * Normalizes meta descriptions so truncated snippets never contain ugly punctuation before ellipsis
 * (e.g. "Ulbe Bosma.…" or "foo, …" -> "Ulbe Bosma…", "foo…").
 */
export function cleanMetaDescription(raw: string): string {
  return raw
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[\s,.;:!?–—-]+…/g, "…")
    .replace(/…{2,}/g, "…");
}

/**
 * Truncates text cleanly on a word boundary and removes trailing punctuation before appending `…`.
 */
export function truncateMetaDescription(raw: string, maxLen = 160): string {
  const cleaned = cleanMetaDescription(raw);
  if (cleaned.length <= maxLen) return cleaned;
  const cut = cleaned.slice(0, maxLen);
  const lastSpace = cut.lastIndexOf(" ");
  const prefix = (lastSpace > Math.floor(maxLen * 0.6) ? cut.slice(0, lastSpace) : cut)
    .replace(/[\s,.;:!?–—-]+$/g, "")
    .trim();
  return prefix ? `${prefix}…` : cleaned.slice(0, maxLen).trim();
}

/**
 * Keeps hardcoded Vietnamese test counts in CMS/JSON-LD descriptions (e.g. "hơn 770 đề")
 * synchronized with the live published test count (e.g. "788 đề thi").
 */
export function syncDynamicTestCountDescription(
  raw: string | undefined,
  publishedTestCount: number
): string {
  const cleaned = cleanMetaDescription(raw || "");
  if (publishedTestCount <= 0) return cleaned;
  if (!cleaned) {
    return `Nền tảng luyện thi IELTS trực tuyến với ${publishedTestCount} đề thi chuẩn máy tính (Reading, Listening, Writing, Speaking) có đáp án và giải thích chi tiết.`;
  }
  return cleaned.replace(
    /(?:hơn\s+)?\d{2,4}\+?\s*đề(?:\s+thi)?/gi,
    `${publishedTestCount} đề thi`
  );
}

export function buildNextMetadata(params: {
  title: string;
  description: string;
  pathname: string;
  imageUrl?: string | null;
  imageAlt?: string;
  defaultImageUrl?: string | null;
  defaultImageAlt?: string;
  seoMeta?: SeoMeta;
  type?: "website" | "article";
  publishedTime?: string;
  authors?: string[];
  keywords?: string[];
  siteName?: string;
  twitterHandle?: string;
  noindex?: boolean;
  robotsFollow?: boolean;
}): Metadata {
  const baseUrl = getAppBaseUrl();
  const seo = params.seoMeta ?? {};
  const siteName = (params.siteName || "Ôn IELTS").trim();
  const rawMetaTitle = (seo.metaTitle || params.title).trim();
  const metaTitle = stripTrailingSiteName(rawMetaTitle, siteName);
  const metaDesc = cleanMetaDescription(seo.metaDescription || params.description);
  const ogTitle = stripTrailingSiteName((seo.ogTitle || metaTitle).trim(), siteName);
  const ogDesc = cleanMetaDescription(seo.ogDescription || metaDesc);

  const safeSeoOgImage =
    isStalePreviewHostUrl(seo.ogImage) || isUnsupportedOgImageFormat(seo.ogImage || "")
      ? ""
      : (seo.ogImage || "");
  const safeParamImage =
    isStalePreviewHostUrl(params.imageUrl) || isUnsupportedOgImageFormat(params.imageUrl || "")
      ? ""
      : (params.imageUrl || "");
  const safeDefaultImage =
    isStalePreviewHostUrl(params.defaultImageUrl) || isUnsupportedOgImageFormat(params.defaultImageUrl || "")
      ? ""
      : (params.defaultImageUrl || "");
  const rawImage = (
    safeSeoOgImage ||
    safeParamImage ||
    safeDefaultImage ||
    DEFAULT_FALLBACK_OG_IMAGE
  ).trim();
  const absoluteImage =
    resolveAbsoluteAssetUrl(rawImage, baseUrl) ||
    `${baseUrl}${DEFAULT_FALLBACK_OG_IMAGE}`;
  const includeStandardDimensions = isStandardOgBannerImage(absoluteImage);
  const imageAlt = (
    seo.ogImageAlt ||
    seo.coverImageAlt ||
    params.imageAlt ||
    params.defaultImageAlt ||
    ogTitle
  ).trim();

  const normalizedPath = params.pathname === "/"
    ? ""
    : params.pathname.startsWith("/")
    ? params.pathname
    : `/${params.pathname}`;
  const rawCanonical = seo.canonicalUrl?.trim() || "";
  const canonical =
    rawCanonical && !isStalePreviewHostUrl(rawCanonical)
      ? rawCanonical
      : `${baseUrl}${normalizedPath || "/"}`;

  const keywords = [
    ...(seo.primaryKeyword ? [seo.primaryKeyword] : []),
    ...(seo.secondaryKeywords ?? []),
    ...(params.keywords ?? []),
  ].filter(Boolean);

  const allowIndex = params.noindex ? false : seo.robotsIndex !== false;
  const allowFollow =
    params.robotsFollow !== undefined
      ? params.robotsFollow
      : params.noindex
      ? false
      : seo.robotsFollow !== false;

  return {
    title: metaTitle,
    description: metaDesc,
    keywords: keywords.length > 0 ? Array.from(new Set(keywords)) : undefined,
    alternates: {
      canonical,
    },
    robots: {
      index: allowIndex,
      follow: allowFollow,
    },
    openGraph: {
      type: params.type ?? "website",
      url: canonical,
      title: ogTitle,
      description: ogDesc,
      siteName,
      locale: "vi_VN",
      alternateLocale: ["en_US"],
      publishedTime: params.publishedTime,
      authors: params.authors,
      images: [
        includeStandardDimensions
          ? {
              url: absoluteImage,
              width: 1200,
              height: 630,
              alt: imageAlt,
            }
          : {
              url: absoluteImage,
              alt: imageAlt,
            },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: ogTitle,
      description: ogDesc,
      creator: params.twitterHandle?.trim() || undefined,
      images: [absoluteImage],
    },
  };
}

export function buildWebSiteJsonLd(
  params?: { siteName?: string; description?: string },
  baseUrl = getAppBaseUrl()
) {
  const siteName = (params?.siteName || "Ôn IELTS").trim();
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: siteName,
    alternateName: ["On IELTS", "onielts.vn"],
    url: baseUrl,
    inLanguage: ["vi", "en"],
    description:
      params?.description ||
      "Nền tảng luyện thi IELTS trực tuyến chuẩn máy tính (Reading, Listening, Writing, Speaking) có đáp án và giải thích chi tiết tại Việt Nam.",
    publisher: {
      "@type": "EducationalOrganization",
      name: siteName,
      url: baseUrl,
      logo: {
        "@type": "ImageObject",
        url: `${baseUrl}/apple-icon.png`,
      },
    },
  };
}

export function buildWebApplicationJsonLd(
  params: {
    name: string;
    description: string;
    pathname: string;
    applicationCategory?: string;
  },
  baseUrl = getAppBaseUrl()
) {
  const url = `${baseUrl}${params.pathname.startsWith("/") ? "" : "/"}${params.pathname}`;
  return {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: params.name,
    description: params.description,
    url,
    applicationCategory: params.applicationCategory || "EducationalApplication",
    operatingSystem: "Any",
    inLanguage: ["vi", "en"],
    isAccessibleForFree: true,
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "VND",
    },
    provider: {
      "@type": "EducationalOrganization",
      name: "Ôn IELTS",
      url: baseUrl,
    },
  };
}

export function buildArticleJsonLd(post: BlogPost, baseUrl = getAppBaseUrl()) {
  const url = `${baseUrl}/blog/${post.slug}`;
  const candidateImage =
    !isStalePreviewHostUrl(post.seo_meta?.ogImage) && post.seo_meta?.ogImage
      ? post.seo_meta.ogImage
      : post.cover_image_url || DEFAULT_FALLBACK_OG_IMAGE;
  const image = candidateImage.startsWith("http")
    ? candidateImage
    : `${baseUrl}${candidateImage.startsWith("/") ? "" : "/"}${candidateImage}`;
  const authorName = (post.author_name || "Đội ngũ học thuật Ôn IELTS").trim();
  const isOrgAuthor = /đội ngũ|ôn ielts|on ielts|editorial/i.test(authorName);

  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: post.seo_meta?.metaTitle || post.title_vi,
    description: post.seo_meta?.metaDescription || post.excerpt_vi,
    image: [image],
    datePublished: post.published_at,
    dateModified: post.updated_at || post.published_at,
    author: {
      "@type": isOrgAuthor ? "Organization" : "Person",
      name: authorName,
      url: `${baseUrl}/about`,
    },
    publisher: {
      "@type": "Organization",
      name: "Ôn IELTS",
      url: baseUrl,
      logo: {
        "@type": "ImageObject",
        url: `${baseUrl}/apple-icon.png`,
      },
    },
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": url,
    },
    articleSection: post.category,
    keywords: [
      ...(post.seo_meta?.primaryKeyword ? [post.seo_meta.primaryKeyword] : []),
      ...(post.seo_meta?.secondaryKeywords ?? []),
      ...(post.tags ?? []),
    ]
      .filter(Boolean)
      .join(", "),
  };
}

export function buildBreadcrumbJsonLd(
  items: Array<{ name: string; pathname: string }>,
  baseUrl = getAppBaseUrl()
) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: `${baseUrl}${item.pathname.startsWith("/") ? "" : "/"}${item.pathname}`,
    })),
  };
}

export function buildCourseJsonLd(course: CourseItem, baseUrl = getAppBaseUrl()) {
  const url = `${baseUrl}/courses/${course.slug}`;
  const rawImage = course.seo_meta?.ogImage || course.cover_image_url || "";
  const image = rawImage
    ? rawImage.startsWith("http")
      ? rawImage
      : `${baseUrl}${rawImage.startsWith("/") ? "" : "/"}${rawImage}`
    : undefined;

  return {
    "@context": "https://schema.org",
    "@type": "Course",
    name: course.seo_meta?.metaTitle || course.title_vi,
    description: course.seo_meta?.metaDescription || course.description_vi,
    url,
    image: image ? [image] : undefined,
    educationalLevel: course.level,
    inLanguage: "vi",
    provider: {
      "@type": "Organization",
      name: "Ôn IELTS",
      url: baseUrl,
      sameAs: baseUrl,
    },
    offers: course.is_premium
      ? {
          "@type": "Offer",
          category: "Paid",
          priceCurrency: "VND",
          availability: "https://schema.org/InStock",
        }
      : {
          "@type": "Offer",
          category: "Free",
          price: "0",
          priceCurrency: "VND",
          availability: "https://schema.org/InStock",
        },
    hasCourseInstance: {
      "@type": "CourseInstance",
      courseMode: "online",
      courseWorkload: `PT${Math.max(1, course.duration_hours)}H`,
    },
    numberOfLessons: course.lessons.length,
  };
}

function durationLabelToIso8601(label: string): string {
  const parts = label
    .trim()
    .split(":")
    .map((p) => Number.parseInt(p, 10))
    .filter((n) => Number.isFinite(n) && n >= 0);
  if (parts.length === 3) {
    return `PT${parts[0]}H${parts[1]}M${parts[2]}S`;
  }
  if (parts.length === 2) {
    return `PT${parts[0]}M${parts[1]}S`;
  }
  if (parts.length === 1 && parts[0] > 0) {
    return `PT${parts[0]}M`;
  }
  return "PT5M";
}

export function buildVideoObjectJsonLd(video: LearnVideo, baseUrl = getAppBaseUrl()) {
  const url = `${baseUrl}/videos/${video.slug}`;
  const ytThumb = `https://i.ytimg.com/vi/${video.youtube_id}/hqdefault.jpg`;
  const rawImage = video.seo_meta?.ogImage || ytThumb;
  const thumbnailUrl = rawImage.startsWith("http")
    ? rawImage
    : `${baseUrl}${rawImage.startsWith("/") ? "" : "/"}${rawImage}`;
  const uploadDate =
    (video as LearnVideo & { created_at?: string }).created_at ||
    "2026-11-01T00:00:00.000Z";

  return {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: video.seo_meta?.metaTitle || video.title_vi,
    description: video.seo_meta?.metaDescription || video.description_vi,
    thumbnailUrl: [thumbnailUrl],
    uploadDate,
    embedUrl: `https://www.youtube-nocookie.com/embed/${video.youtube_id}`,
    contentUrl: `https://www.youtube.com/watch?v=${video.youtube_id}`,
    duration: durationLabelToIso8601(video.duration_label),
    educationalLevel: video.level,
    inLanguage: "en",
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": url,
    },
    publisher: {
      "@type": "Organization",
      name: "Ôn IELTS",
      url: baseUrl,
      logo: {
        "@type": "ImageObject",
        url: `${baseUrl}/apple-icon.png`,
      },
    },
  };
}

export function buildFaqPageJsonLd(
  faqs: Array<{ question: string; answer: string }>
) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs
      .filter((f) => f.question.trim() && f.answer.trim())
      .map((f) => ({
        "@type": "Question",
        name: f.question.trim(),
        acceptedAnswer: {
          "@type": "Answer",
          text: f.answer.trim(),
        },
      })),
  };
}

export function buildQuizTestJsonLd(
  params: {
    name: string;
    description: string;
    pathname: string;
    skill: IeltsTest["skill"];
    module: IeltsTest["module"];
    durationMinutes: number;
    questionCount: number;
    keywords?: string[];
    dateModified?: string;
  },
  baseUrl = getAppBaseUrl()
) {
  const url = `${baseUrl}${params.pathname.startsWith("/") ? "" : "/"}${params.pathname}`;
  const skillLabel =
    params.skill === "reading"
      ? "IELTS Reading"
      : params.skill === "listening"
      ? "IELTS Listening"
      : params.skill === "writing"
      ? "IELTS Writing"
      : "IELTS Speaking";

  return {
    "@context": "https://schema.org",
    "@type": "LearningResource",
    name: params.name,
    description: cleanMetaDescription(params.description),
    url,
    learningResourceType: "Practice Test",
    educationalUse: "practice",
    educationalLevel: params.module === "academic" ? "IELTS Academic" : "IELTS General Training",
    inLanguage: ["vi", "en"],
    isAccessibleForFree: true,
    timeRequired: `PT${Math.max(1, params.durationMinutes)}M`,
    about: [
      { "@type": "Thing", name: skillLabel },
      { "@type": "Thing", name: "IELTS" },
    ],
    keywords: params.keywords?.filter(Boolean).join(", ") || undefined,
    dateModified: params.dateModified || undefined,
    provider: {
      "@type": "EducationalOrganization",
      name: "Ôn IELTS",
      url: baseUrl,
    },
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": url,
    },
  };
}

export function buildCollectionItemListJsonLd(
  params: {
    name: string;
    description: string;
    pathname: string;
    items: Array<{ name: string; pathname: string }>;
    maxItems?: number;
  },
  baseUrl = getAppBaseUrl()
) {
  const url = `${baseUrl}${params.pathname.startsWith("/") ? "" : "/"}${params.pathname}`;
  const sliced = params.items.slice(0, params.maxItems ?? 60);
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: params.name,
    description: params.description,
    url,
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: sliced.length,
      itemListElement: sliced.map((item, idx) => ({
        "@type": "ListItem",
        position: idx + 1,
        name: item.name,
        url: `${baseUrl}${item.pathname.startsWith("/") ? "" : "/"}${item.pathname}`,
      })),
    },
  };
}

/**
 * Safely serializes JSON-LD payloads for embedding inside `<script type="application/ld+json">`.
 * Escapes `<`, `>`, `&`, and line/paragraph separators to prevent `</script>` breakout XSS.
 */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

