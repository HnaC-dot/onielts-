import { z } from "zod";
import { questionGroupDiagramSchema, questionGroupSharedContentSchema } from "../test-schema";
import { doesAnswerExceedWordLimit, normalizeListeningNumberFormat } from "../test-grader";
import { phraseMatch } from "./dictation";
import { isListeningInstructionCue } from "./playback";
import type { IeltsTest, QuestionType } from "../types";

export const listeningTypes = {
  multiple_choice: "mcq",
  multiple_choice_multiple: "mcq_multi",
  matching: "matching_features",
  map_labelling: "map_labelling",
  plan_labelling: "map_labelling",
  diagram_labelling: "map_labelling",
  form_completion: "note_completion",
  note_completion: "note_completion",
  table_completion: "table_completion",
  flow_chart_completion: "flowchart_completion",
  summary_completion: "summary_completion",
  sentence_completion: "sentence_completion",
  short_answer: "short_answer",
} as const satisfies Record<string, QuestionType>;

const text = z.string().min(1).max(20000);
const id = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/);
const position = z.number().int().min(1).max(40);
const seconds = z.number().min(0).max(7200);
export const listeningMediaUrl = z.string().max(2000).regex(
  /^(?:https?:\/\/[a-zA-Z0-9][^\s\\/]*[^\s\\]*|\/(?!\/)[a-zA-Z0-9][^\s\\]*)$/,
  "Use an HTTP(S) or same-origin media URL",
).refine(value => {
  try {
    const url = new URL(value, "https://local.invalid");
    return !url.username && !url.password;
  } catch { return false; }
});
const transcript = z.strictObject({
  id, speaker: text, text, startTime: seconds, endTime: seconds,
});
const evidence = z.strictObject({
  transcriptId: id, text: text.optional(), startTime: seconds.optional(), endTime: seconds.optional(),
});
const distractor = z.strictObject({ value: text, explanation_vi: text, explanation_en: text });
const dictationTarget = z.strictObject({
  questionNumber: position.optional(), transcriptId: id, phrase: text,
  playback: z.strictObject({ startTime: seconds, endTime: seconds }).optional(),
});
const option = z.strictObject({ id: z.string().regex(/^[A-Z]$/), text });
const question = z.strictObject({
  id, questionNumber: position, questionNumbers: z.array(position).min(2).max(10).optional(),
  prompt: text, options: z.array(option).min(2).max(26).optional(),
  correctAnswers: z.array(text).min(1).max(30), explanation_vi: text, explanation_en: text,
  evidence: z.array(evidence).max(30).optional(), distractors: z.array(distractor).max(26).optional(),
  dictation: z.array(dictationTarget).min(1).max(10).optional(),
  points: z.literal(1).optional(),
});
const group = z.strictObject({
  id, type: z.enum(Object.keys(listeningTypes) as [keyof typeof listeningTypes, ...(keyof typeof listeningTypes)[]]),
  title: text.optional(), instruction: text, questionRange: z.strictObject({ start: position, end: position }),
  wordLimit: z.number().int().min(0).max(10).optional(), numberAllowed: z.boolean().optional(),
  sharedContent: questionGroupSharedContentSchema.optional(), answerBank: z.array(option).min(2).max(26).optional(),
  imageUrl: listeningMediaUrl.optional(), diagram: questionGroupDiagramSchema.extend({ imageUrl: listeningMediaUrl.optional() }).optional(),
  selectionLimit: z.number().int().min(2).max(10).optional(), allowReuse: z.boolean().optional(),
  questions: z.array(question).min(1).max(40),
});
const part = z.strictObject({
  id, partNumber: z.number().int().min(1).max(4), title: text,
  audioUrl: listeningMediaUrl, fallbackAudioUrls: z.array(listeningMediaUrl).max(5).optional(), audioDuration: seconds.positive(),
  audioContentStart: seconds.optional(),
  transcript: z.array(transcript).min(1).max(1000), groups: z.array(group).min(1).max(40),
});
export const listeningShape = z.strictObject({
  schemaVersion: z.literal(1), id, slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(120),
  title: z.string().min(3).max(200), source: z.string().min(1).max(100),
  bookNumber: z.number().int().positive().optional(), testNumber: z.number().int().positive().optional(),
  module: z.enum(["academic", "general"]), difficulty: z.enum(["band_5_6", "band_6_7", "band_7_plus"]).optional(),
  totalQuestions: position, duration: z.number().int().min(1).max(120),
  sections: z.array(part).min(1).max(4),
});

export type ListeningImport = z.infer<typeof listeningShape>;
type Path = (string | number)[];
export const listeningSchema = listeningShape.superRefine((test, ctx) => {
  const issue = (path: Path, message: string) => ctx.addIssue({ code: "custom", path, message });
  const seen = new Set<string>();
  const unique = (value: string, path: Path) => {
    if (seen.has(value)) issue(path, `Duplicate ID: ${value}`);
    seen.add(value);
  };
  const cambridge = /^cambridge\b/i.test(test.source.trim());
  if (cambridge && (test.sections.length !== 4 || test.totalQuestions !== 40 || !test.bookNumber || !test.testNumber)) {
    issue(["sections"], "Cambridge requires bookNumber, testNumber, 4 parts and 40 positions");
  }
  if (cambridge && new Set(test.sections.map(s => s.audioUrl)).size !== test.sections.length) {
    issue(["sections"], "Each Cambridge Part uses its own audio URL and timestamp origin");
  }
  let next = 1;
  test.sections.forEach((section, si) => {
    const sp = ["sections", si];
    unique(section.id, [...sp, "id"]);
    if (section.partNumber !== si + 1) issue([...sp, "partNumber"], "Parts must be consecutive");
    if (section.audioContentStart !== undefined && section.audioContentStart >= section.audioDuration) {
      issue([...sp, "audioContentStart"], "Skip start must be inside the Part audio");
    }
    const start = next;
    let lastEnd = 0;
    section.transcript.forEach((line, li) => {
      const lp = [...sp, "transcript", li];
      unique(line.id, [...lp, "id"]);
      if (line.startTime < lastEnd || line.endTime <= line.startTime || line.endTime > section.audioDuration) {
        issue(lp, "Transcript timestamps must be ordered, non-overlapping and within the Part audio");
      }
      lastEnd = line.endTime;
    });
    section.groups.forEach((g, gi) => {
      const gp = [...sp, "groups", gi];
      unique(g.id, [...gp, "id"]);
      if (g.wordLimit === 0 && !g.numberAllowed) issue([...gp, "numberAllowed"], "A zero word limit requires numbers");
      const isFreeTextCompletion =
        (g.type.endsWith("_completion") || g.type === "short_answer" || g.type.endsWith("_labelling")) &&
        !g.answerBank &&
        !g.questions.some((q) => Boolean(q.options?.length));
      if (isFreeTextCompletion && g.wordLimit === undefined) {
        issue([...gp, "wordLimit"], "Free-text completion and labelling groups must declare wordLimit");
      }
      if (g.type !== "multiple_choice_multiple" && g.selectionLimit !== undefined) issue([...gp, "selectionLimit"], "Only multiple-answer groups have a selection limit");
      if (g.type === "matching" && !g.answerBank) issue([...gp, "answerBank"], "Matching requires a shared answer bank");
      if (g.questionRange.start !== next) issue([...gp, "questionRange", "start"], `Expected position ${next}`);
      const nums = new Map<number, string>();
      g.questions.forEach((q, qi) => {
        const qp = [...gp, "questions", qi];
        unique(q.id, [...qp, "id"]);
        const positions = q.questionNumbers ?? [q.questionNumber];
        const multi = g.type === "multiple_choice_multiple";
        if (q.questionNumber !== positions[0]) issue([...qp, "questionNumber"], "Must equal the first position");
        // Some editions award a single point only when the complete set is selected.
        if (multi && (g.questions.length !== 1 || g.selectionLimit === undefined
          || (q.questionNumbers && positions.length !== g.selectionLimit)
          || new Set(q.correctAnswers).size !== g.selectionLimit || q.correctAnswers.length !== g.selectionLimit)) {
          issue([...qp, "correctAnswers"], "Use one question with distinct answers matching selectionLimit");
        }
        if (!multi && q.questionNumbers) issue([...qp, "questionNumbers"], "Only multiple-answer questions may have multiple positions");
        positions.forEach((n, i) => {
          if (n !== next++) issue([...qp, "questionNumber"], "Positions must be consecutive and unique");
          const positionId = i === 0 ? q.id : `${q.id}--${n}`;
          if (i > 0) unique(positionId, [...qp, "questionNumbers", i]);
          nums.set(n, positionId);
        });
        const choices = q.options ?? g.answerBank;
        if (g.answerBank && q.options) issue([...qp, "options"], "Use a group answer bank or question options");
        if (q.options && !(g.type.startsWith("multiple_choice") || g.type.endsWith("_labelling"))) {
          issue([...qp, "options"], "This type does not render question-specific options");
        }
        if (g.answerBank && !(g.type === "matching" || g.type.startsWith("multiple_choice") || g.type.endsWith("_labelling") || g.type === "summary_completion" || g.type === "flow_chart_completion" || g.type === "table_completion" || g.type === "note_completion" || g.type === "sentence_completion")) {
          issue([...gp, "answerBank"], "This type does not render an answer bank");
        }
        if ((g.type.startsWith("multiple_choice") || g.type === "matching") && !choices) issue([...qp, "options"], "Options or answerBank required");
        if (choices && (new Set(choices.map(o => o.id)).size !== choices.length || q.correctAnswers.some(a => !choices.some(o => o.id === a)))) {
          issue([...qp, "correctAnswers"], "Choices must have unique IDs and answers must reference them");
        }
        if (!choices && g.wordLimit !== undefined && q.correctAnswers.some(a =>
          doesAnswerExceedWordLimit(g.numberAllowed ? normalizeListeningNumberFormat(a) : a,
            { maxWords: g.wordLimit, allowNumber: g.numberAllowed })
        )) issue([...qp, "correctAnswers"], "Answer exceeds word/number limit");
        if (q.distractors?.some(d => q.correctAnswers.includes(d.value) || (choices && !choices.some(o => o.id === d.value)))) {
          issue([...qp, "distractors"], "Distractors must be incorrect options or text variants");
        }
        q.evidence?.forEach((e, ei) => {
          const line = section.transcript.find(t => t.id === e.transcriptId);
          if (!line || (e.text !== undefined && e.text !== line.text) ||
            (e.startTime !== undefined && e.startTime !== line.startTime) ||
            (e.endTime !== undefined && e.endTime !== line.endTime)) {
            issue([...qp, "evidence", ei], "Evidence must match a transcript cue in this Part");
          }
        });
        const dictationNums = new Set<number>();
        q.dictation?.forEach((d, di) => {
          const targetNum = d.questionNumber ?? q.questionNumber;
          if (!positions.includes(targetNum) || dictationNums.has(targetNum)) {
            issue([...qp, "dictation", di, "questionNumber"], "Dictation target must map uniquely to a question position");
          }
          dictationNums.add(targetNum);
          const line = section.transcript.find(t => t.id === d.transcriptId);
          if (!line || isListeningInstructionCue(line.text) || !phraseMatch(line.text, d.phrase)) {
            issue([...qp, "dictation", di], "Dictation target must match a spoken phrase in this Part transcript");
          }
          if (d.playback && (d.playback.startTime >= d.playback.endTime || d.playback.endTime > section.audioDuration)) {
            issue([...qp, "dictation", di, "playback"], "Dictation playback must be ordered and within the Part audio");
          }
        });
      });
      if (g.questionRange.end !== next - 1) issue([...gp, "questionRange", "end"], `Expected position ${next - 1}`);
      const shared = g.sharedContent;
      if (shared && ((shared.kind === "table" && (!shared.table?.headers.length || !shared.table.rows.length || shared.table.rows.some(row => row.length !== shared.table!.headers.length))) ||
        (shared.kind === "notes" && !shared.notes?.sections.length) ||
        (shared.kind === "flowchart" && !shared.flowchart?.steps.length))) issue([...gp, "sharedContent"], "Incomplete structured content");
      const strings = [shared?.text, ...shared?.table?.rows.flat() ?? [], ...shared?.table?.headers ?? [],
        ...shared?.notes?.sections.flatMap(s => [s.heading, ...s.bullets]) ?? [], ...shared?.flowchart?.steps ?? [],
        ...g.questions.map(q => q.prompt)];
      if (strings.some(s => Array.from((s ?? "").matchAll(/\{\{([^{}]*)\}\}/g)).some(m => !/^\d+$/.test(m[1]) || !nums.has(Number(m[1]))))) {
        issue([...gp, "sharedContent"], "Blank {{n}} must reference a question position in this group");
      }
      const declaredBlanks = new Set(strings.flatMap(s => [...(s ?? "").matchAll(/\{\{(\d+)\}\}/g)].map(m => Number(m[1]))));
      if (shared && ["summary", "table", "notes", "flowchart"].includes(shared.kind)) {
        const display = shared.kind === "table" ? [...shared.table?.headers ?? [], ...shared.table?.rows.flat() ?? []]
          : shared.kind === "notes" ? shared.notes?.sections.flatMap(s => [...s.bullets]) ?? []
          : shared.kind === "flowchart" ? shared.flowchart?.steps ?? [] : [shared.text ?? ""];
        const renderedBlanks = new Set(display.flatMap(s => [...s.matchAll(/\{\{(\d+)\}\}/g)].map(m => Number(m[1]))));
        if ([...nums.keys()].some(n => !declaredBlanks.has(n) || !renderedBlanks.has(n))) issue([...gp, "sharedContent"], "Structured layouts must render an inline blank for every position");
      }
      if (g.type.endsWith("_labelling") && !(g.imageUrl || g.diagram?.imageUrl || g.diagram?.svgType)) issue([...gp, "diagram"], "A diagram image is required");
      for (const [i, spot] of (g.diagram?.hotspots ?? []).entries()) {
        if (!nums.has(spot.questionNumber) || (spot.questionId && nums.get(spot.questionNumber) !== spot.questionId)) issue([...gp, "diagram", "hotspots", i], "Hotspot must reference this group's question");
      }
    });
    if (cambridge && next - start !== 10) issue([...sp, "groups"], "Cambridge Parts each require ten positions");
  });
  if (next !== test.totalQuestions + 1) issue(["totalQuestions"], "Must equal the number of question positions");
});

export function buildListeningDiagramAlt(
  testTitle: string,
  partNumber: number,
  partTitle: string,
  group: Pick<ListeningImport["sections"][number]["groups"][number], "title" | "type" | "questionRange" | "diagram">,
): string {
  const explicit = group.diagram?.alt?.trim() || group.diagram?.label?.trim() || group.title?.trim();
  if (explicit) return explicit;
  const kind =
    group.type === "map_labelling"
      ? "Map"
      : group.type === "plan_labelling"
        ? "Plan"
        : group.type === "diagram_labelling"
          ? "Diagram"
          : "Illustration";
  const range =
    group.questionRange.start === group.questionRange.end
      ? `Question ${group.questionRange.start}`
      : `Questions ${group.questionRange.start}–${group.questionRange.end}`;
  const cleanPart = partTitle.trim();
  const partLabel = !cleanPart
    ? `Part ${partNumber}`
    : new RegExp(`^part\\s+${partNumber}\\b`, "i").test(cleanPart)
      ? cleanPart
      : `Part ${partNumber}: ${cleanPart}`;
  return `${testTitle.trim()} — ${partLabel} (${kind}, ${range})`.slice(0, 1000);
}

export function toListeningTest(source: ListeningImport): IeltsTest {
  return {
    id: source.id, slug: source.slug, skill: "listening", module: source.module,
    title_vi: source.title, title_en: source.title, description_vi: "", description_en: "",
    duration_minutes: source.duration, difficulty: source.difficulty ?? "band_6_7", questionCount: source.totalQuestions,
    is_published: false, created_at: new Date().toISOString(),
    listening: { version: 1, sourceId: source.id, source: source.source, bookNumber: source.bookNumber, testNumber: source.testNumber },
    sections: source.sections.map(s => {
      const groups: NonNullable<IeltsTest["sections"][number]["groups"]> = [];
      const questions: IeltsTest["sections"][number]["questions"] = [];
      for (const g of s.groups) {
        const type = listeningTypes[g.type];
        const expanded = g.questions.flatMap(q => (q.questionNumbers ?? [q.questionNumber]).map((number, i) => ({
          id: i === 0 ? q.id : `${q.id}--${number}`, number, type, listeningType: g.type, prompt: q.prompt,
          groupId: g.id, options: (q.options ?? (type.startsWith("mcq") ? g.answerBank : undefined))?.map(o => `${o.id}. ${o.text}`),
          correctAnswers: type === "mcq_multi" && !q.questionNumbers ? [q.correctAnswers.join(", ")] : q.correctAnswers,
          explanation_vi: q.explanation_vi, explanation_en: q.explanation_en,
          evidence: q.evidence?.map(e => {
            const line = s.transcript.find(t => t.id === e.transcriptId)!;
            return { transcriptId: line.id, text: line.text, startTime: line.startTime, endTime: line.endTime };
          }),
          distractors: q.distractors,
          dictation: q.dictation?.filter(d => (d.questionNumber ?? q.questionNumber) === number),
        })));
        questions.push(...expanded);
        const rawDiagram = g.imageUrl ? { ...g.diagram, imageUrl: g.imageUrl } : g.diagram;
        const diagram = rawDiagram
          ? {
              ...rawDiagram,
              alt: buildListeningDiagramAlt(source.title, s.partNumber, s.title, g),
            }
          : undefined;
        groups.push({
          id: g.id, type, title: g.title, instruction: g.instruction, questionRange: g.questionRange,
          questionIds: expanded.map(q => q.id), maxSelections: g.selectionLimit, allowReuse: g.allowReuse,
          sharedPrompt: type === "mcq_multi" ? g.questions[0].prompt : undefined,
          wordLimit: g.wordLimit === undefined ? undefined : { maxWords: g.wordLimit, allowNumber: g.numberAllowed },
          allowNumberWordEquivalence: g.numberAllowed !== false,
          sharedContent: g.sharedContent, answerBank: g.answerBank,
          diagram,
        });
      }
      return {
        id: s.id, title: s.title, audioUrl: s.audioUrl, fallbackAudioUrls: s.fallbackAudioUrls, audioDuration: s.audioDuration,
        audioContentStart: s.audioContentStart, transcript: s.transcript, groups, questions,
      };
    }),
  };
}
