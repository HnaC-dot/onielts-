import type { BlogPost, SeoFaqItem, SeoMeta } from "./types";
import type { SiteAppearanceConfig } from "./appearance-shared";

// Compatibility for pre-Onie labels stored in the CMS. Only apply to product copy,
// never to submissions, questions, chat transcripts, legal disclosures or URLs.
export function onieLabel(text = ""): string {
  if (!text) return "";
  return text
    .replace(/\b(?:Azure(?: AI)?(?: Speech| TTS)?|DeepSeek(?:-chat|-reasoner)?|OpenAI|ChatGPT|Gemini|Groq|Anthropic|Claude|ElevenLabs)\b(?: AI)?/gi, "Onie")
    .replace(/\bOnie AI\b/g, "Onie")
    .replace(/Điểm Phát âm & Chấm bài AI/g, "Điểm do Onie chấm")
    .replace(/Chấm AI (Writing|Speaking)/g, "Chấm $1 với Onie")
    .replace(/(Writing|Speaking|phát âm|hội thoại|Hội thoại) AI\b/g, "$1 với Onie")
    .replace(/(chấm|Chấm) AI\b/g, "$1 với Onie")
    .replace(/(điểm|Điểm) AI\b/g, "$1 do Onie chấm")
    .replace(/(AI|Onie) scores\b/g, "Onie’s scores")
    .replace(/\bAI (?:reference scoring|grading experience)\b/g, "feedback from Onie")
    .replace(/AI Role-play Conversations/g, "Role-play with Onie")
    .replace(/sử dụng AI chấm/g, "nhờ Onie chấm")
    .replace(/giọng đọc AI/g, "giọng đọc của Onie")
    .replace(/bằng AI\b/g, "với Onie")
    .replace(/\bAI feedback\b/g, "feedback from Onie")
    .replace(/\bAI\b/g, "Onie")
    .replace(/\bOnie(?: (?:với |cùng )?Onie)+\b/g, "Onie");
}

// In editorial copy, only rename phrases referring to platform features.
// Leave ordinary discussion of AI (e.g. a Writing topic) intact.
export function onieFeatureText(text = ""): string {
  if (!text || !text.includes("AI")) return text || "";
  return text
    .replace(/([Cc]hấm(?: điểm| chữa| bài| phát âm| Writing| Speaking)?) AI 4 tiêu chí/g, "$1 theo 4 tiêu chí với Onie")
    .replace(/([Cc]hấm(?: điểm| chữa| bài| phát âm| Writing| Speaking)?) AI\b/g, "$1 với Onie")
    .replace(/([Pp]hản hồi|[Gg]ợi ý) AI\b/g, "$1 từ Onie")
    .replace(/([Hh]ội thoại) AI\b/g, "$1 với Onie")
    .replace(/([Ll]uyện thu âm với|[Ll]uyện nói cùng) AI\b/g, "$1 Onie")
    .replace(/([Cc]ông cụ) AI(?= (?:của Ôn IELTS|·))/g, "$1 Onie")
    .replace(/([Cc]ùng) AI(?= trên Ôn IELTS|\s*\| Ôn IELTS|$)/g, "$1 Onie")
    .replace(/([Nn]hận xét từng câu từ|[Pp]hản hồi từ|hệ thống) AI\b/g, "$1 Onie")
    .replace(/([Cc]hấm bài Writing|[Pp]hòng thi Speaking|[Kk]ho đề (?:Writing|Speaking)) AI\b/g, "$1 với Onie")
    .replace(/\bAI (chấm|examiner|evaluation|pronunciation|fluency|speaking assessment)\b/g, "Onie $1")
    .replace(/([Pp]araphraser|Grammar Checker|IELTS Writing|IELTS Speaking) AI\b/g, "$1 của Onie")
    .replace(/\bAI (coaching|feedback|reference feedback|grading|scoring|Band scoring|4-criterion scoring|Writing Checker|Speaking Checker)\b/g, "Onie $1")
    .replace(/\bAI study tools\b/g, "Onie study tools");
}

export function onieSeo(meta?: SeoMeta): SeoMeta | undefined {
  if (!meta) return meta;
  const optional = (text?: string) => text && onieFeatureText(text);
  const faq = ({ question, answer }: SeoFaqItem) => ({
    question: onieFeatureText(question), answer: onieFeatureText(answer),
  });
  return {
    ...meta,
    metaTitle: optional(meta.metaTitle),
    metaDescription: optional(meta.metaDescription),
    primaryKeyword: optional(meta.primaryKeyword),
    secondaryKeywords: meta.secondaryKeywords?.map(onieFeatureText),
    ogTitle: optional(meta.ogTitle),
    ogDescription: optional(meta.ogDescription),
    ogImageAlt: optional(meta.ogImageAlt),
    coverImageAlt: optional(meta.coverImageAlt),
    faq: meta.faq?.map(faq),
    faqEn: meta.faqEn?.map(faq),
  };
}

export function oniePost(post: BlogPost): BlogPost {
  return {
    ...post,
    title_vi: onieFeatureText(post.title_vi),
    title_en: onieFeatureText(post.title_en),
    excerpt_vi: onieFeatureText(post.excerpt_vi),
    excerpt_en: onieFeatureText(post.excerpt_en),
    tags: post.tags?.map(onieFeatureText),
    seo_meta: onieSeo(post.seo_meta),
  };
}

// Presentation only. CMS editors, saved versions and URL fields retain their original values.
export function onieAppearance(config: SiteAppearanceConfig) {
  const copy = structuredClone(config);
  function labels(item: object) {
    for (const [key, value] of Object.entries(item)) {
      if (typeof value === "string" && /(?:Vi|En)$/.test(key)) {
        Object.assign(item, { [key]: onieLabel(value) });
      }
    }
  }
  labels(copy.branding);
  labels(copy.footer);
  copy.homepage.sections.forEach(labels);
  for (const item of copy.menus.publicHeader) {
    labels(item);
    item.children?.forEach(labels);
  }
  for (const column of copy.menus.publicFooter) {
    labels(column);
    column.links.forEach(labels);
  }
  Object.values(copy.widgets).forEach(labels);
  for (const override of Object.values(copy.uiTexts)) {
    override.vi = onieLabel(override.vi);
    override.en = onieLabel(override.en);
  }
  return copy;
}
