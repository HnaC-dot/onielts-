import { z } from "zod";

const text = z.string().trim().min(1);
const writingSource = z.enum([
  "Cambridge Academic", "Forecast Academic", "Official Guide to IELTS Academic",
  "Recent Actual Academic", "Practice Test Plus Academic", "Collins Academic",
  "IELTS Trainer Academic", "IELTS Vol Academic", "Road to IELTS Academic",
  "Official IELTS Practice Materials Academic",
]);
const visualType = z.enum(["line_graph", "bar_chart", "pie_chart", "table", "map", "process", "mixed", "none"]);
const sample = z.object({
  id: text,
  band: z.number().min(0).max(9).multipleOf(0.5),
  title: text.optional(),
  paragraphs: z.array(text).min(1),
  wordCount: z.number().int().positive(),
  keyVocabulary: z.array(text).optional(),
});
const taskFields = {
  announcement: text,
  promptParagraphs: z.array(text).min(1),
  visualType: visualType.optional(),
  imageUrl: z.url({ protocol: /^https?$/ }).nullable().optional(),
  imageAlt: text.nullable().optional(),
  imageDescription: text.nullable().optional(),
  samples: z.array(sample),
};

export const writingExamSchema = z.object({
  source: writingSource,
  tasks: z.tuple([
    z.object({
      ...taskFields,
      partNumber: z.literal(1),
      taskType: z.literal("task_one"),
      recommendedMinutes: z.literal(20),
      minWords: z.literal(150),
    }),
    z.object({
      ...taskFields,
      partNumber: z.literal(2),
      taskType: z.literal("task_two"),
      recommendedMinutes: z.literal(40),
      minWords: z.literal(250),
    }),
  ]),
}).superRefine(({ tasks: [task1, task2] }, ctx) => {
  if (!task1.visualType || task1.visualType === "none") {
    ctx.addIssue({ code: "custom", path: ["tasks", 0, "visualType"], message: "Academic Writing Task 1 cần có loại biểu đồ." });
  }
  if (!task1.imageUrl || !task1.imageAlt) {
    ctx.addIssue({ code: "custom", path: ["tasks", 0, "imageUrl"], message: "Academic Writing Task 1 cần URL ảnh và mô tả alt." });
  }
  if (task2.imageUrl || (task2.visualType && task2.visualType !== "none")) {
    ctx.addIssue({ code: "custom", path: ["tasks", 1, "imageUrl"], message: "Writing Task 2 không dùng ảnh biểu đồ." });
  }
  for (const [index, task] of [task1, task2].entries()) {
    if (new Set(task.samples.map((item) => item.id)).size !== task.samples.length) {
      ctx.addIssue({ code: "custom", path: ["tasks", index, "samples"], message: "ID bài mẫu phải duy nhất trong cùng Task." });
    }
  }
});

export const writingExamImportSchema = z.object({
  slug: text.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  title: text.max(200),
  module: z.literal("academic"),
  durationMinutes: z.literal(60),
  status: z.enum(["draft", "published"]),
  createdAt: z.iso.datetime({ offset: true }).optional(),
  updatedAt: z.iso.datetime({ offset: true }).optional(),
}).and(writingExamSchema);

export type WritingExam = z.infer<typeof writingExamSchema>;
