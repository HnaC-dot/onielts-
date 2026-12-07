import { z } from "zod";

const halfBandSchema = z.coerce
  .number()
  .min(0)
  .max(9)
  .transform((val) => Math.round(Math.min(9, Math.max(0, val)) * 2) / 2);

const mistakeTypeSchema = z.preprocess(
  (raw) => (typeof raw === "string" ? raw.trim().toLowerCase() : raw),
  z.enum(["grammar", "vocabulary", "pronunciation", "coherence"])
);

export const speakingEvaluateAiSchema = z
  .object({
    overall_band: halfBandSchema,
    criteria: z.object({
      fluency_coherence: z.object({
        band: halfBandSchema,
        comment_vi: z.string().trim().min(5),
      }),
      lexical_resource: z.object({
        band: halfBandSchema,
        comment_vi: z.string().trim().min(5),
      }),
      grammatical_range_accuracy: z.object({
        band: halfBandSchema,
        comment_vi: z.string().trim().min(5),
      }),
      pronunciation: z.object({
        band: halfBandSchema,
        comment_vi: z.string().trim().min(5),
      }),
    }),
    key_mistakes: z
      .array(
        z.object({
          original: z.string().trim().min(1).max(300),
          improved: z.string().trim().min(1).max(300),
          type: mistakeTypeSchema,
          explanation_vi: z.string().trim().min(3).max(400),
        })
      )
      .max(15),
    upgraded_answer: z.object({
      target_band: z.string().trim().min(2).max(20),
      full_text: z.string().trim(),
      highlight_phrases: z
        .array(
          z.object({
            phrase: z.string().trim().min(1).max(160),
            meaning_vi: z.string().trim().min(2).max(320),
          })
        )
        .max(12),
    }),
    next_step_tip_vi: z.string().trim().min(5).max(600),
  })
  .superRefine((data, ctx) => {
    if (data.overall_band < 8.0 && data.upgraded_answer.full_text.length < 10) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["upgraded_answer", "full_text"],
        message: "upgraded_answer.full_text is required (min 10 chars) when overall_band < 8.0.",
      });
    }
  });

export type SpeakingEvaluateAiOutput = z.infer<typeof speakingEvaluateAiSchema>;
