import { cleanCompletionText } from "./reading-display";
import type {
  IeltsTest,
  QuestionGroup,
  QuestionGroupDiagram,
  QuestionGroupOption,
  QuestionGroupSharedContent,
  QuestionPassageRange,
  QuestionType,
  QuestionWordLimit,
  TestQuestion,
  TestSection,
} from "./types";

export function hasDiagramSource(diagram?: QuestionGroupDiagram): boolean {
  return Boolean(diagram?.imageUrl?.trim() || diagram?.svgType);
}

export function isDiagramGroup(group: QuestionGroup): boolean {
  return group.type === "map_labelling" || group.type === "flowchart_completion" ||
    hasDiagramSource(group.diagram);
}

export function getLegacySectionDiagram(section: TestSection): QuestionGroupDiagram | undefined {
  if (!section.diagramImageUrl?.trim() && !section.diagramSvgType) return undefined;
  return {
    imageUrl: section.diagramImageUrl,
    svgType: section.diagramSvgType,
    label: section.diagramLabel,
    alt: section.diagramLabel,
  };
}

/** One legacy image belongs to the first diagram group without its own image. */
export function resolveSectionDiagramPlacement(section: TestSection, groups: QuestionGroup[]) {
  const legacy = getLegacySectionDiagram(section);
  const diagramGroups = groups.filter(isDiagramGroup);
  const inherited = diagramGroups.find((group) => !hasDiagramSource(group.diagram));
  const byGroup = new Map<string, QuestionGroupDiagram>();
  if (legacy && inherited) {
    byGroup.set(inherited.id, {
      ...legacy,
      ...inherited.diagram,
      imageUrl: legacy.imageUrl,
      svgType: legacy.svgType,
      alt: inherited.diagram?.alt?.trim() || legacy.alt,
    });
  }
  for (const group of groups) {
    if (group.diagram && hasDiagramSource(group.diagram)) byGroup.set(group.id, group.diagram);
  }
  return { byGroup, passage: diagramGroups.length === 0 ? legacy : undefined };
}

export const BLANK_PLACEHOLDER_REGEX = /\{\{\s*(\d+)\s*\}\}/g;

export type TemplateSegment =
  | { type: "text"; value: string }
  | { type: "blank"; number: number };

/**
 * Splits a template string containing `{{n}}` placeholders into ordered text & blank segments.
 */
export function parseTemplateSegments(text: string): TemplateSegment[] {
  if (!text) return [];
  const segments: TemplateSegment[] = [];
  const regex = new RegExp(BLANK_PLACEHOLDER_REGEX.source, "g");
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: "text", value: text.slice(lastIndex, match.index) });
    }
    const num = Number.parseInt(match[1], 10);
    if (Number.isFinite(num) && num > 0) {
      segments.push({ type: "blank", number: num });
    }
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    segments.push({ type: "text", value: text.slice(lastIndex) });
  }

  return segments;
}

/**
 * Extracts all `{{n}}` placeholder numbers in appearance order from a string.
 */
export function extractBlankNumbers(text?: string): number[] {
  if (!text) return [];
  const out: number[] = [];
  const regex = new RegExp(BLANK_PLACEHOLDER_REGEX.source, "g");
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const num = Number.parseInt(match[1], 10);
    if (Number.isFinite(num) && num > 0) {
      out.push(num);
    }
  }
  return out;
}

/**
 * Extracts all `{{n}}` placeholder numbers referenced inside a QuestionGroup's sharedContent.
 */
export function extractGroupBlankNumbers(group: Pick<QuestionGroup, "sharedContent">): number[] {
  const sc = group.sharedContent;
  if (!sc) return [];
  const out: number[] = [];
  if (sc.text) {
    out.push(...extractBlankNumbers(sc.text));
  }
  if (sc.table) {
    if (sc.table.title) {
      out.push(...extractBlankNumbers(sc.table.title));
    }
    for (const header of sc.table.headers) {
      out.push(...extractBlankNumbers(header));
    }
    for (const row of sc.table.rows) {
      for (const cell of row) {
        out.push(...extractBlankNumbers(cell));
      }
    }
  }
  if (sc.flowchart) {
    for (const step of sc.flowchart.steps) {
      out.push(...extractBlankNumbers(step));
    }
  }
  if (sc.notes) {
    for (const sec of sc.notes.sections) {
      if (sec.heading) out.push(...extractBlankNumbers(sec.heading));
      for (const bullet of sec.bullets) {
        out.push(...extractBlankNumbers(bullet));
      }
    }
  }
  return out;
}

const WORD_NUM_MAP: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  "1": 1,
  "2": 2,
  "3": 3,
  "4": 4,
};

/**
 * Parses standard IELTS word/number limit directives from instructions or legacy question prompts.
 * Examples:
 *  - "ONE WORD ONLY" -> { maxWords: 1, allowNumber: false, numberMode: "word_only" }
 *  - "ONE WORD AND/OR A NUMBER" -> { maxWords: 1, allowNumber: true, numberMode: "word_or_number" }
 *  - "NO MORE THAN TWO WORDS AND/OR A NUMBER" -> { maxWords: 2, allowNumber: true, numberMode: "word_or_number" }
 *  - "NO MORE THAN THREE WORDS" -> { maxWords: 3, allowNumber: false, numberMode: "word_only" }
 *  - "A NUMBER ONLY" -> { maxWords: 0, allowNumber: true, numberMode: "number_only" }
 */
export function parseWordLimitFromText(text?: string): QuestionWordLimit | undefined {
  if (!text) return undefined;
  const upper = text.toUpperCase();

  if (/\b(?:A|ONE)\s+NUMBER\s+ONLY\b/.test(upper)) {
    return { maxWords: 0, allowNumber: true, numberMode: "number_only" };
  }

  const numberAndWordMatch = upper.match(
    /\bNO\s+MORE\s+THAN\s+(ONE|TWO|THREE|FOUR|[1-4])\s+NUMBERS?\s+AND\s+(ONE|TWO|THREE|FOUR|[1-4])\s+WORDS?\b/
  );
  if (numberAndWordMatch) {
    return {
      maxNumbers: WORD_NUM_MAP[numberAndWordMatch[1].toLowerCase()],
      maxWords: WORD_NUM_MAP[numberAndWordMatch[2].toLowerCase()],
      allowNumber: true,
      numberMode: "word_or_number",
    };
  }

  const noMoreThanMatch = upper.match(
    /\bNO\s+MORE\s+THAN\s+(ONE|TWO|THREE|FOUR|1|2|3|4)\s+WORDS?(?:\s+(AND\s*\/\s*OR|OR)\s+(?:A\s+)?NUMBERS?)?/
  );
  if (noMoreThanMatch) {
    const maxWords = WORD_NUM_MAP[noMoreThanMatch[1].toLowerCase()] ?? 2;
    const allowNumber = Boolean(noMoreThanMatch[2]);
    return {
      maxWords,
      allowNumber,
      numberMode: allowNumber ? "word_or_number" : "word_only",
    };
  }

  const exactWordMatch = upper.match(
    /\b(ONE|TWO|THREE|FOUR|1|2|3|4)\s+WORDS?(?:\s+(AND\s*\/\s*OR|OR)\s+(?:A\s+)?NUMBERS?|\s+ONLY|\b)/
  );
  if (exactWordMatch) {
    const maxWords = WORD_NUM_MAP[exactWordMatch[1].toLowerCase()] ?? 1;
    const allowNumber = Boolean(exactWordMatch[2]);
    return {
      maxWords,
      allowNumber,
      numberMode: allowNumber ? "word_or_number" : "word_only",
    };
  }

  if (/\(\s*(?:ONE\s+)?NUMBER\s*\)/.test(upper)) {
    return { maxWords: 0, allowNumber: true, numberMode: "number_only" };
  }

  return undefined;
}

/**
 * Formats a QuestionWordLimit into a clean human-readable directive.
 */
export function formatWordLimitDirective(
  wordLimit: QuestionWordLimit | undefined,
  locale: "vi" | "en" = "en"
): string {
  if (!wordLimit) return "";
  if (wordLimit.numberMode === "number_only" || wordLimit.maxWords === 0) {
    return locale === "vi" ? "Chỉ điền MỘT CON SỐ" : "Write A NUMBER ONLY";
  }
  const n = wordLimit.maxWords ?? 1;
  const wordEn = n === 1 ? "ONE WORD" : n === 2 ? "TWO WORDS" : n === 3 ? "THREE WORDS" : `${n} WORDS`;
  const wordVi = n === 1 ? "1 TỪ" : `${n} TỪ`;
  const prefixEn = n === 1 ? "Choose" : "Choose NO MORE THAN";
  const prefixVi = n === 1 ? "Chỉ điền tối đa" : "Điền không quá";

  if (wordLimit.allowNumber) {
    if (wordLimit.maxNumbers !== undefined && wordLimit.maxNumbers > 1) {
      const { maxNumbers } = wordLimit;
      const numbersEn = maxNumbers === 2 ? "TWO NUMBERS" : `${maxNumbers} NUMBERS`;
      return locale === "vi"
        ? `Điền tối đa ${maxNumbers} SỐ và ${wordVi}`
        : `Choose NO MORE THAN ${numbersEn} AND ${wordEn}`;
    }
    return locale === "vi"
      ? `${prefixVi} ${wordVi} VÀ/HOẶC 1 CON SỐ`
      : `${prefixEn} ${wordEn} AND/OR A NUMBER`;
  }
  return locale === "vi"
    ? `${prefixVi} ${wordVi}`
    : n === 1
    ? `${prefixEn} ${wordEn} ONLY`
    : `${prefixEn} ${wordEn}`;
}

/**
 * Counts IELTS words in a learner's completion answer.
 * Hyphenated compounds (e.g. "well-known") count as 1 word per official IELTS rules.
 */
export function countAnswerWords(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

/**
 * Parses an option string like "A. Electric buses" or "iii. Historical overview" or "B"
 * into a structured `{ id, text }` bank entry.
 */
export function parseOptionToBankItem(raw: string, fallbackIndex: number): QuestionGroupOption {
  const trimmed = raw.trim();
  const prefixed = trimmed.match(/^([A-Za-z]{1,4}|[ivxlcdmIVXLCDM]{1,5})[.):-]\s+(.+)$/);
  if (prefixed) {
    return { id: prefixed[1].trim(), text: prefixed[2].trim() };
  }
  if (/^([A-Za-z]|[ivxlcdm]{1,5})$/i.test(trimmed)) {
    return { id: trimmed, text: trimmed };
  }
  const fallbackLetter = String.fromCharCode(65 + (fallbackIndex % 26));
  return { id: trimmed || fallbackLetter, text: trimmed || fallbackLetter };
}

export function buildDefaultGroupInstruction(
  type: QuestionType,
  opts?: {
    wordLimit?: QuestionWordLimit;
    bankLabels?: string[];
    maxSelections?: number;
    allowReuse?: boolean;
  }
): string {
  const limitText = formatWordLimitDirective(opts?.wordLimit, "en");
  const bankRange =
    opts?.bankLabels && opts.bankLabels.length >= 2
      ? `${opts.bankLabels[0]}–${opts.bankLabels[opts.bankLabels.length - 1]}`
      : "";

  switch (type) {
    case "tfng":
      return "Do the following statements agree with the information given in the passage? Choose TRUE, FALSE or NOT GIVEN.";
    case "ynng":
      return "Do the following statements agree with the claims of the writer? Choose YES, NO or NOT GIVEN.";
    case "mcq":
      return `Choose the correct letter${bankRange ? `, ${bankRange}` : ""}.`;
    case "mcq_multi": {
      const count = opts?.maxSelections ?? 2;
      const countWord = count === 2 ? "TWO" : count === 3 ? "THREE" : String(count);
      return `Choose ${countWord} letters${bankRange ? `, ${bankRange}` : ""}.`;
    }
    case "matching_headings":
      return `Choose the correct heading for each section from the list of headings${bankRange ? ` (${bankRange})` : ""}.`;
    case "matching_info":
      return `Which section contains the following information?${opts?.allowReuse ? " NB You may use any letter more than once." : ""}`;
    case "matching_features":
      return `Match each statement with the correct item${bankRange ? `, ${bankRange}` : ""}.${opts?.allowReuse ? " NB You may use any letter more than once." : ""}`;
    case "matching_sentence_endings":
      return `Complete each sentence with the correct ending${bankRange ? `, ${bankRange}` : ""}, below.`;
    case "summary_completion":
      return limitText
        ? `Complete the summary below. ${limitText} from the passage for each answer.`
        : "Complete the summary below.";
    case "note_completion":
      return limitText
        ? `Complete the notes below. ${limitText} for each answer.`
        : "Complete the notes below.";
    case "table_completion":
      return limitText
        ? `Complete the table below. ${limitText} for each answer.`
        : "Complete the table below.";
    case "flowchart_completion":
      return limitText
        ? `Complete the flow-chart below. ${limitText} for each answer.`
        : "Complete the flow-chart below.";
    case "sentence_completion":
      return limitText
        ? `Complete the sentences below. ${limitText} for each answer.`
        : "Complete the sentences below.";
    case "short_answer":
      return limitText
        ? `Answer the questions below. ${limitText} for each answer.`
        : "Answer the questions below.";
    case "map_labelling":
      if (!bankRange && limitText) {
        return `Label the map/diagram below. ${limitText} from the passage for each answer.`;
      }
      return `Label the map/diagram below. Choose the correct answer${bankRange ? ` (${bankRange})` : ""}.`;
  }
}

const COMPLETION_TYPES = new Set<QuestionType>([
  "sentence_completion",
  "summary_completion",
  "table_completion",
  "note_completion",
  "flowchart_completion",
  "short_answer",
]);

function sameOptionSignature(a?: string[], b?: string[]): boolean {
  const la = a ?? [];
  const lb = b ?? [];
  if (la.length !== lb.length) return false;
  for (let i = 0; i < la.length; i += 1) {
    if (la[i].trim() !== lb[i].trim()) return false;
  }
  return true;
}

function mergeWordLimits(limits: Array<QuestionWordLimit | undefined>): QuestionWordLimit | undefined {
  const present = limits.filter((l): l is QuestionWordLimit => Boolean(l));
  if (present.length === 0) return undefined;
  let maxWords = 0;
  let allowNumber = false;
  let maxNumbers: number | undefined;
  let allNumberOnly = true;

  for (const lim of present) {
    if ((lim.maxWords ?? 0) > maxWords) maxWords = lim.maxWords ?? 0;
    if (lim.allowNumber) allowNumber = true;
    if (lim.maxNumbers !== undefined) maxNumbers = Math.max(maxNumbers ?? 0, lim.maxNumbers);
    if (lim.numberMode !== "number_only") allNumberOnly = false;
  }

  return {
    maxWords,
    ...(maxNumbers !== undefined && { maxNumbers }),
    allowNumber,
    numberMode: allNumberOnly
      ? "number_only"
      : allowNumber
      ? "word_or_number"
      : "word_only",
  };
}

function buildAutoGroupFromRun(
  section: TestSection,
  run: TestQuestion[],
  runIndex: number
): QuestionGroup {
  const first = run[0];
  const type = first.type;

  const isCompletionMap =
    type === "map_labelling" &&
    run.every((q) => !q.options || q.options.length === 0);

  const detectedLimit =
    COMPLETION_TYPES.has(type) || isCompletionMap
      ? mergeWordLimits([
          ...run.map((q) => parseWordLimitFromText(q.prompt)),
          parseWordLimitFromText(section.instruction),
        ])
      : undefined;

  let answerBank: QuestionGroupOption[] | undefined;
  let allowReuse: boolean | undefined;

  if (type === "matching_headings") {
    if (section.headingBank && section.headingBank.length > 0) {
      answerBank = section.headingBank.map((h) => ({ id: h.id, text: h.text }));
    } else if (first.options && first.options.length > 0) {
      answerBank = first.options.map((o, idx) => parseOptionToBankItem(o, idx));
    }
    allowReuse = false;
  } else if (type === "matching_info" || type === "matching_features") {
    if (first.options && first.options.length > 0) {
      answerBank = first.options.map((o, idx) => parseOptionToBankItem(o, idx));
    }
    allowReuse = true;
  } else if (type === "matching_sentence_endings") {
    if (first.options && first.options.length > 0) {
      answerBank = first.options.map((o, idx) => parseOptionToBankItem(o, idx));
    }
    allowReuse = false;
  } else if (type === "summary_completion" && first.options && first.options.length > 0) {
    answerBank = first.options.map((o, idx) => parseOptionToBankItem(o, idx));
    allowReuse = false;
  }

  let maxSelections: number | undefined;
  let sharedPrompt: string | undefined;
  if (type === "mcq_multi") {
    const upperPrompt = first.prompt.toUpperCase();
    if (/\bTHREE\b/.test(upperPrompt)) maxSelections = 3;
    else if (/\bTWO\b/.test(upperPrompt)) maxSelections = 2;
    else maxSelections = Math.max(2, run.length);
    if (run.length > 1) {
      sharedPrompt = first.prompt;
    }
  }

  const bankLabels = answerBank?.map((o) => o.id);
  const instruction = buildDefaultGroupInstruction(type, {
    wordLimit: detectedLimit,
    bankLabels,
    maxSelections,
    allowReuse,
  });

  return {
    id: `${section.id}-grp-${runIndex + 1}`,
    questionRange: {
      start: Math.min(...run.map((q) => q.number)),
      end: Math.max(...run.map((q) => q.number)),
    },
    type,
    instruction,
    sharedPrompt,
    answerBank,
    allowReuse,
    wordLimit: detectedLimit,
    maxSelections,
    allowNumberWordEquivalence: detectedLimit?.allowNumber ?? true,
    questionIds: run.map((q) => q.id),
    isAutoGenerated: true,
  };
}

function shouldSplitRun(prev: TestQuestion, next: TestQuestion): boolean {
  if (prev.type !== next.type) return true;
  if (prev.groupId && next.groupId && prev.groupId !== next.groupId) return true;
  // Separate matching / word-bank / map_labelling groups if they use different option sets
  if (
    prev.type === "matching_info" ||
    prev.type === "matching_features" ||
    prev.type === "matching_sentence_endings" ||
    prev.type === "summary_completion" ||
    prev.type === "map_labelling"
  ) {
    if (!sameOptionSignature(prev.options, next.options)) return true;
  }
  // Separate mcq_multi groups if prompts/options differ
  if (prev.type === "mcq_multi") {
    if (
      prev.prompt.trim() !== next.prompt.trim() ||
      !sameOptionSignature(prev.options, next.options)
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Pure read-time converter: returns normalized `QuestionGroup[]` for any `TestSection`.
 * - If `section.groups` is already populated, validates/preserves every explicit group
 *   and defensively appends an auto-group for any unreferenced questions so zero questions are ever dropped.
 * - If `section.groups` is absent/empty (legacy flat `questions[]`), automatically groups consecutive
 *   questions by type without mutating or overwriting stored `test_data`.
 */
export function normalizeSectionToGroups(section: TestSection): QuestionGroup[] {
  const questions = section.questions ?? [];
  if (questions.length === 0) return [];

  const qById = new Map(questions.map((q) => [q.id, q]));
  const explicitGroups = section.groups ?? [];

  if (explicitGroups.length > 0) {
    const coveredIds = new Set<string>();
    const normalized: QuestionGroup[] = [];

    for (const grp of explicitGroups) {
      const validIds = (grp.questionIds ?? []).filter((id) => qById.has(id));
      const matchedQuestions = validIds
        .map((id) => qById.get(id)!)
        .sort((a, b) => a.number - b.number);

      if (matchedQuestions.length === 0) {
        // Fallback: resolve by questionRange if questionIds were empty
        const byRange = questions.filter(
          (q) =>
            !coveredIds.has(q.id) &&
            q.number >= grp.questionRange.start &&
            q.number <= grp.questionRange.end
        );
        if (byRange.length === 0) continue;
        for (const q of byRange) coveredIds.add(q.id);
        normalized.push({
          ...grp,
          questionRange: {
            start: byRange[0].number,
            end: byRange[byRange.length - 1].number,
          },
          questionIds: byRange.map((q) => q.id),
        });
        continue;
      }

      for (const q of matchedQuestions) coveredIds.add(q.id);
      normalized.push({
        ...grp,
        questionRange: {
          start: matchedQuestions[0].number,
          end: matchedQuestions[matchedQuestions.length - 1].number,
        },
        questionIds: matchedQuestions.map((q) => q.id),
      });
    }

    // Defensive safeguard: never drop orphan questions not listed in explicit groups
    const orphans = questions.filter((q) => !coveredIds.has(q.id));
    if (orphans.length > 0) {
      const fallbackGroups = autoGroupQuestions(section, orphans, normalized.length);
      normalized.push(...fallbackGroups);
    }

    return normalized;
  }

  return autoGroupQuestions(section, questions, 0);
}

function autoGroupQuestions(
  section: TestSection,
  questions: TestQuestion[],
  startIndex: number
): QuestionGroup[] {
  const runs: TestQuestion[][] = [];
  for (const q of questions) {
    const currentRun = runs[runs.length - 1];
    if (!currentRun || shouldSplitRun(currentRun[currentRun.length - 1], q)) {
      runs.push([q]);
    } else {
      currentRun.push(q);
    }
  }
  return runs.map((run, idx) => buildAutoGroupFromRun(section, run, startIndex + idx));
}

/**
 * Returns a shallow copy of `TestSection` guaranteed to have normalized `groups` at read time.
 * Never mutates the original `section` or writes to DB.
 */
export function ensureSectionGroups(section: TestSection): TestSection {
  return {
    ...section,
    groups: normalizeSectionToGroups(section),
  };
}

/**
 * Returns a shallow copy of `IeltsTest` with all sections guaranteed to have normalized `groups` at read time.
 */
export function ensureTestGroups(test: IeltsTest): IeltsTest {
  return {
    ...test,
    sections: (test.sections ?? []).map((sec) => ensureSectionGroups(sec)),
  };
}

export interface PassageParagraph {
  index: number;
  label?: string;
  text: string;
  kind?: "paragraph" | "passage-title" | "heading";
}

const PASSAGE_HTML_TAG_REGEX =
  /<(?:p|div|h[1-6]|blockquote|li|br|ul|ol|strong|em|b|i)\b/i;

function decodeBasicHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
      const cp = Number.parseInt(hex, 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : _;
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const cp = Number.parseInt(dec, 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : _;
    });
}

function htmlFragmentToPlainText(fragment: string): string {
  return decodeBasicHtmlEntities(
    fragment
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, "")
  )
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .trim();
}

function detectParagraphLabelInfo(
  text: string
): { label: string; strong: boolean } | undefined {
  const stripped = text.replace(/^\*{1,2}|\*{1,2}$/g, "").trim();
  const strongMatch =
    text.match(/^(?:\*{1,2})?(?:Paragraph|Section)\s+([A-Z])(?:\*{1,2})?(?:\b|[.:)\-—]|$)/i) ??
    stripped.match(/^([A-Z])[.:)\-—]?$/) ??
    text.match(/^\*{1,2}([A-Z])[.:)\-—]?\*{1,2}[.:)\-—]?(?:\s+|$)/) ??
    text.match(/^([A-Z])(?:[.:)\-—]\s+|\n)/);
  if (strongMatch) {
    return { label: strongMatch[1].toUpperCase(), strong: true };
  }
  const weakMatch = text.match(/^([A-Z])\s{1,2}(?=[A-Z0-9"“‘'(])/);
  if (weakMatch) {
    return { label: weakMatch[1].toUpperCase(), strong: false };
  }
  return undefined;
}

function finalizePassageLabels(
  items: Array<PassageParagraph & { _strongLabel?: boolean }>
): PassageParagraph[] {
  const strongLetters = new Set(
    items.filter((p) => p.label && p._strongLabel).map((p) => p.label!)
  );
  const allLetters = new Set(
    items.filter((p) => p.label).map((p) => p.label!)
  );
  const seenWeak = new Set<string>();

  return items.map(({ _strongLabel, ...para }) => {
    if (!para.label) return para;
    if (_strongLabel) return para;
    // Weak bare-space labels (e.g. "G Everyone..." or "A Ten years ago...") are accepted only when
    // they do not collide with a strong or prior weak label AND are alphabetically adjacent to
    // another label in the passage (rejects standalone prose openings like "A Shelterwood Cut...",
    // "A Cambridge professor...", or "A 2014 study...").
    const code = para.label.charCodeAt(0);
    const prevLetter = code > 65 ? String.fromCharCode(code - 1) : "";
    const nextLetter = code < 90 ? String.fromCharCode(code + 1) : "";
    const hasAdjacent =
      (prevLetter !== "" && allLetters.has(prevLetter)) ||
      (nextLetter !== "" && allLetters.has(nextLetter));
    if (strongLetters.has(para.label) || seenWeak.has(para.label) || !hasAdjacent) {
      return { ...para, label: undefined };
    }
    seenWeak.add(para.label);
    return para;
  });
}

/**
 * Splits a Reading passage into stable indexed paragraphs (`0, 1, 2, ...`) and detects
 * optional paragraph labels (e.g. `A ...`, `Paragraph B: ...`, `Section C — ...`).
 *
 * - For plain-text passages (all seeded & legacy tests): keeps the exact `\n\n+` split untouched.
 * - For Rich-Text HTML passages authored with the `reading-passage` preset: extracts headings
 *   (`<h3 class="reading-passage-title">`, `<h2>`, `<h3>`) and paragraph blocks cleanly so
 *   highlight/note offset annotations and passage-title styling work seamlessly together.
 */
export function splitPassageParagraphs(passage?: string): PassageParagraph[] {
  if (!passage) return [];

  if (!PASSAGE_HTML_TAG_REGEX.test(passage)) {
    const rawItems = passage
      .split(/\n\n+/)
      .map((p) => p.trim())
      .filter(Boolean)
      .map((text, index) => {
        const info = detectParagraphLabelInfo(text);
        return {
          index,
          label: info?.label,
          _strongLabel: info?.strong,
          text,
        };
      });
    return finalizePassageLabels(rawItems);
  }

  const results: Array<PassageParagraph & { _strongLabel?: boolean }> = [];
  const blockRegex =
    /<(h[1-6]|p|div|blockquote|li)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;
  let lastEnd = 0;

  const pushPlainRemainder = (raw: string) => {
    const cleaned = htmlFragmentToPlainText(raw);
    if (!cleaned) return;
    for (const part of cleaned.split(/\n\n+/).map((s) => s.trim()).filter(Boolean)) {
      const info = detectParagraphLabelInfo(part);
      results.push({
        index: results.length,
        label: info?.label,
        _strongLabel: info?.strong,
        text: part,
        kind: "paragraph",
      });
    }
  };

  while ((match = blockRegex.exec(passage)) !== null) {
    if (match.index > lastEnd) {
      pushPlainRemainder(passage.slice(lastEnd, match.index));
    }
    const tag = match[1].toLowerCase();
    const attrs = match[2] ?? "";
    const inner = match[3] ?? "";
    const text = htmlFragmentToPlainText(inner);
    if (text) {
      const isHeading = /^h[1-6]$/.test(tag);
      const isPassageTitle =
        isHeading &&
        /\bclass\s*=\s*["'][^"']*\breading-passage-title\b[^"']*["']/i.test(attrs);
      const kind: PassageParagraph["kind"] = isPassageTitle
        ? "passage-title"
        : isHeading
        ? "heading"
        : "paragraph";
      const info = kind === "paragraph" ? detectParagraphLabelInfo(text) : undefined;
      results.push({
        index: results.length,
        label: info?.label,
        _strongLabel: info?.strong,
        text,
        kind,
      });
    }
    lastEnd = match.index + match[0].length;
  }

  if (lastEnd < passage.length) {
    pushPlainRemainder(passage.slice(lastEnd));
  }

  if (results.length === 0) {
    const fallback = htmlFragmentToPlainText(passage);
    if (fallback) {
      const info = detectParagraphLabelInfo(fallback);
      return finalizePassageLabels([
        {
          index: 0,
          label: info?.label,
          _strongLabel: info?.strong,
          text: fallback,
          kind: "paragraph",
        },
      ]);
    }
  }

  return finalizePassageLabels(results);
}

/**
 * Resolves the relevant passage paragraphs for Group Practice mode according to `passageRange`.
 * Falls back to full passage when `passageRange` is unset or matches zero paragraphs.
 */
export function getPassageParagraphsForGroup(
  passage: string | undefined,
  range?: QuestionPassageRange
): { paragraphs: PassageParagraph[]; isFiltered: boolean; totalParagraphs: number } {
  const all = splitPassageParagraphs(passage);
  if (!range || all.length === 0) {
    return { paragraphs: all, isFiltered: false, totalParagraphs: all.length };
  }

  let matched: PassageParagraph[] = [];
  if (range.paragraphLabels && range.paragraphLabels.length > 0) {
    const labelSet = new Set(range.paragraphLabels.map((l) => l.trim().toUpperCase()));
    matched = all.filter((p) => p.label && labelSet.has(p.label));
  } else if (
    typeof range.startParagraph === "number" ||
    typeof range.endParagraph === "number"
  ) {
    const start = Math.max(0, range.startParagraph ?? 0);
    const end = Math.min(all.length - 1, range.endParagraph ?? all.length - 1);
    if (start <= end) {
      matched = all.filter((p) => p.index >= start && p.index <= end);
    }
  }

  if (matched.length === 0 || matched.length === all.length) {
    return { paragraphs: all, isFiltered: false, totalParagraphs: all.length };
  }
  return { paragraphs: matched, isFiltered: true, totalParagraphs: all.length };
}

const LEGACY_PROMPT_PREFIX_REGEX =
  /^(?:Complete\s+the\s+(?:summary|flow-?chart|notes?|table|sentences?|diagram|form)(?:\s+below)?(?:\s+using\s+the\s+list\s+of\s+(?:words|phrases|options|letters)(?:[,\s]+(?:[A-Z]\s*[-–—]\s*[A-Z]|\([^)]*\)))?)?|Label\s+the\s+(?:map|diagram)(?:\s+below)?|Summary\s+Completion|Note\s+Completion|Table\s+Completion|Sentence\s+Completion|Flow-?chart(?:\s+Completion)?|Short\s+Answer|Form\s+Completion|Lecture\s+Notes|Diagram(?:\s+Stage\s*\d+)?|Map\s+Labelling|Floor\s+Plan\s+Direction)(?:\s*\([^)]*\))*\s*[:\-–—]\s*/i;

const EXPLICIT_Q_BLANK_REGEX =
  /\[\s*Q?\s*(\d+)\s*[:.\-–—]?\s*(?:_{2,}|\.{3,})\s*\]|\(\s*Q\s*(\d+)\s*[:.\-–—]?\s*(?:_{2,}|\.{3,})\s*\)/gi;

/**
 * Removes redundant legacy type/word-limit/word-bank prefixes from a flat question prompt
 * when rendering inside a grouped IELTS QuestionGroup card (read-time only).
 */
export function stripLegacyPromptPrefix(prompt: string): string {
  const cleaned = prompt.replace(LEGACY_PROMPT_PREFIX_REGEX, "").trim();
  return cleaned || prompt.trim();
}

/**
 * Converts a legacy prompt containing `[Qn: ___]` cross-references and `___` blanks
 * into a `{{n}}` template so the inline completion renderer places every input/dropzone
 * at its exact position without misplacing blanks inside `[Qm: ___]`.
 */
export function promptToBlankTemplate(prompt: string, questionNumber: number): string {
  const cleaned = stripLegacyPromptPrefix(prompt);

  // 1. Replace explicit cross-question markers like `[Q17: ___]` or `(Q8: ___)` FIRST
  //    so replacing bare `___` never accidentally targets another question's bracketed marker.
  const withExplicitRefs = cleaned.replace(
    EXPLICIT_Q_BLANK_REGEX,
    (_full, bracketNum: string | undefined, parenNum: string | undefined) => {
      const n = Number.parseInt(bracketNum ?? parenNum ?? "", 10);
      return Number.isFinite(n) && n > 0 ? `{{${n}}}` : _full;
    }
  );

  const ownPlaceholderRegex = new RegExp(`\\{\\{\\s*${questionNumber}\\s*\\}\\}`);
  if (ownPlaceholderRegex.test(withExplicitRefs)) {
    return withExplicitRefs;
  }

  // 2. Replace the question's own remaining bare `___` blank with `{{questionNumber}}`
  if (/_{2,}/.test(withExplicitRefs)) {
    return withExplicitRefs.replace(/_{2,}/, `{{${questionNumber}}}`);
  }

  return `${withExplicitRefs} {{${questionNumber}}}`;
}

/**
 * Extracts a shared heading prefix like `"Multilingualism in Delhi — "` or
 * `"Generating biogas for domestic use in Dunga — "` repeated across flat legacy
 * questions in a group, hoisting it once as the group's visual title.
 */
function extractSharedTitleAndBodies(questions: TestQuestion[]): {
  sharedTitle?: string;
  bodies: Array<{ question: TestQuestion; body: string }>;
} {
  const stripped = questions.map((question) => ({
    question,
    hadPrefix: LEGACY_PROMPT_PREFIX_REGEX.test(question.prompt),
    body: stripLegacyPromptPrefix(question.prompt),
  }));

  // Look for `"<Title> — <Body>"` (em-dash / en-dash / spaced hyphen)
  const titleMatchRegex = /^([^—–|\n]{2,110}?)\s+(?:—|–|-)\s+([\s\S]+)$/;
  const candidateCounts = new Map<string, { display: string; count: number }>();

  for (const item of stripped) {
    const m = item.body.match(titleMatchRegex);
    if (!m) continue;
    const rawTitle = m[1].trim();
    // Skip candidates that contain blanks, arrows, or look like sentences
    if (
      /_{2,}|\{\{|\[Q\d|[↓→]|[.!?]$/.test(rawTitle) ||
      rawTitle.length < 2
    ) {
      continue;
    }
    const key = rawTitle.toLowerCase();
    const prev = candidateCounts.get(key);
    candidateCounts.set(key, {
      display: prev?.display ?? rawTitle,
      count: (prev?.count ?? 0) + 1,
    });
  }

  let sharedTitle: string | undefined;
  let sharedKey: string | undefined;
  for (const [key, info] of candidateCounts.entries()) {
    const isStrongMatch =
      (questions.length >= 2 && info.count >= 2) ||
      (questions.length === 1 && info.count === 1 && stripped[0].hadPrefix);
    if (isStrongMatch) {
      sharedTitle = info.display;
      sharedKey = key;
      break;
    }
  }

  const bodies = stripped.map((item) => {
    if (!sharedKey) return { question: item.question, body: item.body };
    const m = item.body.match(titleMatchRegex);
    if (m && m[1].trim().toLowerCase() === sharedKey) {
      return { question: item.question, body: m[2].trim() };
    }
    return { question: item.question, body: item.body };
  });

  return { sharedTitle, bodies };
}

function normalizeTemplateForDedup(tpl: string): string {
  return tpl
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Deduplicates legacy flat prompts that repeat the exact same shared sentence,
 * flow-chart, or notes block across multiple consecutive questions (differing only
 * in which blank was `[Qn: ___]` vs `________`).
 * Guarantees every question number in the group appears at least once.
 */
export function deduplicateQuestionTemplates(
  entries: Array<{ question: TestQuestion; template: string }>
): string[] {
  const kept: string[] = [];
  const seenNorms = new Set<string>();
  const coveredNumbers = new Set<number>();

  for (const entry of entries) {
    const norm = normalizeTemplateForDedup(entry.template);
    const blanks = extractBlankNumbers(entry.template);

    if (seenNorms.has(norm)) {
      continue;
    }
    if (blanks.length > 0 && blanks.every((n) => coveredNumbers.has(n))) {
      continue;
    }

    kept.push(entry.template);
    seenNorms.add(norm);
    for (const n of blanks) {
      coveredNumbers.add(n);
    }
  }

  // Safety guarantee: never drop any question number in the group
  for (const entry of entries) {
    if (!coveredNumbers.has(entry.question.number)) {
      kept.push(entry.template);
      for (const n of extractBlankNumbers(entry.template)) {
        coveredNumbers.add(n);
      }
    }
  }

  return kept;
}

const NUMERIC_TOKEN_REGEX = /^[$£€¥+-]?\d[\d,./:%–—-]*(?:st|nd|rd|th)?$/i;
const NUMBER_WORD_TOKEN_REGEX =
  /^(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|and|half|quarter|percent)(?:-(?:one|two|three|four|five|six|seven|eight|nine|first|second|third|fourth|fifth))?$/i;

export interface WordLimitWarningResult {
  wordCount: number;
  exceeded: boolean;
  message?: string;
}

/** Explicit combined limits cap numeric and word tokens separately. */
export function exceedsCombinedWordLimit(tokens: string[], maxWords: number, maxNumbers: number): boolean {
  const numberCount = tokens.filter((token) =>
    NUMERIC_TOKEN_REGEX.test(token.replace(/[.,!?]+$/, ""))
  ).length;
  return numberCount > maxNumbers || tokens.length - numberCount > maxWords;
}

/**
 * Evaluates a learner's completion answer against an IELTS word/number limit
 * and returns a non-blocking soft warning if the limit appears exceeded.
 */
export function checkWordLimitSoftWarning(
  answer: string,
  wordLimit: QuestionWordLimit | undefined,
  isEn = false
): WordLimitWarningResult {
  const trimmed = answer.trim();
  if (!trimmed) return { wordCount: 0, exceeded: false };
  const tokens = trimmed.split(/\s+/).filter(Boolean);
  const wordCount = tokens.length;

  if (!wordLimit) {
    return { wordCount, exceeded: false };
  }

  if (wordLimit.numberMode === "number_only" || wordLimit.maxWords === 0) {
    const allLookNumeric = tokens.every(
      (tok) =>
        NUMERIC_TOKEN_REGEX.test(tok.replace(/[.,!?]+$/, "")) ||
        NUMBER_WORD_TOKEN_REGEX.test(tok.replace(/[.,!?]+$/, ""))
    );
    if (!allLookNumeric) {
      return {
        wordCount,
        exceeded: true,
        message: isEn
          ? "Expected a number only for this blank"
          : "Ô này yêu cầu điền con số",
      };
    }
    return { wordCount, exceeded: false };
  }

  const maxWords = wordLimit.maxWords ?? 1;
  if (wordLimit.allowNumber && wordLimit.maxNumbers !== undefined) {
    const exceeded = exceedsCombinedWordLimit(tokens, maxWords, wordLimit.maxNumbers);
    return {
      wordCount,
      exceeded,
      message: exceeded ? formatWordLimitDirective(wordLimit, isEn ? "en" : "vi") : undefined,
    };
  }
  if (wordLimit.allowNumber) {
    const nonNumericCount = tokens.filter(
      (tok) => !NUMERIC_TOKEN_REGEX.test(tok.replace(/[.,!?]+$/, ""))
    ).length;
    const exceeded = nonNumericCount > maxWords || wordCount > maxWords + 2;
    if (exceeded) {
      return {
        wordCount,
        exceeded: true,
        message: isEn
          ? `Exceeds limit (max ${maxWords} ${maxWords === 1 ? "word" : "words"} + a number)`
          : `Vượt giới hạn (tối đa ${maxWords} từ và/hoặc 1 con số)`,
      };
    }
    return { wordCount, exceeded: false };
  }

  if (wordCount > maxWords) {
    return {
      wordCount,
      exceeded: true,
      message: isEn
        ? `Exceeds limit (max ${maxWords} ${maxWords === 1 ? "word" : "words"})`
        : `Vượt giới hạn tối đa ${maxWords} từ`,
    };
  }

  return { wordCount, exceeded: false };
}

/**
 * Resolves structured display content for completion groups:
 * - Uses explicit `group.sharedContent` verbatim when authored.
 * - Synthesizes clean, deduplicated table / flowchart / notes / summary / sentence layouts
 *   at read time from legacy flat prompts without mutating stored DB data.
 */
export function resolveGroupDisplayContent(
  group: QuestionGroup,
  questions: TestQuestion[],
  isEn = false
): QuestionGroupSharedContent | null {
  if (group.sharedContent) {
    return group.sharedContent;
  }
  if (questions.length === 0) return null;

  const { sharedTitle, bodies } = extractSharedTitleAndBodies(questions);
  const resolvedTitle = group.title;
  const isInline = group.type === "summary_completion" || group.type === "sentence_completion";
  const templateEntries = bodies.map(({ question, body }) => ({
    question,
    template: promptToBlankTemplate(body, question.number),
  }));
  const templates = deduplicateQuestionTemplates(templateEntries);
  const dedupedTemplates = isInline ? templates.map(cleanCompletionText) : templates;

  if (sharedTitle && !resolvedTitle && !isInline && dedupedTemplates.length) {
    dedupedTemplates[0] = `${sharedTitle} — ${dedupedTemplates[0]}`;
  }

  if (group.type === "table_completion") {
    const rawRows = dedupedTemplates.map((tpl, idx) => {
      const cells = tpl
        .split(/\s*\|\s*/)
        .map((c) => c.trim())
        .filter(Boolean);
      const firstBlank = extractBlankNumbers(tpl)[0] ?? questions[idx]?.number ?? idx + 1;
      return cells.length >= 2 ? cells : [`Q${firstBlank}`, tpl];
    });
    const colCount = Math.max(2, ...rawRows.map((r) => r.length));
    const paddedRows = rawRows.map((r) => {
      const copy = [...r];
      while (copy.length < colCount) copy.push("");
      return copy;
    });
    const headers =
      colCount === 2
        ? [isEn ? "Topic" : "Hạng mục", isEn ? "Details" : "Thông tin chi tiết"]
        : colCount === 3
        ? [
            isEn ? "Topic" : "Hạng mục",
            isEn ? "Key Information" : "Thông tin chính",
            isEn ? "Notes" : "Ghi chú",
          ]
        : Array.from({ length: colCount }, (_, i) =>
            isEn ? `Column ${i + 1}` : `Cột ${i + 1}`
          );
    return {
      kind: "table",
      table: {
        title: resolvedTitle,
        headers,
        rows: paddedRows,
      },
    };
  }

  if (group.type === "flowchart_completion") {
    const steps: string[] = [];
    for (const tpl of dedupedTemplates) {
      const parts = tpl
        .split(/\s*(?:→|->|↓|⬇|=>|\n+)\s*/)
        .map((p) => p.trim())
        .filter(Boolean);
      if (parts.length > 1) {
        steps.push(...parts);
      } else {
        steps.push(tpl);
      }
    }
    return {
      kind: "flowchart",
      flowchart: {
        title: resolvedTitle,
        steps,
      },
    };
  }

  if (group.type === "note_completion") {
    const bullets = dedupedTemplates.flatMap((tpl) => {
      const lines = tpl
        .split(/\n+|\s*•\s*/)
        .map((l) => l.trim())
        .filter(Boolean);
      return lines.length > 0 ? lines : [tpl];
    });
    return {
      kind: "notes",
      notes: {
        title: resolvedTitle,
        sections: [
          {
            bullets,
          },
        ],
      },
    };
  }

  if (group.type === "summary_completion") {
    return {
      kind: "summary",
      listTitle: resolvedTitle,
      text: [!resolvedTitle && sharedTitle ? sharedTitle + " —" : "", ...dedupedTemplates].filter(Boolean).join(" "),
    };
  }

  if (group.type === "sentence_completion") {
    return {
      kind: "plain",
      listTitle: resolvedTitle,
      text: [!resolvedTitle && sharedTitle ? sharedTitle + " —" : "", ...dedupedTemplates].filter(Boolean).join("\n"),
    };
  }

  if (
    group.type === "map_labelling" &&
    (!group.answerBank || group.answerBank.length === 0) &&
    questions.every((q) => !q.options || q.options.length === 0) &&
    questions.some((q) => /_{2,}|\{\{\s*\d+\s*\}\}/.test(q.prompt))
  ) {
    return {
      kind: "plain",
      listTitle: resolvedTitle,
      text: dedupedTemplates.join("\n"),
    };
  }

  return null;
}

export interface OptionDisplayParts {
  letter: string;
  label: string;
  value: string;
}

/**
 * Splits a choice string (e.g. "B. Electric buses" or "TRUE") into a badge letter,
 * clean text label, and original submission value for consistent server grading.
 */
export function getOptionDisplayParts(
  raw: string,
  fallbackIndex: number
): OptionDisplayParts {
  const trimmed = raw.trim();
  const prefixed = trimmed.match(/^([A-Z])[.):-]\s+(.+)$/);
  if (prefixed) {
    return {
      letter: prefixed[1],
      label: prefixed[2].trim(),
      value: raw,
    };
  }
  const letter = String.fromCharCode(65 + (fallbackIndex % 26));
  return {
    letter,
    label: trimmed,
    value: raw,
  };
}

