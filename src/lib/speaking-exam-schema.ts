import { z } from "zod";

const text = z.string().trim().min(1);
const audio = z.url({ protocol: /^https?$/ }).nullable().optional();
const source = z.enum([
  "Cambridge Academic", "Forecast Academic", "Official Guide to IELTS Academic",
  "Recent Actual Academic", "Practice Test Plus Academic", "Collins Academic",
  "IELTS Trainer Academic", "IELTS Vol Academic", "Road to IELTS Academic",
  "Official IELTS Practice Materials Academic",
]);

const sample = z.object({
  id: text,
  band: z.number().min(0).max(9).multipleOf(0.5),
  title: text.optional(),
  text,
  wordCount: z.number().int().positive(),
  maleAudioUrl: audio,
  femaleAudioUrl: audio,
  keyVocabulary: z.array(text).optional(),
});

const questionFields = {
  questionNumber: z.number().int().positive(),
  questionAudioUrl: audio,
  samples: z.array(sample),
};
const partFields = { topic: text.optional(), announcement: text };

const partOne = z.object({
  ...partFields,
  partNumber: z.literal(1),
  title: z.literal("Part 1"),
  questions: z.array(z.object({
    ...questionFields,
    partNumber: z.literal(1), questionType: z.literal("part_one"),
    promptParagraphs: z.array(text).length(1),
    minRecordingSeconds: z.literal(3), maxRecordingSeconds: z.literal(45),
    prepSeconds: z.never().optional(),
  })).min(1),
});
const partTwo = z.object({
  ...partFields,
  partNumber: z.literal(2),
  title: z.literal("Part 2"),
  questions: z.tuple([z.object({
    ...questionFields,
    partNumber: z.literal(2), questionType: z.literal("part_two"),
    promptParagraphs: z.tuple([text, z.literal("You should say:"), text, text, text]).rest(text),
    minRecordingSeconds: z.literal(20), maxRecordingSeconds: z.literal(150),
    prepSeconds: z.literal(60).optional(),
  })]),
});
const partThree = z.object({
  ...partFields,
  partNumber: z.literal(3),
  title: z.literal("Part 3"),
  questions: z.array(z.object({
    ...questionFields,
    partNumber: z.literal(3), questionType: z.literal("part_three"),
    promptParagraphs: z.array(text).length(1),
    minRecordingSeconds: z.literal(5), maxRecordingSeconds: z.literal(75),
    prepSeconds: z.never().optional(),
  })).min(1),
});

export const speakingExamSchema = z.object({
  source,
  parts: z.tuple([partOne, partTwo, partThree]),
}).superRefine(({ parts }, ctx) => {
  let next = 1;
  for (const [partIndex, part] of parts.entries()) {
    const last = next + part.questions.length - 1;
    const announcement = part.questions.length === 1 ? `Answer question ${next}` : `Answer questions ${next}-${last}`;
    const normalized = part.announcement.replace(/[–—]/g, "-").replace(/\.$/, "");
    if (normalized !== announcement) {
      ctx.addIssue({ code: "custom", path: ["parts", partIndex, "announcement"], message: `Phạm vi câu hỏi phải là “${announcement}”.` });
    }
    part.questions.forEach((question, index) => {
      const path = ["parts", partIndex, "questions", index];
      if (question.questionNumber !== next) {
        ctx.addIssue({ code: "custom", path: [...path, "questionNumber"], message: `Số câu tiếp theo phải là ${next}.` });
      }
      if (new Set(question.samples.map((item) => item.id)).size !== question.samples.length) {
        ctx.addIssue({ code: "custom", path: [...path, "samples"], message: "ID bài mẫu trong cùng câu phải duy nhất." });
      }
      next += 1;
    });
  }
});

export const speakingExamImportSchema = z.object({
  slug: text.max(120).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  title: text.max(200),
  status: z.enum(["draft", "published"]),
  createdAt: z.iso.datetime({ offset: true }).optional(),
  updatedAt: z.iso.datetime({ offset: true }).optional(),
}).and(speakingExamSchema);

export type SpeakingExam = z.infer<typeof speakingExamSchema>;

export function countSpeakingQuestions(exam: SpeakingExam): number {
  return exam.parts.reduce((total, part) => total + part.questions.length, 0);
}
