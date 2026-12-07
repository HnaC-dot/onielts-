import { z } from "zod";
import {
  WRITING_TASK2_BODY_METHODS,
  type WritingTask2BodyMethod,
} from "../../prompts/writingTask2SystemPrompt";

export { WRITING_TASK2_BODY_METHODS, type WritingTask2BodyMethod };

function normalizeBodyMethod(raw: unknown): unknown {
  if (typeof raw !== "string") return raw;
  const normalized = raw
    .trim()
    .replace(/\s*(?:->|=>|—>|–>)\s*/g, " → ")
    .replace(/\s*→\s*/g, " → ")
    .replace(/\s+/g, " ");

  const matched = WRITING_TASK2_BODY_METHODS.find(
    (m) => m.toLowerCase() === normalized.toLowerCase()
  );
  return matched ?? normalized;
}

const bodyMethodSchema = z.preprocess(
  normalizeBodyMethod,
  z.enum(WRITING_TASK2_BODY_METHODS)
);

const bodyParagraphSchema = z.object({
  method_used: bodyMethodSchema,
  core_idea_vi: z.string().trim().min(5),
  full_paragraph: z.string().trim().min(40),
  why_band_8_vi: z.string().trim().min(10),
});

export const writingTask2GuideSchema = z
  .object({
    question_analysis: z.object({
      question_type: z.string().trim().min(3),
      signals_detected: z.string().trim().min(2),
      strategy_vi: z.string().trim().min(10),
      body_allocation: z.object({
        body_1_role_vi: z.string().trim().min(5),
        body_2_role_vi: z.string().trim().min(5),
      }),
    }),
    introduction: z.object({
      hook_sentence: z.string().trim().min(10),
      thesis_statement: z.string().trim().min(10),
      full_paragraph: z.string().trim().min(20),
      thesis_formula_vi: z.string().trim().min(5),
    }),
    body_1: bodyParagraphSchema,
    body_2: bodyParagraphSchema,
    conclusion: z.object({
      restatement_sentence: z.string().trim().min(10),
      implication_sentence: z.string().trim().min(10),
      full_paragraph: z.string().trim().min(20),
      technique_note_vi: z.string().trim().min(5),
    }),
    full_essay: z.string().trim().min(120),
    word_count: z.coerce.number().int().min(100).max(800),
  })
  .superRefine((data, ctx) => {
    if (data.body_1.method_used === data.body_2.method_used) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["body_2", "method_used"],
        message: `body_2.method_used ("${data.body_2.method_used}") MUST BE DIFFERENT from body_1.method_used ("${data.body_1.method_used}").`,
      });
    }
  });

export type WritingTask2Guide = z.infer<typeof writingTask2GuideSchema>;

export interface CachedWritingTask2GuideRecord {
  slug: string;
  prompt_text: string;
  guide: WritingTask2Guide;
  model: string;
  created_at: string;
  updated_at: string;
}
