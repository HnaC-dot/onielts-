import { z } from "zod";
export * from "./seo-utils";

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

